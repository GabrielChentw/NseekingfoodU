import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import type { Candidate, Profile } from "../../functions/src/contracts";
import { SignIn } from "./auth/SignIn";
import { FriendsPage } from "./social/FriendsPage";
import { NotificationBell } from "./social/NotificationBell";
import { FoodMap } from "./map/FoodMap";
import { RoomPage } from "./room/RoomPage";
import { auth, db, fixture } from "./lib/firebase";
import { errorMessage, invoke } from "./lib/api";

const homeSections = new Set(["home-party", "home-map", "home-invites"]);
const readFragment = () => window.location.hash.slice(1);

export function App() {
  const [user, setUser] = useState<User | null>();
  const [profile, setProfile] = useState<Profile | null>();
  const [restaurants, setRestaurants] = useState<Candidate[]>([]);
  const [focused, setFocused] = useState<string | null>(null);
  const [fragment, setFragment] = useState(readFragment);
  const [error, setError] = useState("");
  const roomId = fragment.match(/^room\/([\w-]+)$/)?.[1];
  const homeReady = !!user && profile?.uid === user.uid && !roomId;

  useEffect(() => onAuthStateChanged(auth, setUser, cause => { setUser(null); setError(errorMessage(cause)); }), []);
  useEffect(() => {
    if (!user) { setProfile(null); return; }
    setProfile(prior => prior?.uid === user.uid ? prior : undefined);
    return onSnapshot(doc(db, "users", user.uid), snapshot => {
      if (snapshot.exists()) setProfile(snapshot.data() as Profile);
      else setProfile(prior => prior?.uid === user.uid ? prior : null);
    }, cause => {
      setProfile(prior => prior?.uid === user.uid ? prior : null);
      setError(errorMessage(cause));
    });
  }, [user]);
  useEffect(() => {
    if (!profile) return;
    let active = true;
    void invoke<{ restaurants: Candidate[] }>("listRestaurants").then(result => {
      if (active) setRestaurants(result.restaurants);
    }, cause => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [profile]);
  useEffect(() => {
    const update = () => setFragment(readFragment());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    if (roomId) {
      window.scrollTo(0, 0);
      return;
    }
    if (!homeReady || !homeSections.has(fragment)) return;
    const section = document.getElementById(fragment);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start" });
  }, [fragment, roomId, homeReady]);

  return <>
    <header className="site-header"><div className="header-inner">
      <a href="#" className="brand" aria-label="返回首頁">
        <span className="brand-mark" aria-hidden="true" style={{ background: "#ffffff", overflow: "hidden" }}>
          <img
            src="/brand-mascot.png"
            alt=""
            style={{ width: "92%", height: "92%", objectFit: "contain", display: "block" }}
          />
        </span>
        央大美食地圖
      </a>
      <div className="header-end">
        {fixture && <span className="dev-indicator">本機測試</span>}
        {user && profile?.uid === user.uid && (
          <NotificationBell
            uid={profile.uid}
            activeRoomId={roomId}
            openRoom={id => { window.location.hash = "room/" + id; }}
          />
        )}
        {profile && <button className="link-button" onClick={() => { window.location.hash = ""; void signOut(auth); }}>登出</button>}
      </div>
    </div></header>
    <main className="shell">
      {error && <p role="alert" className="notice error">{error}</p>}
      {user === undefined || (user && profile === undefined) ? <p role="status">準備美食地圖…</p>
        : !user || profile?.uid !== user.uid ? <SignIn user={user ?? null} onProfile={setProfile} />
        : roomId ? <RoomPage key={roomId} roomId={roomId} profile={profile} restaurants={restaurants} />
        : <div className="home">
          <section className="panel home-hero">
            <div className="hero-copy">
              <h1><span>今天</span>{" "}<span>吃什麼？</span></h1>
              <p>揪好友投票，輪盤幫你決定。</p>
              <a className="primary hero-action" href="#home-party">揪朋友吃飯 <span aria-hidden="true">→</span></a>
            </div>
            <div className="wheel hero-wheel" aria-hidden="true"><div className="wheel-face" /></div>
          </section>
          <nav className="home-shortcuts" aria-label="首頁捷徑">
            <a className="panel shortcut shortcut-map" href="#home-map">
              <span><strong>店家地圖</strong><small>查看店家與營業時間</small></span>
              <span className="shortcut-arrow" aria-hidden="true">↗</span>
            </a>
            <a className="panel shortcut shortcut-invites" href="#home-invites">
              <span><strong>好友邀請</strong><small>加好友或加入房間</small></span>
              <span className="shortcut-arrow" aria-hidden="true">↗</span>
            </a>
          </nav>
          <div className="home-layout">
            <FriendsPage key={profile.uid} profile={profile} openRoom={id => { window.location.hash = "room/" + id; }} />
            {fragment === "home-map" && <section id="home-map" aria-label="瀏覽店家" tabIndex={-1}>
              <FoodMap restaurants={restaurants} focusedId={focused} focus={setFocused} />
            </section>}
          </div>
        </div>}
    </main>
    <footer className="site-footer">
      <details><summary>試用資料與使用說明</summary>
        <p>房間會記錄成員、選票與抽籤結果，松果評分會在近七天的榜單加總。每位好友只可查看自己的邀請和加入的房間。</p>
        {fixture && <p>本機測試使用示意店家位置與營業時段，供驗證揪團流程。</p>}
      </details>
    </footer>
  </>;
}
