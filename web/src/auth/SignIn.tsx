import { useState, type FormEvent } from "react";
import { GoogleAuthProvider, signInAnonymously, signInWithPopup, type User } from "firebase/auth";
import { auth, fixture } from "../lib/firebase";
import { errorMessage, invoke } from "../lib/api";

export function SignIn({ user }: { user: User | null }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!fixture && !user) {
        await signInWithPopup(auth, new GoogleAuthProvider());
      } else {
        if (!user) await signInAnonymously(auth);
        await invoke("ensureProfile", { displayName: name.trim() || user?.displayName || "央大食客" });
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return <section className="welcome panel">
    <p className="eyebrow">NSEEKINGFOODU</p>
    <h1>今天在央大<br />吃哪一家？</h1>
    <p className="muted">找附近營業中的店，和朋友一起選出今天的答案。</p>
    <form className="stack" onSubmit={submit}>
      {(fixture || user) && <label>暱稱<input autoComplete="nickname" maxLength={30} required value={name} onChange={event => setName(event.target.value)} placeholder={user?.displayName || "你希望朋友怎麼稱呼你？"} /></label>}
      {error && <p role="alert" className="notice error">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? "處理中…" : fixture ? "進入美食地圖" : user ? "儲存暱稱" : "使用 Google 登入"}</button>
    </form>
  </section>;
}
