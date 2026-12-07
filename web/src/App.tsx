import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import type { Candidate, Profile } from "../../functions/src/contracts";
import { SignIn } from "./auth/SignIn";
import { FriendsPage } from "./social/FriendsPage";
import { FoodMap } from "./map/FoodMap";
import { RoomPage } from "./room/RoomPage";
import { auth, db, fixture } from "./lib/firebase";
import { errorMessage, invoke } from "./lib/api";

const route = () => window.location.hash.match(/^#room\/([\w-]+)$/)?.[1] ?? null;

export function App() {
  const [user, setUser] = useState<User | null>();
  const [profile, setProfile] = useState<Profile | null>();
  const [restaurants, setRestaurants] = useState<Candidate[]>([]);
  const [focused, setFocused] = useState<string | null>(null);
  const [roomId, setRoomId] = useState(route);
  const [error, setError] = useState("");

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
    const update = () => setRoomId(route());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  return <>
    <header className="site-header"><div className="header-inner">
      <a href="#" className="brand" aria-label="返回首頁"><span className="brand-mark" aria-hidden="true">央</span>央大美食地圖</a>
      <div className="header-end">
        {fixture && <span className="dev-indicator">本機測試</span>}
        {profile && <button className="link-button" onClick={() => { window.location.hash = ""; void signOut(auth); }}>登出</button>}
      </div>
    </div></header>
    <main className="shell">
      {error && <p role="alert" className="notice error">{error}</p>}
      {user === undefined || (user && profile === undefined) ? <p role="status">準備美食地圖…</p>
        : !user || profile?.uid !== user.uid ? <SignIn user={user ?? null} onProfile={setProfile} />
        : roomId ? <RoomPage key={roomId} roomId={roomId} profile={profile} restaurants={restaurants} />
        : <div className="home-layout">
          <div className="stack"><h1>{profile.displayName}，今天吃什麼？</h1>
            <FoodMap restaurants={restaurants} focusedId={focused} focus={setFocused} /></div>
          <FriendsPage key={profile.uid} profile={profile} openRoom={id => { window.location.hash = "room/" + id; }} />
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
