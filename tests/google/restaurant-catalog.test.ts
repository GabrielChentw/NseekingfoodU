import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createCatalog } from "../../functions/src/catalog/catalog";
import { googlePlaceVerification } from "../../functions/src/catalog/google-place-verification";
import type { PlaceDataProvider } from "../../functions/src/catalog/place-provider";
import { fixtureRestaurants, googleRestaurants, restaurantSeeds } from "../../functions/src/catalog/restaurants";

const csv = readFileSync(new URL("../../docs/runbooks/google-place-verification.csv", import.meta.url), "utf8");
const expectedPlacesByName = new Map(csv.trimEnd().split(/\r?\n/).slice(1).map(line => {
  const fields = [...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map(match => match[1]!.replaceAll('""', '"'));
  expect(fields).toHaveLength(11);
  const [name, , , placeId, status, needsManualReview] = fields;
  return [name, { placeId, status, needsManualReview: needsManualReview === "true" }];
}));

describe("Google restaurant catalog", () => {
  it("matches all 73 verification rows by input name and preserves the existing restaurant IDs", () => {
    expect(expectedPlacesByName.size).toBe(73);
    expect(googlePlaceVerification).toHaveLength(73);
    const catalogPlacesByName = new Map(googlePlaceVerification.map(([name, placeId, status, needsManualReview]) => [
      name, { placeId, status, needsManualReview },
    ]));
    expect(catalogPlacesByName).toEqual(expectedPlacesByName);
    expect(googleRestaurants.map(({ id, name }) => ({ id, name }))).toEqual(
      restaurantSeeds.map(({ id, name }) => ({ id, name })),
    );
    expect(new Set(restaurantSeeds.map(seed => seed.name))).toEqual(new Set(expectedPlacesByName.keys()));
    expect(new Set(restaurantSeeds.map(seed => seed.id)).size).toBe(73);
    for (const seed of googleRestaurants) {
      expect(seed.placeId).toBe(expectedPlacesByName.get(seed.name)?.placeId || undefined);
    }
  });

  it("activates only 68 verified restaurants and uses their matched Place IDs", async () => {
    const lookup = vi.fn<PlaceDataProvider["lookup"]>().mockResolvedValue({ kind: "not_found" });
    const catalog = createCatalog(googleRestaurants, { lookup });
    const verified = restaurantSeeds.filter(({ name }) => {
      const row = expectedPlacesByName.get(name);
      return row?.status === "verified" && !row.needsManualReview && row.placeId;
    });

    expect(catalog.list()).toHaveLength(68);
    expect(catalog.list()).toEqual(verified.map(({ id, name }) => ({ id, name })));
    await expect(catalog.details("ncu-025", 0)).rejects.toMatchObject({ code: "not-found" });
    expect(lookup).not.toHaveBeenCalled();

    await catalog.details("ncu-006", 0);
    expect(lookup).toHaveBeenCalledWith({
      placeId: expectedPlacesByName.get("雙響丼")?.placeId,
      requestedAtMs: 0,
      purpose: "details",
    });
  });

  it("keeps fixture hours out of the Google catalog", () => {
    const fixtureSources = fixtureRestaurants.flatMap(seed => seed.fallbackHours ? [seed.fallbackHours.source] : []);
    const googleSources = googleRestaurants.flatMap(seed => seed.fallbackHours ? [seed.fallbackHours.source] : []);
    for (const source of fixtureSources) {
      expect(googleSources).not.toContain(source);
    }
  });

  it("identifies external hours and manual fallback separately", async () => {
    const seed = fixtureRestaurants.find(restaurant => restaurant.id === "fallback")!;
    const attributions = [{ provider: "Third-party provider", providerUri: "https://example.com" }];
    const lookup = vi.fn<PlaceDataProvider["lookup"]>()
      .mockResolvedValueOnce({ kind: "found", status: "operational", position: null, hours: null, hoursText: "09:00–17:00", attributions })
      .mockResolvedValueOnce({ kind: "unavailable", reason: "timeout" });
    const catalog = createCatalog([seed], { lookup });

    await expect(catalog.details(seed.id, 0)).resolves.toMatchObject({ hoursSource: "provider", attributions });
    await expect(catalog.details(seed.id, 0)).resolves.toMatchObject({ hoursSource: "manual" });
  });
});
