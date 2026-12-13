import type { PlaceAttribution } from "../contracts.js";

export type Coordinates = { lat: number; lng: number };
export type PlaceStatus = "operational" | "temporarily_closed" | "permanently_closed" | "unknown";
export type PlaceHours = {
  coverageFromMs: number;
  coverageUntilMs: number;
  periods: ReadonlyArray<{ opensAtMs: number; closesAtMs: number }>;
};
export type PlaceLookup =
  | {
      kind: "found";
      status: PlaceStatus;
      hours: PlaceHours | null;
      position: Coordinates | null;
      hoursText: string | null;
      attributions?: PlaceAttribution[];
    }
  | { kind: "not_found" }
  | { kind: "unavailable"; reason: "timeout" | "quota" | "upstream" };

export interface PlaceDataProvider {
  lookup(input: { placeId: string; requestedAtMs: number; purpose: "availability" | "details" }): Promise<PlaceLookup>;
}
