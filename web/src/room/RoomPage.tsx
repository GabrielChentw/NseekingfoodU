import { useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import type { Candidate, Profile, RoomView } from "../../../functions/src/contracts";
import { db } from "../lib/firebase";
import { errorMessage, invoke } from "../lib/api";
import { FoodMap } from "../map/FoodMap";
import { TrendingList } from "../ratings/TrendingList";
import { formatCountdown, useCountdown } from "./countdown";
import { Wheel } from "./Wheel";

export function RoomPage({ roomId, profile, restaurants }: { roomId: string; profile: Profile; restaurants: Candidate[] }) {
  const [room, setRoom] = useState<RoomView>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const watchedVote = useRef(false);
  const remaining = useCountdown(roomId, room?.phase === "voting" ? room.deadlineAtMs : undefined);

  useEffect(() => onSnapshot(doc(db, "rooms", roomId), snapshot => {
    if (!snapshot.exists()) {
      setError("找不到這個房間");
      return;
    }
    const view = snapshot.data() as RoomView;
    if (view.phase === "voting" || view.phase === "closing") watchedVote.current = true;
    setRoom(view);
  }, cause => setError(errorMessage(cause))), [roomId]);

  async function action(name: string, data: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try { await invoke(name, { ...data, roomId }); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  if (!room) return <section className="panel room-status"><p role={error ? "alert" : "status"}>{error || "載入房間…"}</p></section>;
  if (room.phase === "completed" && room.result) {
    return <Wheel result={room.result} restaurants={restaurants} uid={profile.uid} roomId={roomId} animate={watchedVote.current} />;
  }
  if (room.phase === "no_result") return <section className="panel room-status"><h1>沒有可抽的店</h1><p className="muted">這輪已結束，可以回首頁再開一間房。</p></section>;
  if (room.phase === "closing") return <section className="panel room-status"><h1>正在結算</h1><p role="status">等一下，輪盤準備揭曉。</p></section>;

  if (room.phase === "lobby" || room.phase === "preparing") {
    const host = room.hostUid === profile.uid;
    return <section className="panel room-lobby">
      <p className="eyebrow">臨時房間</p>
      <div className="section-title"><h1>今天吃什麼？</h1><span className="status-tag">{room.members.length} 人進房</span></div>
      <ul className="divider-list">{room.members.map(member => <li key={member.uid}>
        <span>{member.displayName}</span><small>{member.uid === room.hostUid ? "房主" : "已加入"}</small>
      </li>)}</ul>
      {(error || room.startError) && <p role="alert" className="notice error">{error ||
        (room.startError === "NO_OPEN_RESTAURANTS" ? "現在沒有確認營業的店家。" : "暫時無法確認營業狀態，請重試。")}</p>}
      {host ? <button className="primary full" disabled={busy} onClick={() => void action("beginRound", {})}>
        {room.phase === "preparing" && busy ? "確認營業店家…" : room.phase === "preparing" ? "重試開始投票" : "開始投票"}
      </button> : <p role="status" className="muted">{room.phase === "preparing" ? "正在確認營業店家…" : "等待房主開始投票"}</p>}
    </section>;
  }

  const eligiblePicks = picks.filter(id => room.candidateIds.includes(id));
  const responded = room.respondedUids.includes(profile.uid);
  const disabled = busy || responded || remaining === 0;
  function toggle(id: string) {
    if (disabled || !room?.candidateIds.includes(id)) return;
    setPicks(eligiblePicks.includes(id) ? eligiblePicks.filter(picked => picked !== id)
      : eligiblePicks.length < 3 ? [...eligiblePicks, id] : eligiblePicks);
  }
  return <div className="vote-layout">
    <section className="panel vote-header">
      <div className="section-title"><h1>想吃哪一家？</h1><span className="countdown" role="timer" aria-label="剩餘時間">{formatCountdown(remaining)}</span></div>
      <p className="muted">{room.respondedUids.length}/{room.members.length} 人已回應 · 每人最多 3 家</p>
    </section>
    <TrendingList roomId={roomId} ids={room.candidateIds} restaurants={restaurants} focus={setFocusedId} />
    <FoodMap restaurants={restaurants} candidateIds={room.candidateIds} picks={eligiblePicks} toggle={toggle}
      focusedId={focusedId} focus={setFocusedId} disabled={disabled} />
    <section className="panel vote-actions">
      {error && <p role="alert" className="notice error">{error}</p>}
      {responded ? <p role="status">已回應，等待揭曉。</p> : remaining === 0 ? <p role="status">投票截止，等候結算。</p> : <>
        <div className="vote-picks" aria-live="polite">
          <strong>已選 {eligiblePicks.length}/3</strong>
          <p>{eligiblePicks.length
            ? eligiblePicks.map(id => restaurants.find(store => store.id === id)?.name ?? id).join("、") : "從營業中的店家選擇"}</p>
        </div>
        <div className="actions">
          <button type="button" className="primary" disabled={disabled || !eligiblePicks.length}
            onClick={() => void action("submitBallot", { restaurantIds: eligiblePicks })}>送出選擇 {eligiblePicks.length}/3</button>
          <button type="button" className="secondary" disabled={disabled}
            onClick={() => void action("submitBallot", { restaurantIds: [] })}>放棄投票</button>
        </div>
      </>}
    </section>
  </div>;
}
