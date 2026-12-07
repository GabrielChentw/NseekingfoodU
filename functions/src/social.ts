import { randomBytes } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Invite, Profile } from "./contracts.js";
import { documentId, requiredText } from "./validation.js";

export async function ensureProfile(db: Firestore, uid: string, data: { displayName?: unknown }) {
  const displayName = requiredText(data.displayName, "暱稱", 30);
  const ref = db.doc("users/" + uid);
  for (let attempt = 0; attempt < 6; attempt++) {
    const friendCode = randomBytes(5).toString("hex").toUpperCase();
    const result = await db.runTransaction(async transaction => {
      const existing = (await transaction.get(ref)).data() as Profile | undefined;
      if (existing) return { uid, friendCode: existing.friendCode };
      const index = db.doc("friendCodes/" + friendCode);
      if ((await transaction.get(index)).exists) return null;
      transaction.create(index, { uid });
      transaction.create(ref, { uid, friendCode, displayName } satisfies Profile);
      return { uid, friendCode };
    });
    if (result) return result;
  }
  throw new HttpsError("unavailable", "無法建立好友代號，請再試一次");
}

export async function requestFriend(db: Firestore, uid: string, data: { friendCode?: unknown }, nowMs: number) {
  const code = requiredText(data.friendCode, "好友代號", 10).toUpperCase();
  if (!/^[0-9A-F]{10}$/.test(code)) throw new HttpsError("invalid-argument", "好友代號格式不正確");
  return db.runTransaction(async transaction => {
    const otherUid = (await transaction.get(db.doc("friendCodes/" + code))).get("uid") as string | undefined;
    if (!otherUid) throw new HttpsError("not-found", "找不到這個好友代號");
    if (uid === otherUid) throw new HttpsError("invalid-argument", "不能加自己為好友");
    const sender = (await transaction.get(db.doc("users/" + uid))).data() as Profile | undefined;
    if (!sender) throw new HttpsError("failed-precondition", "請先設定帳號");
    const inviteId = "friend-" + uid;
    const ref = db.doc("users/" + otherUid + "/inbox/" + inviteId);
    if (!(await transaction.get(ref)).exists) {
      transaction.create(ref, {
        kind: "friend", sender: { uid, displayName: sender.displayName }, status: "pending", createdAtMs: nowMs,
      } satisfies Invite);
    }
    return { inviteId };
  });
}

export async function acceptFriend(db: Firestore, uid: string, data: { inviteId?: unknown }) {
  const inviteRef = db.doc("users/" + uid + "/inbox/" + documentId(data.inviteId, "邀請"));
  return db.runTransaction(async transaction => {
    const invite = (await transaction.get(inviteRef)).data() as Invite | undefined;
    if (!invite || invite.kind !== "friend") throw new HttpsError("not-found", "找不到你的好友邀請");
    const friendUid = invite.sender.uid;
    if (invite.status === "accepted") return { friendUid };
    const receiver = (await transaction.get(db.doc("users/" + uid))).data() as Profile | undefined;
    if (!receiver) throw new HttpsError("failed-precondition", "請先設定帳號");
    transaction.set(db.doc("users/" + uid + "/friends/" + friendUid), invite.sender);
    transaction.set(db.doc("users/" + friendUid + "/friends/" + uid), { uid, displayName: receiver.displayName });
    transaction.update(inviteRef, { status: "accepted" });
    return { friendUid };
  });
}
