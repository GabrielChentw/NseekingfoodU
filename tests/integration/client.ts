const project = "demo-nseekingfoodu";
const api = "http://127.0.0.1:5001/" + project + "/asia-east1/";
const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key";
const firestore = "http://127.0.0.1:8080/v1/projects/" + project + "/databases/(default)/documents/";

export async function call<T>(name: string, data: object = {}, token?: string): Promise<T> {
  const response = await fetch(api + name, {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: JSON.stringify({ data }),
  });
  const message = await response.json();
  if (!response.ok) throw new Error(message.error?.status + " " + message.error?.message);
  return message.result;
}

export const read = (path: string, token?: string) => fetch(firestore + path, {
  headers: token ? { authorization: "Bearer " + token } : {},
});

export async function person(displayName: string) {
  const response = await fetch(auth, { method: "POST", headers: { "content-type": "application/json", connection: "close" }, body: '{"returnSecureToken":true}' });
  const { idToken } = await response.json();
  if (!idToken) throw new Error("Auth emulator did not return an ID token");
  const profile = await call<{ uid: string; friendCode: string }>("ensureProfile", { displayName }, idToken);
  return { ...profile, token: idToken as string };
}

export async function makeFriends(host: Awaited<ReturnType<typeof person>>, guest: Awaited<ReturnType<typeof person>>) {
  const req = await call<{ inviteId: string }>("requestFriend", { friendCode: guest.friendCode }, host.token);
  await call("acceptFriend", req, guest.token);
  return req;
}
export const TEST_NOW = Date.parse("2030-01-01T12:00:00+08:00");

export async function fourPersonRoom() {
  const [host, a, b, c] = await Promise.all(["房主", "小谷", "小田", "小路"].map(person));
  await Promise.all([a!, b!, c!].map(guest => makeFriends(host!, guest)));
  const { roomId } = await call<{ roomId: string }>("createRoom", { requestId: crypto.randomUUID(), friendUids: [a!.uid, b!.uid, c!.uid] }, host!.token);
  await Promise.all([a!, b!, c!].map(guest => call("joinRoom", { inviteId: "room-" + roomId }, guest.token)));
  return { roomId, host: host!, a: a!, b: b!, c: c! };
}
