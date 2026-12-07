import { describe, expect, it } from "vitest";
import { nextAvailabilityCheck, openStatusAt } from "../../functions/src/catalog/opening-hours";
import type { PlaceLookup } from "../../functions/src/catalog/place-provider";

const moment = (iso: string) => Date.parse(iso + "+08:00");
const source = (periods: { opensAtMs: number; closesAtMs: number }[], status: "operational" | "temporarily_closed" = "operational"): PlaceLookup => ({
  kind: "found", status, position: null, hoursText: null,
  hours: { coverageFromMs: moment("2030-01-01T00:00:00"), coverageUntilMs: moment("2030-01-04T00:00:00"), periods },
});
const fallback = { weekly: [{ day: 2, from: "11:00", to: "20:00" }], source: "店家確認" };

describe("restaurant eligibility", () => {
  it("treats the opening time as inclusive and a same-day schedule gap as closed", () => {
    const hours = source([
      { opensAtMs: moment("2030-01-01T11:00:00"), closesAtMs: moment("2030-01-01T14:00:00") },
      { opensAtMs: moment("2030-01-01T17:00:00"), closesAtMs: moment("2030-01-01T20:00:00") },
    ]);
    expect(openStatusAt(hours, fallback, moment("2030-01-01T11:00:00"))).toBe("open");
    expect(openStatusAt(hours, fallback, moment("2030-01-01T14:00:00"))).toBe("closed");
    expect(openStatusAt(hours, fallback, moment("2030-01-01T20:00:00"))).toBe("closed");
  });
  it("preserves special closures and explicit business status", () => {
    const now = moment("2030-01-01T12:00:00");
    expect(openStatusAt(source([]), fallback, now)).toBe("closed");
    expect(openStatusAt(source([], "temporarily_closed"), fallback, now)).toBe("closed");
    expect(openStatusAt({ kind: "not_found" }, fallback, now)).toBe("open");
    expect(openStatusAt({ kind: "unavailable", reason: "quota" }, undefined, now)).toBe("unknown");
  });
  it("uses yesterday’s independently confirmed overnight period after midnight", () => {
    const overnight = { weekly: [{ day: 2, from: "20:00", to: "01:00" }], source: "店家確認" };
    const unavailable = { kind: "not_found" } as const;
    expect(openStatusAt(unavailable, overnight, moment("2030-01-02T00:59:59"))).toBe("open");
    expect(openStatusAt(unavailable, overnight, moment("2030-01-02T01:00:00"))).toBe("closed");
  });
  it("rechecks a closed shop when the provider coverage ends during the round", () => {
    const midnight = moment("2030-01-02T00:00:00");
    const place: PlaceLookup = {
      kind: "found", status: "operational", position: null, hoursText: null,
      hours: { coverageFromMs: midnight - 86_400_000, coverageUntilMs: midnight, periods: [] },
    };
    expect(nextAvailabilityCheck(place, undefined, midnight - 60_000, midnight + 120_000)).toBe(midnight);
  });
});
