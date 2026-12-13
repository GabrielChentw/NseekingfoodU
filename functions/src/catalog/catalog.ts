import { HttpsError } from "firebase-functions/v2/https";
import type { Candidate, PlaceDetails } from "../contracts.js";
import { manualHoursText, nextAvailabilityCheck, openStatusAt } from "./opening-hours.js";
import type { PlaceDataProvider, PlaceLookup } from "./place-provider.js";
import type { RestaurantSeed } from "./restaurants.js";

export function createCatalog(seeds: RestaurantSeed[], provider: PlaceDataProvider) {
  const verified = new Map(seeds.filter(seed => seed.verification === "verified").map(seed => [seed.id, seed]));
  async function lookup(seed: RestaurantSeed, nowMs: number, purpose: "availability" | "details"): Promise<PlaceLookup> {
    if (!seed.placeId) return { kind: "not_found" };
    try {
      return await provider.lookup({ placeId: seed.placeId, requestedAtMs: nowMs, purpose });
    } catch {
      return { kind: "unavailable", reason: "upstream" };
    }
  }

  return {
    list(): Candidate[] {
      return [...verified.values()].map(({ id, name }) => ({ id, name }));
    },
    async details(id: string, nowMs: number): Promise<PlaceDetails> {
      const seed = verified.get(id);
      if (!seed) throw new HttpsError("not-found", "找不到店家");
      const place = await lookup(seed, nowMs, "details");
      const providerHours = place.kind === "found" ? place.hoursText : null;
      const hoursText = providerHours ?? manualHoursText(seed.fallbackHours, nowMs);
      return {
        status: openStatusAt(place, seed.fallbackHours, nowMs),
        position: place.kind === "found" ? place.position : null,
        hoursText,
        ...(hoursText ? { hoursSource: providerHours ? "provider" : "manual" } as const : {}),
        ...(place.kind === "found" && place.attributions?.length ? { attributions: place.attributions } : {}),
      };
    },
    async resolveEligibility(ids: string[], nowMs: number, windowEndsAtMs?: number) {
      const eligibleIds: string[] = [], unknownIds: string[] = [];
      const nextChecks: Array<{ restaurantId: string; runAtMs: number }> = [];
      for (let offset = 0; offset < ids.length; offset += 8) {
        const results = await Promise.all(ids.slice(offset, offset + 8).map(async id => {
          const seed = verified.get(id);
          if (!seed) return { id, status: "unknown", next: undefined };
          const place = await lookup(seed, nowMs, "availability");
          return {
            id, status: openStatusAt(place, seed.fallbackHours, nowMs),
            next: windowEndsAtMs ? nextAvailabilityCheck(place, seed.fallbackHours, nowMs, windowEndsAtMs) : undefined,
          };
        }));
        for (const { id, status, next } of results) {
          if (status === "open") eligibleIds.push(id);
          if (status === "unknown") unknownIds.push(id);
          if (next !== undefined) nextChecks.push({ restaurantId: id, runAtMs: next });
        }
      }
      return { eligibleIds, unknownIds, nextChecks };
    },
  };
}
export type Catalog = ReturnType<typeof createCatalog>;
