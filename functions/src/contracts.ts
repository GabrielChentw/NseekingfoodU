import type { Coordinates } from "./catalog/place-provider.js";
export type Candidate = { id: string; name: string };
export type PlaceAttribution = { provider: string; providerUri: string | null };
export type PlaceDetails = {
  position: Coordinates | null;
  hoursText: string | null;
  hoursSource?: "provider" | "manual";
  attributions?: PlaceAttribution[];
  status: "open" | "closed" | "unknown";
};
export type Friend = { uid: string; displayName: string };
export type Profile = Friend & { friendCode: string };
export type Invite = { kind: "friend" | "room"; sender: Friend; status: "pending" | "accepted"; roomId?: string; createdAtMs: number };
export type RoomPhase = "lobby" | "preparing" | "voting" | "closing" | "completed" | "no_result";
export type StartError = "NO_OPEN_RESTAURANTS" | "AVAILABILITY_UNAVAILABLE";
export type RoundResult = { restaurantId: string; tickets: string[]; winningIndex: number; revealedAtMs: number };
export type RoomView = {
  hostUid: string; members: Friend[]; memberUids: string[]; respondedUids: string[];
  candidateIds: string[]; phase: RoomPhase; createdAtMs: number;
  attemptId?: string; prepareLeaseUntilMs?: number; startedAtMs?: number; deadlineAtMs?: number;
  closingToken?: string; closingLeaseUntilMs?: number; result?: RoundResult | null; startError?: StartError | null;
};
export type Ballot = { restaurantIds: string[]; submittedAtMs: number };
export type Rating = { roomId: string; restaurantId: string; uid: string; score: number; createdAtMs: number };
export type RankingEntry = { restaurantId: string; pinecones: number; ratingCount: number };
