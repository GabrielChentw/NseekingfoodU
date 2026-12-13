import { describe, expect, it, vi } from "vitest";
import { openStatusAt } from "../../functions/src/catalog/opening-hours";
import { createGooglePlacesProvider } from "../../functions/src/integrations/google/places-provider";

const moment = (iso: string) => Date.parse(iso + "+08:00");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Google PlacesDataProvider", () => {
  it("rejects empty API key configuration", () => {
    expect(() => createGooglePlacesProvider({ apiKey: "   " })).toThrow(/GOOGLE_PLACES_API_KEY/);
  });

  it("sends language and region as separate Place Details query parameters", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}));
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });

    await provider.lookup({
      placeId: " place/branch ",
      requestedAtMs: moment("2030-01-01T12:00:00"),
      purpose: "details",
    });

    const url = new URL(String(fetchFn.mock.calls[0]?.[0]));
    expect(url.origin).toBe("https://places.googleapis.com");
    expect(url.pathname).toBe("/v1/places/place%2Fbranch");
    expect(Object.fromEntries(url.searchParams)).toEqual({ languageCode: "zh-TW", regionCode: "TW" });
  });

  it("selects minimal fields for availability and includes location/hoursText for details", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: "place-multi",
        businessStatus: "OPERATIONAL",
        utcOffsetMinutes: 480,
        location: { latitude: 24.9681, longitude: 121.1954 },
        currentOpeningHours: {
          periods: [
            {
              open: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 11, minute: 0 },
              close: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 14, minute: 0 },
            },
            {
              open: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 17, minute: 0 },
              close: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 20, minute: 30 },
            },
          ],
          weekdayDescriptions: [
            "星期一: 11:00 – 14:00, 17:00 – 20:30",
            "星期二: 11:00 – 14:00, 17:00 – 20:30",
            "星期三: 11:00 – 14:00, 17:00 – 20:30",
            "星期四: 11:00 – 14:00, 17:00 – 20:30",
            "星期五: 11:00 – 14:00, 17:00 – 20:30",
            "星期六: 休息",
            "星期日: 休息",
          ],
        },
      }),
    );

    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    // 2030-01-01 is Tuesday
    const requestedAtMs = moment("2030-01-01T12:00:00");

    const availability = await provider.lookup({
      placeId: "place-multi",
      requestedAtMs,
      purpose: "availability",
    });

    const firstCallHeaders = fetchFn.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(firstCallHeaders["X-Goog-FieldMask"]).not.toContain("location");
    expect(firstCallHeaders["X-Goog-FieldMask"]).not.toContain("weekdayDescriptions");
    expect(availability.kind).toBe("found");
    if (availability.kind === "found") {
      expect(availability.position).toBeNull();
      expect(availability.hoursText).toBeNull();
      expect(availability.hours?.periods).toEqual([
        { opensAtMs: moment("2030-01-01T11:00:00"), closesAtMs: moment("2030-01-01T14:00:00") },
        { opensAtMs: moment("2030-01-01T17:00:00"), closesAtMs: moment("2030-01-01T20:30:00") },
      ]);
      expect(openStatusAt(availability, undefined, moment("2030-01-01T12:00:00"))).toBe("open");
      expect(openStatusAt(availability, undefined, moment("2030-01-01T15:00:00"))).toBe("closed");
      expect(openStatusAt(availability, undefined, moment("2030-01-01T17:00:00"))).toBe("open");
    }

    fetchFn.mockResolvedValueOnce(
      jsonResponse({
        id: "place-multi",
        businessStatus: "OPERATIONAL",
        utcOffsetMinutes: 480,
        location: { latitude: 24.9681, longitude: 121.1954 },
        currentOpeningHours: {
          periods: [],
          weekdayDescriptions: [
            "星期一: 休息",
            "星期二: 11:00 – 14:00, 17:00 – 20:30",
            "星期三: 休息",
            "星期四: 休息",
            "星期五: 休息",
            "星期六: 休息",
            "星期日: 休息",
          ],
        },
      }),
    );

    const details = await provider.lookup({
      placeId: "place-multi",
      requestedAtMs,
      purpose: "details",
    });

    const secondCallHeaders = fetchFn.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(secondCallHeaders["X-Goog-FieldMask"]).toContain("location");
    expect(secondCallHeaders["X-Goog-FieldMask"]).toContain("weekdayDescriptions");
    expect(details.kind).toBe("found");
    if (details.kind === "found") {
      expect(details.position).toEqual({ lat: 24.9681, lng: 121.1954 });
      expect(details.hoursText).toBe("星期二: 11:00 – 14:00, 17:00 – 20:30");
    }
  });

  it("handles overnight periods in currentOpeningHours including midnight truncation", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: "place-overnight",
        businessStatus: "OPERATIONAL",
        utcOffsetMinutes: 480,
        currentOpeningHours: {
          periods: [
            // Carryover from yesterday 20:00 truncated at 00:00 today
            {
              open: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 0, minute: 0, truncated: true },
              close: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 2, minute: 0 },
            },
            // Tonight 20:00 to tomorrow 02:00
            {
              open: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 20, minute: 0 },
              close: { date: { year: 2030, month: 1, day: 2 }, day: 3, hour: 2, minute: 0 },
            },
          ],
        },
      }),
    );

    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const result = await provider.lookup({
      placeId: "place-overnight",
      requestedAtMs: moment("2030-01-01T01:30:00"),
      purpose: "availability",
    });

    expect(result.kind).toBe("found");
    expect(openStatusAt(result, undefined, moment("2030-01-01T01:30:00"))).toBe("open");
    expect(openStatusAt(result, undefined, moment("2030-01-01T02:00:00"))).toBe("closed");
    expect(openStatusAt(result, undefined, moment("2030-01-02T01:59:59"))).toBe("open");
    expect(openStatusAt(result, undefined, moment("2030-01-02T02:00:00"))).toBe("closed");
  });

  it("requests attributions only for details and returns valid provider names with safe links", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse({
      businessStatus: "OPERATIONAL",
      attributions: [
        { provider: "  Example data  ", providerUri: " https://example.com/data " },
        { provider: "Legacy data", providerUri: "http://example.org/data" },
        { provider: "Credit without link" },
        { provider: "Unsafe link", providerUri: "javascript:alert(1)" },
        { provider: "Invalid link", providerUri: "/relative" },
        { provider: "  ", providerUri: "https://example.com/missing-name" },
        { provider: 42 },
        null,
      ],
    }));
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const request = { placeId: "place-attribution", requestedAtMs: moment("2030-01-01T12:00:00") };

    const availability = await provider.lookup({ ...request, purpose: "availability" });
    const details = await provider.lookup({ ...request, purpose: "details" });

    const availabilityHeaders = new Headers(fetchFn.mock.calls[0]?.[1]?.headers);
    const detailsHeaders = new Headers(fetchFn.mock.calls[1]?.[1]?.headers);
    expect(availabilityHeaders.get("X-Goog-FieldMask")?.split(",")).not.toContain("attributions");
    expect(detailsHeaders.get("X-Goog-FieldMask")?.split(",")).toContain("attributions");
    expect(availability).not.toHaveProperty("attributions");
    expect(details).toMatchObject({
      kind: "found",
      attributions: [
        { provider: "Example data", providerUri: "https://example.com/data" },
        { provider: "Legacy data", providerUri: "http://example.org/data" },
        { provider: "Credit without link", providerUri: null },
        { provider: "Unsafe link", providerUri: null },
        { provider: "Invalid link", providerUri: null },
      ],
    });
  });

  it("selects today's hours by weekday label when the localized week starts on Sunday", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      businessStatus: "OPERATIONAL",
      utcOffsetMinutes: 480,
      currentOpeningHours: {
        periods: [{
          open: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 11, minute: 0 },
          close: { date: { year: 2030, month: 1, day: 1 }, day: 2, hour: 18, minute: 0 },
        }],
        weekdayDescriptions: [
          "星期日：休息",
          "星期一：營業 09:00–14:00",
          "星期二：營業 11:00–18:00",
          "星期三：休息",
          "星期四：休息",
          "星期五：休息",
          "星期六：休息",
        ],
      },
    }));
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });

    const result = await provider.lookup({
      placeId: "place-sunday-first",
      requestedAtMs: moment("2030-01-01T12:00:00"),
      purpose: "details",
    });

    expect(result).toMatchObject({ kind: "found", hoursText: "星期二：營業 11:00–18:00" });
  });

  it("handles overnight periods across Saturday to Sunday via regularOpeningHours fallback", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: "place-regular-overnight",
        businessStatus: "OPERATIONAL",
        utcOffsetMinutes: 480,
        regularOpeningHours: {
          periods: [
            { open: { day: 6, hour: 21, minute: 0 }, close: { day: 0, hour: 3, minute: 0 } },
          ],
        },
      }),
    );

    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    // 2030-01-06 is Sunday
    const result = await provider.lookup({
      placeId: "place-regular-overnight",
      requestedAtMs: moment("2030-01-06T01:30:00"),
      purpose: "availability",
    });

    expect(result.kind).toBe("found");
    expect(openStatusAt(result, undefined, moment("2030-01-06T01:30:00"))).toBe("open");
    expect(openStatusAt(result, undefined, moment("2030-01-06T03:00:00"))).toBe("closed");
  });

  it("represents 24-hour places as a single continuous period within coverage", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: "place-24h",
        businessStatus: "OPERATIONAL",
        utcOffsetMinutes: 480,
        regularOpeningHours: {
          periods: [{ open: { day: 0, hour: 0, minute: 0 } }],
        },
      }),
    );

    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const requestedAtMs = moment("2030-01-01T15:00:00");
    const result = await provider.lookup({
      placeId: "place-24h",
      requestedAtMs,
      purpose: "availability",
    });

    expect(result.kind).toBe("found");
    if (result.kind === "found") {
      expect(result.hours).toEqual({
        coverageFromMs: moment("2030-01-01T00:00:00"),
        coverageUntilMs: moment("2030-01-02T00:00:00"),
        periods: [
          {
            opensAtMs: moment("2030-01-01T00:00:00"),
            closesAtMs: moment("2030-01-02T00:00:00"),
          },
        ],
      });
    }
  });

  it("preserves holiday special closure over manual fallback hours", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: "place-holiday",
        businessStatus: "OPERATIONAL",
        utcOffsetMinutes: 480,
        currentOpeningHours: {
          periods: [],
          specialDays: [{ date: { year: 2030, month: 1, day: 1 } }],
        },
      }),
    );

    const fallback = { weekly: [{ day: 2, from: "11:00", to: "20:00" }], source: "店家確認" };
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const result = await provider.lookup({
      placeId: "place-holiday",
      requestedAtMs: moment("2030-01-01T12:00:00"),
      purpose: "availability",
    });

    expect(result.kind).toBe("found");
    if (result.kind === "found") {
      expect(result.hours?.periods).toEqual([]);
      expect(openStatusAt(result, fallback, moment("2030-01-01T12:00:00"))).toBe("closed");
    }
  });

  it("returns hours: null when schedule or timezone offset is missing, allowing fallback", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: "place-no-hours",
        businessStatus: "OPERATIONAL",
        utcOffsetMinutes: 480,
      }),
    );

    const fallback = { weekly: [{ day: 2, from: "11:00", to: "20:00" }], source: "店家確認" };
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const result = await provider.lookup({
      placeId: "place-no-hours",
      requestedAtMs: moment("2030-01-01T12:00:00"),
      purpose: "availability",
    });

    expect(result.kind).toBe("found");
    if (result.kind === "found") {
      expect(result.hours).toBeNull();
      expect(openStatusAt(result, fallback, moment("2030-01-01T12:00:00"))).toBe("open");
      expect(openStatusAt(result, undefined, moment("2030-01-01T12:00:00"))).toBe("unknown");
    }
  });

  it("treats explicit empty regular hours as closed even with manual fallback", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      businessStatus: "OPERATIONAL",
      utcOffsetMinutes: 480,
      regularOpeningHours: { periods: [] },
    }));
    const fallback = { weekly: [{ day: 2, from: "11:00", to: "20:00" }], source: "店家確認" };
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const now = moment("2030-01-01T12:00:00");

    const result = await provider.lookup({ placeId: "place-closed", requestedAtMs: now, purpose: "availability" });

    expect(result).toMatchObject({ kind: "found", hours: { periods: [] } });
    expect(openStatusAt(result, fallback, now)).toBe("closed");
  });

  it("keeps the status unknown when the current hours only contain display text", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      businessStatus: "OPERATIONAL",
      utcOffsetMinutes: 480,
      currentOpeningHours: { weekdayDescriptions: ["星期二: 11:00–20:00"] },
    }));
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const now = moment("2030-01-01T12:00:00");

    const result = await provider.lookup({ placeId: "place-text-only", requestedAtMs: now, purpose: "details" });

    expect(result).toMatchObject({ kind: "found", hours: null, hoursText: "星期二: 11:00–20:00" });
    expect(openStatusAt(result, undefined, now)).toBe("unknown");
  });

  it("preserves temporarily_closed and permanently_closed business statuses", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ id: "place-temp", businessStatus: "CLOSED_TEMPORARILY", utcOffsetMinutes: 480 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ id: "place-perm", businessStatus: "CLOSED_PERMANENTLY", utcOffsetMinutes: 480 }),
      );

    const fallback = { weekly: [{ day: 2, from: "11:00", to: "20:00" }], source: "店家確認" };
    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn });
    const now = moment("2030-01-01T12:00:00");

    const temp = await provider.lookup({ placeId: "place-temp", requestedAtMs: now, purpose: "availability" });
    const perm = await provider.lookup({ placeId: "place-perm", requestedAtMs: now, purpose: "availability" });

    expect(temp.kind === "found" && temp.status).toBe("temporarily_closed");
    expect(perm.kind === "found" && perm.status).toBe("permanently_closed");
    expect(openStatusAt(temp, fallback, now)).toBe("closed");
    expect(openStatusAt(perm, fallback, now)).toBe("closed");
  });

  it("maps 404, 429 quota, 5xx upstream, and AbortError timeout correctly", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: { code: 404, status: "NOT_FOUND" } }, 404))
      .mockResolvedValueOnce(jsonResponse({ error: { code: 429, status: "RESOURCE_EXHAUSTED" } }, 429))
      .mockResolvedValueOnce(jsonResponse({ error: { code: 503, status: "UNAVAILABLE" } }, 503))
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            });
          }),
      );

    const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn, timeoutMs: 25 });
    const now = moment("2030-01-01T12:00:00");

    expect(await provider.lookup({ placeId: "missing", requestedAtMs: now, purpose: "availability" })).toEqual({
      kind: "not_found",
    });
    expect(await provider.lookup({ placeId: "quota", requestedAtMs: now, purpose: "availability" })).toEqual({
      kind: "unavailable",
      reason: "quota",
    });
    expect(await provider.lookup({ placeId: "down", requestedAtMs: now, purpose: "availability" })).toEqual({
      kind: "unavailable",
      reason: "upstream",
    });
    expect(await provider.lookup({ placeId: "slow", requestedAtMs: now, purpose: "availability" })).toEqual({
      kind: "unavailable",
      reason: "timeout",
    });
  });

  it("keeps the timeout active while reading the response body", async () => {
    vi.useFakeTimers();
    try {
      const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
        const body = new Response();
        const signal = init?.signal;
        vi.spyOn(body, "json").mockImplementation(() => new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        }));
        return body;
      });
      const provider = createGooglePlacesProvider({ apiKey: "fake-key", fetchFn, timeoutMs: 25 });
      const lookup = provider.lookup({
        placeId: "slow-body",
        requestedAtMs: moment("2030-01-01T12:00:00"),
        purpose: "details",
      });

      await vi.advanceTimersByTimeAsync(25);

      expect(fetchFn.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
      await expect(lookup).resolves.toEqual({ kind: "unavailable", reason: "timeout" });
    } finally {
      vi.useRealTimers();
    }
  });
});
