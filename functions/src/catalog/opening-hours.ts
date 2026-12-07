import type { PlaceLookup } from "./place-provider.js";
import type { FallbackHours, SchedulePeriod } from "./restaurants.js";

const DAY = 86_400_000;
const TAIPEI_OFFSET = 28_800_000;
type Range = { opensAtMs: number; closesAtMs: number };
type Status = "open" | "closed" | "unknown";

export function taipeiMidnight(nowMs: number) {
  return Math.floor((nowMs + TAIPEI_OFFSET) / DAY) * DAY - TAIPEI_OFFSET;
}

function minutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return ((hour ?? 0) * 60 + (minute ?? 0)) * 60_000;
}

function manualDay(fallback: FallbackHours, midnightMs: number): SchedulePeriod[] {
  const local = new Date(midnightMs + TAIPEI_OFFSET);
  return fallback.exceptions?.[local.toISOString().slice(0, 10)] ??
    fallback.weekly.filter(period => period.day === local.getUTCDay());
}

function manualRanges(fallback: FallbackHours, nowMs: number): Range[] {
  const midnight = taipeiMidnight(nowMs);
  return [-1, 0, 1].flatMap(offset => {
    const day = midnight + offset * DAY;
    return manualDay(fallback, day).map(period => {
      const from = minutes(period.from), to = minutes(period.to);
      return { opensAtMs: day + from, closesAtMs: day + to + (to <= from ? DAY : 0) };
    });
  });
}

function trustedRanges(place: PlaceLookup, fallback: FallbackHours | undefined, nowMs: number): ReadonlyArray<Range> | null {
  if (place.kind === "found") {
    if (place.status === "temporarily_closed" || place.status === "permanently_closed") return [];
    if (place.hours && place.hours.coverageFromMs <= nowMs && nowMs < place.hours.coverageUntilMs) return place.hours.periods;
  }
  return fallback ? manualRanges(fallback, nowMs) : null;
}

export function openStatusAt(place: PlaceLookup, fallback: FallbackHours | undefined, nowMs: number): Status {
  const periods = trustedRanges(place, fallback, nowMs);
  if (!periods) return "unknown";
  return periods.some(period => period.opensAtMs <= nowMs && nowMs < period.closesAtMs) ? "open" : "closed";
}

export function nextAvailabilityCheck(place: PlaceLookup, fallback: FallbackHours | undefined, nowMs: number, endMs: number) {
  const edges = (trustedRanges(place, fallback, nowMs) ?? []).flatMap(period => [period.opensAtMs, period.closesAtMs]);
  if (place.kind === "found" && place.hours) edges.push(place.hours.coverageUntilMs);
  return edges.filter(edge => edge > nowMs && edge < endMs).sort((a, b) => a - b)[0];
}

export function manualHoursText(fallback: FallbackHours | undefined, nowMs: number) {
  if (!fallback) return null;
  const periods = manualDay(fallback, taipeiMidnight(nowMs));
  return periods.length ? periods.map(period => period.from + "–" + period.to).join("、") : "今天公休";
}
