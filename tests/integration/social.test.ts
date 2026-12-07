import { expect, it } from "vitest";
import { call, makeFriends, person, read } from "./client";

it("accepts a friend twice without duplicating the friendship and protects the inbox", async () => {
  const [a, b] = await Promise.all([person("小美"), person("小文")]);
  const invitation = await makeFriends(a, b);
  await expect(call("acceptFriend", invitation, b.token)).resolves.toEqual({ friendUid: a.uid });
  expect((await read("users/" + a.uid + "/friends/" + b.uid, a.token)).status).toBe(200);
  expect((await read("users/" + b.uid + "/inbox/" + invitation.inviteId, a.token)).status).toBe(403);
  await expect(call("requestFriend", { friendCode: a.friendCode }, a.token)).rejects.toThrow("INVALID_ARGUMENT");
}, 25000);
