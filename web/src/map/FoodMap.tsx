import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Candidate, PlaceDetails } from "../../../functions/src/contracts";
import { GoogleMapSurface } from "../integrations/google/GoogleMapSurface";
import { invoke } from "../lib/api";
import { fixture } from "../lib/firebase";
import { FixtureMapSurface } from "./FixtureMapSurface";

export function FoodMap({ restaurants, candidateIds, picks, toggle, focusedId, focus, disabled }: {
  restaurants: Candidate[]; candidateIds?: string[]; picks?: string[];
  toggle?: (id: string) => void; focusedId: string | null; focus: (id: string) => void; disabled?: boolean;
}) {
  const [details, setDetails] = useState<Record<string, PlaceDetails | null>>({});
  const [googleMapReady, setGoogleMapReady] = useState(false);
  const requests = useRef({ started: new Set<string>(), inFlight: 0 });
  const mounted = useRef(false);
  const optionsKey = candidateIds?.join(",");
  const visible = useMemo(() => {
    if (optionsKey === undefined) return restaurants;
    const eligible = new Set(optionsKey.split(","));
    return restaurants.filter(restaurant => eligible.has(restaurant.id));
  }, [restaurants, optionsKey]);
  const selected = visible.find(restaurant => restaurant.id === focusedId) ?? visible[0];
  const selectedId = selected?.id ?? null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const ids = [selectedId];
    if (fixture || googleMapReady) {
      for (const restaurant of visible) {
        if (restaurant.id !== selectedId) ids.push(restaurant.id);
      }
    }
    // Keep the request limit across selection and eligibility changes.
    const queue = requests.current;
    for (const restaurantId of ids) {
      if (queue.inFlight >= 2) break;
      if (queue.started.has(restaurantId)) continue;
      queue.started.add(restaurantId);
      queue.inFlight++;
      void invoke<PlaceDetails>("getRestaurantDetails", { restaurantId }).catch(() => null).then(result => {
        queue.inFlight--;
        if (mounted.current) setDetails(prior => ({ ...prior, [restaurantId]: result }));
      });
    }
  }, [details, googleMapReady, selectedId, visible]);

  const description = selected ? details[selected.id] : undefined;
  const openLabel = candidateIds ? "營業中"
    : description?.status === "open" ? "營業中" : description?.status === "closed" ? "休息中" : "營業狀態待確認";
  const markers = useMemo(() => visible.flatMap(restaurant => {
    const position = details[restaurant.id]?.position;
    return position ? [{ id: restaurant.id, label: restaurant.name, position }] : [];
  }), [details, visible]);

  return <section className="panel food-map" aria-label="店家地圖">
    <div className="section-title"><h2>店家地圖</h2>{candidateIds && <span className="status-tag">{visible.length} 家營業中</span>}</div>
    {fixture
      ? <FixtureMapSurface markers={markers} selectedId={selectedId} onSelect={focus} />
      : <GoogleMapSurface markers={markers} selectedId={selectedId} onSelect={focus} onReadyChange={setGoogleMapReady} />}
    {selected && <div className="store-detail">
      <div><strong>{selected.name}</strong><small>
        {openLabel}{description?.hoursText ? " · " + description.hoursText : ""}
        {!fixture && description?.hoursText && description.hoursSource === "provider" && <>
          <span className="google-maps-attribution" translate="no">Google Maps</span>
          {description.attributions?.map(({ provider, providerUri }) =>
            <Fragment key={JSON.stringify([provider, providerUri])}>
              {" · "}{providerUri && /^https?:\/\//i.test(providerUri)
                ? <a href={providerUri}>{provider}</a>
                : <span>{provider}</span>}
            </Fragment>)}
        </>}
      </small></div>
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
