import { afterEach, expect, it } from "vitest";
import { call, fourPersonRoom, person, read, TEST_NOW } from "./client";

afterEach(async () => { await call("fixtureTick", { resetClock: true }); });

it("sets the full deadline, weighs duplicates, and counts only three submitted ratings", async () => {
  await call("fixtureTick", { nowMs: TEST_NOW });
  const { roomId, host, a, b, c } = await fourPersonRoom();
  await expect(call("beginRound", { roomId }, a.token)).rejects.toThrow("PERMISSION_DENIED");
  const start = await call<{ deadlineAtMs: number }>("beginRound", { roomId }, host.token);
  expect(start.deadlineAtMs).toBe(TEST_NOW + 180000);
  await expect(call("submitBallot", { roomId, restaurantIds: ["closed"] }, a.token)).rejects.toThrow("FAILED_PRECONDITION");
  await expect(call("submitBallot", { roomId, restaurantIds: ["beef", "tofu", "rice", "curry"] }, a.token)).rejects.toThrow("INVALID_ARGUMENT");
  await Promise.all([host, a, b, c].map((user, index) => call("submitBallot", { roomId, restaurantIds: index === 3 ? [] : ["beef"] }, user.token)));
  await call("fixtureTick", {});
  const outsider = await person("路過");
  expect((await read("rooms/" + roomId, outsider.token)).status).toBe(403);
  const room = await (await read("rooms/" + roomId, host.token)).json();
  expect(room.fields.phase.stringValue).toBe("completed");
  expect(room.fields.result.mapValue.fields.tickets.arrayValue.values.map((ticket: { stringValue: string }) => ticket.stringValue)).toEqual(["beef", "beef", "beef"]);
  await Promise.all([host, a, b].map((user, index) => call("rateResult", { roomId, score: [5, 4, 3][index] }, user.token)));
  await expect(call("rateResult", { roomId, score: 5 }, host.token)).resolves.toEqual({ recorded: true });
  await expect(call("rateResult", { roomId, score: 2 }, host.token)).rejects.toThrow("FAILED_PRECONDITION");
  const next = await call<{ roomId: string }>("createRoom", { friendUids: [], requestId: crypto.randomUUID() }, host.token);
  await call("beginRound", next, host.token);
  const ranking = await call<{ entries: object[] }>("getTrending", next, host.token);
  expect(ranking.entries[0]).toEqual({ restaurantId: "beef", pinecones: 12, ratingCount: 3 });
  await call("fixtureTick", { nowMs: TEST_NOW + 604800000 });
  const boundary = await call<{ roomId: string }>("createRoom", { friendUids: [], requestId: crypto.randomUUID() }, host.token);
  await call("beginRound", boundary, host.token);
  expect((await call<{ entries: object[] }>("getTrending", boundary, host.token)).entries).toHaveLength(1);
  await call("fixtureTick", { nowMs: TEST_NOW + 604800001, clockOnly: true });
  expect((await call<{ entries: object[] }>("getTrending", boundary, host.token)).entries).toHaveLength(0);
}, 90000);

it("removes a restaurant that closes mid-vote and finishes with no client at the deadline", async () => {
  await call("fixtureTick", { nowMs: TEST_NOW });
  const { roomId, host, a, b } = await fourPersonRoom();
  await call("beginRound", { roomId }, host.token);
  await call("submitBallot", { roomId, restaurantIds: ["curry"] }, host.token);
  await call("submitBallot", { roomId, restaurantIds: ["rice"] }, a.token);
  await call("fixtureTick", { nowMs: TEST_NOW + 30000 });
  const before = await (await read("rooms/" + roomId, host.token)).json();
  expect(before.fields.candidateIds.arrayValue.values.map((value: { stringValue: string }) => value.stringValue)).not.toContain("curry");
  await call("fixtureTick", { nowMs: TEST_NOW + 180000, clockOnly: true });
  await expect(call("submitBallot", { roomId, restaurantIds: ["rice"] }, b.token)).rejects.toThrow("FAILED_PRECONDITION");
  await call("fixtureTick");
  const after = await (await read("rooms/" + roomId, host.token)).json();
  expect(after.fields.result.mapValue.fields.restaurantId.stringValue).toBe("rice");
  await expect(call("submitBallot", { roomId, restaurantIds: ["rice"] }, (await person("未加入")).token)).rejects.toThrow("PERMISSION_DENIED");
}, 90000);
