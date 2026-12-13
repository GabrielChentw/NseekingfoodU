import type {
  Coordinates,
  PlaceDataProvider,
  PlaceHours,
  PlaceLookup,
  PlaceStatus,
} from "../../catalog/place-provider.js";
import type { PlaceAttribution } from "../../contracts.js";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const WEEK_MINUTES = 7 * 24 * 60;
const PLACES_API_BASE = "https://places.googleapis.com/v1/places";

const AVAILABILITY_FIELD_MASK = [
  "id",
  "businessStatus",
  "utcOffsetMinutes",
  "currentOpeningHours.periods",
  "currentOpeningHours.specialDays",
  "regularOpeningHours.periods",
].join(",");

const DETAILS_FIELD_MASK = [
  "id",
  "businessStatus",
  "utcOffsetMinutes",
  "location",
  "attributions",
  "currentOpeningHours.periods",
  "currentOpeningHours.specialDays",
  "currentOpeningHours.weekdayDescriptions",
  "regularOpeningHours.periods",
  "regularOpeningHours.weekdayDescriptions",
].join(",");

type GoogleDate = {
  year?: number;
  month?: number;
  day?: number;
};

type GooglePoint = {
  date?: GoogleDate;
  day?: number;
  hour?: number;
  minute?: number;
  truncated?: boolean;
};

type GooglePeriod = {
  open?: GooglePoint;
  close?: GooglePoint;
};

type GoogleOpeningHours = {
  periods?: GooglePeriod[];
  weekdayDescriptions?: string[];
  specialDays?: Array<{ date?: GoogleDate }>;
};

type GooglePlaceResponse = {
  id?: string;
  businessStatus?: string;
  utcOffsetMinutes?: number;
  location?: { latitude?: number; longitude?: number };
  attributions?: Array<{ provider?: unknown; providerUri?: unknown } | null>;
  currentOpeningHours?: GoogleOpeningHours;
  regularOpeningHours?: GoogleOpeningHours;
};

type GoogleErrorResponse = {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
};

type TimePeriod = { opensAtMs: number; closesAtMs: number };

export type GooglePlacesProviderOptions = {
  apiKey: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  languageCode?: string;
  regionCode?: string;
};

function mapBusinessStatus(status: string | undefined): PlaceStatus {
  switch (status) {
    case "OPERATIONAL":
      return "operational";
    case "CLOSED_TEMPORARILY":
      return "temporarily_closed";
    case "CLOSED_PERMANENTLY":
      return "permanently_closed";
    default:
      return "unknown";
  }
}

function localMidnightMs(timestampMs: number, utcOffsetMinutes: number): number {
  const offsetMs = utcOffsetMinutes * MINUTE_MS;
  return Math.floor((timestampMs + offsetMs) / DAY_MS) * DAY_MS - offsetMs;
}

function localWeekday(timestampMs: number, utcOffsetMinutes: number): number {
  return new Date(timestampMs + utcOffsetMinutes * MINUTE_MS).getUTCDay();
}

function isValidTime(hour: unknown, minute: unknown): boolean {
  return (
    typeof hour === "number" &&
    Number.isInteger(hour) &&
    hour >= 0 &&
    hour <= 23 &&
    typeof minute === "number" &&
    Number.isInteger(minute) &&
    minute >= 0 &&
    minute <= 59
  );
}

function isValidDay(day: unknown): day is number {
  return typeof day === "number" && Number.isInteger(day) && day >= 0 && day <= 6;
}

function isValidDate(date: GoogleDate | undefined): date is { year: number; month: number; day: number } {
  return (
    date !== undefined &&
    typeof date.year === "number" &&
    Number.isInteger(date.year) &&
    typeof date.month === "number" &&
    Number.isInteger(date.month) &&
    date.month >= 1 &&
    date.month <= 12 &&
    typeof date.day === "number" &&
    Number.isInteger(date.day) &&
    date.day >= 1 &&
    date.day <= 31
  );
}

function pointDateToUtcMs(point: GooglePoint, utcOffsetMinutes: number): number | null {
  if (!isValidDate(point.date) || !isValidTime(point.hour, point.minute)) return null;
  const hour = point.hour as number;
  const minute = point.minute as number;
  let ms = Date.UTC(point.date.year, point.date.month - 1, point.date.day, hour, minute, 0, 0) -
    utcOffsetMinutes * MINUTE_MS;
  // Places API truncates periods extending past the 7-day window at 23:59
  if (point.truncated && hour === 23 && minute === 59) {
    ms += MINUTE_MS;
  }
  return ms;
}

function clampAndMerge(
  rawPeriods: TimePeriod[],
  coverageFromMs: number,
  coverageUntilMs: number,
): TimePeriod[] {
  const clamped: TimePeriod[] = [];
  for (const period of rawPeriods) {
    const opensAtMs = Math.max(period.opensAtMs, coverageFromMs);
    const closesAtMs = Math.min(period.closesAtMs, coverageUntilMs);
    if (closesAtMs > opensAtMs) {
      clamped.push({ opensAtMs, closesAtMs });
    }
  }
  clamped.sort((a, b) => a.opensAtMs - b.opensAtMs || a.closesAtMs - b.closesAtMs);

  const merged: TimePeriod[] = [];
  for (const period of clamped) {
    const last = merged[merged.length - 1];
    if (last && period.opensAtMs <= last.closesAtMs) {
      last.closesAtMs = Math.max(last.closesAtMs, period.closesAtMs);
    } else {
      merged.push({ ...period });
    }
  }
  return merged;
}

function isAlwaysOpenPeriod(period: GooglePeriod): boolean {
  const open = period.open;
  if (!open || period.close !== undefined) return false;
  return open.hour === 0 && open.minute === 0 && (open.day === 0 || open.truncated === true);
}

function parseCurrentOpeningHours(
  openingHours: GoogleOpeningHours,
  requestedAtMs: number,
  utcOffsetMinutes: number,
): PlaceHours | null {
  const rawList = openingHours.periods;
  if (!Array.isArray(rawList)) {
    return null;
  }

  const coverageFromMs = localMidnightMs(requestedAtMs, utcOffsetMinutes);
  const coverageUntilMs = coverageFromMs + 7 * DAY_MS;

  if (rawList.length === 0) {
    return { coverageFromMs, coverageUntilMs, periods: [] };
  }

  if (rawList.some(isAlwaysOpenPeriod)) {
    return {
      coverageFromMs,
      coverageUntilMs,
      periods: [{ opensAtMs: coverageFromMs, closesAtMs: coverageUntilMs }],
    };
  }

  // If Google omitted date fields inside currentOpeningHours, fall back to weekly expansion
  const anyDated = rawList.some((p) => p.open?.date !== undefined || p.close?.date !== undefined);
  if (!anyDated) {
    return parseRegularOpeningHours(openingHours, requestedAtMs, utcOffsetMinutes, 7);
  }

  const parsed: TimePeriod[] = [];
  for (const period of rawList) {
    if (!period.open || !period.close) return null;
    const opensAtMs = pointDateToUtcMs(period.open, utcOffsetMinutes);
    const closesAtMs = pointDateToUtcMs(period.close, utcOffsetMinutes);
    if (opensAtMs === null || closesAtMs === null || closesAtMs <= opensAtMs) {
      return null;
    }
    parsed.push({ opensAtMs, closesAtMs });
  }

  return {
    coverageFromMs,
    coverageUntilMs,
    periods: clampAndMerge(parsed, coverageFromMs, coverageUntilMs),
  };
}

function parseRegularOpeningHours(
  openingHours: GoogleOpeningHours,
  requestedAtMs: number,
  utcOffsetMinutes: number,
  coverageDays = 1,
): PlaceHours | null {
  const rawList = openingHours.periods;
  if (!Array.isArray(rawList)) {
    return null;
  }

  const coverageFromMs = localMidnightMs(requestedAtMs, utcOffsetMinutes);
  const coverageUntilMs = coverageFromMs + coverageDays * DAY_MS;

  if (rawList.some(isAlwaysOpenPeriod)) {
    return {
      coverageFromMs,
      coverageUntilMs,
      periods: [{ opensAtMs: coverageFromMs, closesAtMs: coverageUntilMs }],
    };
  }

  const parsed: TimePeriod[] = [];
  for (const period of rawList) {
    const open = period.open;
    const close = period.close;
    if (
      !open ||
      !close ||
      !isValidDay(open.day) ||
      !isValidDay(close.day) ||
      !isValidTime(open.hour, open.minute) ||
      !isValidTime(close.hour, close.minute)
    ) {
      return null;
    }

    const openHour = open.hour as number;
    const openMinute = open.minute as number;
    const closeHour = close.hour as number;
    const closeMinute = close.minute as number;

    const openWeekMin = open.day * 1440 + openHour * 60 + openMinute;
    const closeWeekMin = close.day * 1440 + closeHour * 60 + closeMinute;
    const durationMin = (closeWeekMin - openWeekMin + WEEK_MINUTES) % WEEK_MINUTES;
    if (durationMin <= 0) return null;

    // Project from 6 days prior through coverage end to capture overnight & multi-day spans
    for (let dayOffset = -6; dayOffset < coverageDays; dayOffset++) {
      const dayStart = coverageFromMs + dayOffset * DAY_MS;
      if (localWeekday(dayStart, utcOffsetMinutes) !== open.day) continue;
      const opensAtMs = dayStart + (openHour * 60 + openMinute) * MINUTE_MS;
      const closesAtMs = opensAtMs + durationMin * MINUTE_MS;
      parsed.push({ opensAtMs, closesAtMs });
    }
  }

  return {
    coverageFromMs,
    coverageUntilMs,
    periods: clampAndMerge(parsed, coverageFromMs, coverageUntilMs),
  };
}

function extractHours(place: GooglePlaceResponse, requestedAtMs: number): PlaceHours | null {
  if (typeof place.utcOffsetMinutes !== "number" || !Number.isFinite(place.utcOffsetMinutes)) {
    return null;
  }
  if (place.currentOpeningHours) {
    const current = parseCurrentOpeningHours(
      place.currentOpeningHours,
      requestedAtMs,
      place.utcOffsetMinutes,
    );
    if (current) return current;
  }
  if (place.regularOpeningHours) {
    return parseRegularOpeningHours(
      place.regularOpeningHours,
      requestedAtMs,
      place.utcOffsetMinutes,
    );
  }
  return null;
}

function extractPosition(place: GooglePlaceResponse): Coordinates | null {
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return { lat, lng };
}

function attributionUri(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function extractAttributions(place: GooglePlaceResponse): PlaceAttribution[] {
  if (!Array.isArray(place.attributions)) return [];

  const attributions: PlaceAttribution[] = [];
  for (const entry of place.attributions) {
    if (typeof entry?.provider !== "string") continue;
    const provider = entry.provider.trim();
    if (provider) attributions.push({ provider, providerUri: attributionUri(entry.providerUri) });
  }
  return attributions;
}

function extractHoursText(place: GooglePlaceResponse, requestedAtMs: number, languageCode: string): string | null {
  const descriptions =
    place.currentOpeningHours?.weekdayDescriptions ??
    place.regularOpeningHours?.weekdayDescriptions;
  if (!Array.isArray(descriptions) || descriptions.length === 0) {
    return null;
  }

  if (typeof place.utcOffsetMinutes === "number" && Number.isFinite(place.utcOffsetMinutes)) {
    const localDate = new Date(requestedAtMs + place.utcOffsetMinutes * MINUTE_MS);
    const todayLabels = (["long", "short"] as const).map(weekday =>
      new Intl.DateTimeFormat(languageCode, { weekday, timeZone: "UTC" }).format(localDate),
    );
    const todayText = descriptions.find(description =>
      todayLabels.includes(description.split(/[:：]/, 1)[0]?.trim() ?? ""),
    );
    if (todayText) return todayText.trim();
  }

  const joined = descriptions.map((d) => d.trim()).filter(Boolean).join(" / ");
  return joined.length > 0 ? joined : null;
}

function classifyHttpError(status: number, body: GoogleErrorResponse | null): PlaceLookup {
  const apiStatus = body?.error?.status ?? "";
  const message = (body?.error?.message ?? "").toLowerCase();

  if (
    status === 404 ||
    apiStatus === "NOT_FOUND" ||
    (status === 400 && (message.includes("place id") || message.includes("place_id")))
  ) {
    return { kind: "not_found" };
  }

  if (
    status === 429 ||
    apiStatus === "RESOURCE_EXHAUSTED" ||
    (status === 403 && message.includes("quota"))
  ) {
    return { kind: "unavailable", reason: "quota" };
  }

  if (status === 504 || apiStatus === "DEADLINE_EXCEEDED") {
    return { kind: "unavailable", reason: "timeout" };
  }

  return { kind: "unavailable", reason: "upstream" };
}

export function createGooglePlacesProvider(options: GooglePlacesProviderOptions): PlaceDataProvider {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error("Missing GOOGLE_PLACES_API_KEY for Google Places provider");
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const languageCode = options.languageCode ?? "zh-TW";
  const regionCode = options.regionCode ?? "TW";

  return {
    async lookup({ placeId, requestedAtMs, purpose }): Promise<PlaceLookup> {
      const trimmedId = placeId.trim();
      if (!trimmedId) {
        return { kind: "not_found" };
      }

      const url = new URL(`${PLACES_API_BASE}/${encodeURIComponent(trimmedId)}`);
      url.search = new URLSearchParams({ languageCode, regionCode }).toString();
      const fieldMask = purpose === "details" ? DETAILS_FIELD_MASK : AVAILABILITY_FIELD_MASK;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetchFn(url.href, {
          method: "GET",
          headers: {
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask": fieldMask,
          },
          signal: controller.signal,
        });
        const body: unknown = await response.json().catch((err: unknown) => {
          if (controller.signal.aborted) throw err;
          return null;
        });
        if (!response.ok) return classifyHttpError(response.status, body as GoogleErrorResponse | null);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return { kind: "unavailable", reason: "upstream" };
        }

        const place = body as GooglePlaceResponse;
        const attributions = purpose === "details" ? extractAttributions(place) : undefined;
        return {
          kind: "found",
          status: mapBusinessStatus(place.businessStatus),
          hours: extractHours(place, requestedAtMs),
          position: purpose === "details" ? extractPosition(place) : null,
          hoursText: purpose === "details" ? extractHoursText(place, requestedAtMs, languageCode) : null,
          ...(attributions?.length ? { attributions } : {}),
        };
      } catch (err) {
        const isTimeout =
          controller.signal.aborted ||
          (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"));
        return { kind: "unavailable", reason: isTimeout ? "timeout" : "upstream" };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
