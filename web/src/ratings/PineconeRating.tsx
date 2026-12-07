import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firebase";
import { errorMessage, invoke } from "../lib/api";

export function PineconeRating({ roomId, uid }: { roomId: string; uid: string }) {
  const [score, setScore] = useState(0);
  const [saved, setSaved] = useState(0);
  const [skipped, setSkipped] = useState(() => localStorage.getItem("skipped:" + roomId + ":" + uid) === "true");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => onSnapshot(doc(db, "ratings", roomId + "_" + uid), snapshot => {
    if (snapshot.exists()) setSaved(snapshot.data().score);
  }, cause => setError(errorMessage(cause))), [roomId, uid]);

  async function submit() {
    setBusy(true);
    setError("");
    try { await invoke("rateResult", { roomId, score }); setSaved(score); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  if (saved || skipped) return <p role="status" className="notice">{saved ? "已給 " + saved + " 顆松果" : "已略過評分"}</p>;
  return <section className="rating">
    <h2>你給這個提議幾顆松果？</h2>
    <div className="rating-options" aria-label="松果評分">
      {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" className="secondary" aria-label={value + " 顆松果"}
        aria-pressed={score === value} onClick={() => setScore(value)} disabled={busy}>{value}</button>)}
    </div>
    {error && <p role="alert" className="notice error">{error}</p>}
    <div className="actions">
      <button className="primary" disabled={!score || busy} onClick={() => void submit()}>送出評分</button>
      <button className="secondary" disabled={busy} onClick={() => { localStorage.setItem("skipped:" + roomId + ":" + uid, "true"); setSkipped(true); }}>略過</button>
    </div>
  </section>;
}
