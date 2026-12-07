import { useEffect, useState } from "react";
import type { Candidate, RankingEntry } from "../../../functions/src/contracts";
import { invoke } from "../lib/api";

export function TrendingList({ roomId, ids, restaurants, focus }: {
  roomId: string; ids: string[]; restaurants: Candidate[]; focus: (id: string) => void;
}) {
  const [entries, setEntries] = useState<RankingEntry[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const key = ids.join(",");
  useEffect(() => {
    let active = true;
    void invoke<{ entries: RankingEntry[] }>("getTrending", { roomId }).then(result => {
      if (active) { setEntries(result.entries); setState("ready"); }
    }, () => { if (active) setState("error"); });
    return () => { active = false; };
  }, [roomId, key]);
  const shown = entries.filter(entry => ids.includes(entry.restaurantId));
  return <section className="panel trending">
    <div className="section-title"><h2>近期熱搜榜</h2><span className="status-tag">近 7 天</span></div>
    {state === "error" && <p className="muted">暫時無法載入熱搜榜。</p>}
    {state === "loading" && <p className="muted">載入熱搜榜…</p>}
    {state === "ready" && !shown.length && <p className="muted">營業中的店家還沒有近期松果。</p>}
    {shown.length > 0 && <ol className="divider-list rank-list">{shown.map(entry => <li key={entry.restaurantId}>
      <button className="rank-row" onClick={() => focus(entry.restaurantId)}>
        <span>{restaurants.find(store => store.id === entry.restaurantId)?.name ?? entry.restaurantId}</span>
        <strong>{entry.pinecones} 顆松果</strong>
      </button>
    </li>)}</ol>}
  </section>;
}
