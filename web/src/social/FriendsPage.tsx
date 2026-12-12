import { useEffect, useRef, useState, type FormEvent } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import type { Friend, Invite, Profile } from "../../../functions/src/contracts";
import { db } from "../lib/firebase";
import { errorMessage, invoke } from "../lib/api";

type InboxItem = Invite & { id: string };

export function FriendsPage({ profile, openRoom }: { profile: Profile; openRoom: (roomId: string) => void }) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [code, setCode] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());

  useEffect(() => {
    const stopFriends = onSnapshot(collection(db, "users", profile.uid, "friends"),
      snapshot => setFriends(snapshot.docs.map(doc => doc.data() as Friend)), cause => setError(errorMessage(cause)));
    const stopInbox = onSnapshot(collection(db, "users", profile.uid, "inbox"),
      snapshot => setInbox(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() as Invite })).filter(invite => invite.status === "pending")
        .sort((a, b) => b.createdAtMs - a.createdAtMs)), cause => setError(errorMessage(cause)));
    return () => { stopFriends(); stopInbox(); };
  }, [profile.uid]);

  async function action(name: string, run: () => Promise<void>) {
    setBusy(name);
    setError("");
    setStatus("");
    try { await run(); } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(""); }
  }

  function addFriend(event: FormEvent) {
    event.preventDefault();
    void action("friend", async () => {
      await invoke("requestFriend", { friendCode: code });
      setStatus("好友邀請已送出");
      setCode("");
    });
  }

  function create() {
    void action("room", async () => {
      const { roomId } = await invoke<{ roomId: string }>("createRoom", { friendUids: picked, requestId: requestId.current });
      requestId.current = crypto.randomUUID();
      openRoom(roomId);
    });
  }

  return <div className="stack home-social">
    <section className="panel" id="home-invites" aria-labelledby="invite-heading" tabIndex={-1}>
      <div className="section-title"><h2 id="invite-heading">好友邀請</h2><span className="code" aria-label="你的好友代號">{profile.friendCode}</span></div>
      <form className="inline-form" onSubmit={addFriend}>
        <label>好友代號<input value={code} onChange={event => setCode(event.target.value)} required maxLength={10} placeholder="輸入對方的代號" /></label>
        <button className="secondary" disabled={!!busy}>加好友</button>
      </form>
      {status && <p role="status" className="notice">{status}</p>}
      {error && <p role="alert" className="notice error">{error}</p>}
      {inbox.length > 0 && <ul className="divider-list">
        {inbox.map(invite => <li key={invite.id}>
          <span>{invite.sender.displayName}<small>{invite.kind === "friend" ? "想加你為好友" : "邀你一起選餐"}</small></span>
          <button className="secondary" disabled={!!busy} onClick={() => void action(invite.id, async () => {
            if (invite.kind === "friend") await invoke("acceptFriend", { inviteId: invite.id });
            else openRoom((await invoke<{ roomId: string }>("joinRoom", { inviteId: invite.id })).roomId);
          })}>{invite.kind === "friend" ? "接受好友" : "加入房間"}</button>
        </li>)}
      </ul>}
    </section>
    <section className="panel" id="home-party" aria-labelledby="party-heading" tabIndex={-1}>
      <h2 id="party-heading">揪團選餐</h2>
      <p className="muted">從好友名單選出這餐要邀請的人。</p>
      {friends.length === 0 && <p className="muted">加好友後，就能在這裡選人。</p>}
      <ul className="divider-list">
        {friends.map(friend => <li key={friend.uid}>
          <label className="friend-check"><input type="checkbox" checked={picked.includes(friend.uid)} onChange={event => {
            setPicked(old => event.target.checked ? [...old, friend.uid] : old.filter(uid => uid !== friend.uid));
            requestId.current = crypto.randomUUID();
          }} />{friend.displayName}</label>
        </li>)}
      </ul>
      <button className="primary full" disabled={!!busy} onClick={create}>{busy === "room" ? "開房中…" : "建立房間"}</button>
    </section>
  </div>;
}
