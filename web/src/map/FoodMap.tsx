import { useEffect, useMemo, useState } from "react";
import type { Candidate, PlaceDetails } from "../../../functions/src/contracts";
import { invoke } from "../lib/api";
import { FixtureMapSurface } from "./FixtureMapSurface";

export function FoodMap({ restaurants, candidateIds, picks, toggle, focusedId, focus, disabled }: {
  restaurants: Candidate[]; candidateIds?: string[]; picks?: string[];
  toggle?: (id: string) => void; focusedId: string | null; focus: (id: string) => void; disabled?: boolean;
}) {
  const [details, setDetails] = useState<Record<string, PlaceDetails | null>>({});
  const optionsKey = candidateIds?.join(",");
  const visible = useMemo(() => {
    if (optionsKey === undefined) return restaurants;
    const eligible = new Set(optionsKey.split(","));
    return restaurants.filter(restaurant => eligible.has(restaurant.id));
  }, [restaurants, optionsKey]);

  useEffect(() => {
    let active = true;
    async function load() {
      for (let offset = 0; active && offset < visible.length; offset += 2) {
        const entries = await Promise.all(visible.slice(offset, offset + 2).map(async restaurant => {
          try { return [restaurant.id, await invoke<PlaceDetails>("getRestaurantDetails", { restaurantId: restaurant.id })] as const; }
          catch { return [restaurant.id, null] as const; }
        }));
        if (active) setDetails(prior => ({ ...prior, ...Object.fromEntries(entries) }));
      }
    }
    void load();
    return () => { active = false; };
  }, [visible]);

  const selected = visible.find(restaurant => restaurant.id === focusedId) ?? visible[0];
  const description = selected ? details[selected.id] : undefined;
  const openLabel = candidateIds ? "營業中"
    : description?.status === "open" ? "營業中" : description?.status === "closed" ? "休息中" : "營業狀態待確認";
  const markers = visible.flatMap(restaurant => {
    const position = details[restaurant.id]?.position;
    return position ? [{ id: restaurant.id, label: restaurant.name, position }] : [];
  });

  return <section className="panel food-map" aria-label="店家地圖">
    <div className="section-title"><h2>店家地圖</h2>{candidateIds && <span className="status-tag">{visible.length} 家營業中</span>}</div>
    <FixtureMapSurface markers={markers} selectedId={selected?.id ?? null} onSelect={focus} />
    {selected && <div className="store-detail">
      <div><strong>{selected.name}</strong><small>{openLabel}{description?.hoursText ? " · " + description.hoursText : ""}</small></div>
      {toggle && <button className="secondary" disabled={disabled || (!picks?.includes(selected.id) && (picks?.length ?? 0) >= 3)}
        onClick={() => toggle(selected.id)}>{picks?.includes(selected.id) ? "取消選擇" : "選這家"}</button>}
    </div>}
    <div className="store-options" aria-label="店家列表">
      {visible.map(restaurant => <button type="button" key={restaurant.id} className="chip" aria-pressed={restaurant.id === selected?.id}
        onClick={() => focus(restaurant.id)}>{restaurant.name}{picks?.includes(restaurant.id) ? " ✓" : ""}</button>)}
    </div>
    {!visible.length && <p className="muted">目前沒有可顯示的店家。</p>}
  </section>;
}
