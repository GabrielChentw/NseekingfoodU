import { taipeiMidnight } from "./opening-hours.js";
import type { PlaceDataProvider } from "./place-provider.js";

const positions: Record<string, { lat: number; lng: number }> = {
  beef: { lat: 24.970, lng: 121.193 }, tofu: { lat: 24.967, lng: 121.196 },
  rice: { lat: 24.969, lng: 121.190 }, curry: { lat: 24.965, lng: 121.193 },
  closed: { lat: 24.971, lng: 121.197 }, fallback: { lat: 24.967, lng: 121.191 },
};
const sampleHours: Record<string, string | null> = { curry: "00:00–12:00", closed: "今天公休", fallback: null };

export const fixturePlaceProvider: PlaceDataProvider = {
  async lookup({ placeId, requestedAtMs, purpose }) {
    const id = placeId.replace(/^fixture-/, "");
    const position = positions[id];
    if (!position) return { kind: "not_found" };
    const day = taipeiMidnight(requestedAtMs);
    const fullDay = day + 86_400_000;
    const end = id === "curry" ? day + 43_230_000 : fullDay;
    return {
      kind: "found", status: "operational",
      position: purpose === "details" ? position : null,
      hoursText: purpose === "details" ? (id in sampleHours ? sampleHours[id]! : "24 小時營業") : null,
      hours: id === "fallback" ? null : {
        coverageFromMs: day, coverageUntilMs: fullDay,
        periods: id === "closed" ? [] : [{ opensAtMs: day, closesAtMs: end }],
      },
    };
  },
};
