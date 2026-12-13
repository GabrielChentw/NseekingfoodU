import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Candidate, RoundResult } from "../../../functions/src/contracts";
import { PineconeRating } from "../ratings/PineconeRating";

const colors = [
  "#f7cc45", "#ff876f", "#b7e5a6", "#b9b6ff", "#fac1e2", "#a7d8f2",
  "#f9ad59", "#a3dad3", "#f8e59b", "#d2a8ee", "#e8d0a4", "#f7adbd",
];
const DURATION = 1400;

export function Wheel({ result, restaurants, uid, roomId, animate }: {
  result: RoundResult; restaurants: Candidate[]; uid: string; roomId: string; animate: boolean;
}) {
  const [spinning, setSpinning] = useState(() => animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    if (!spinning) return;
    const timer = window.setTimeout(() => setSpinning(false), DURATION);
    return () => window.clearTimeout(timer);
  }, [spinning]);
  const unique = [...new Set(result.tickets)];
  const name = (id: string) => restaurants.find(restaurant => restaurant.id === id)?.name ?? id;
  const color = (id: string) => colors[unique.indexOf(id) % colors.length]!;
  const span = 360 / result.tickets.length;
  const gradient = result.tickets.map((id, index) => {
    const start = index * span;
    return "#fff " + start + "deg " + (start + Math.min(1.4, span / 4)) + "deg, " + color(id) + " " +
      (start + Math.min(1.4, span / 4)) + "deg " + (start + span) + "deg";
  }).join(", ");
  const stop = 1440 - (result.winningIndex + .5) * span;
  return <section className="panel wheel-section">
    <p className="eyebrow">{spinning ? "輪盤抽籤" : "本輪抽籤結果"}</p>
    <h1 ref={heading} tabIndex={-1} aria-live="polite">{spinning ? "看看今天吃哪家" : name(result.restaurantId)}</h1>
    <div className="wheel" role="img" aria-label="依店家票數分格的輪盤">
      <div className={"wheel-face" + (spinning ? " spinning" : "")}
        style={{ background: "conic-gradient(" + gradient + ")", transform: "rotate(" + stop + "deg)", "--wheel-stop": stop + "deg" } as React.CSSProperties} />
    </div>
    <ul className="wheel-legend">{unique.map(id => <li key={id}>
      <span className="wheel-swatch" style={{ backgroundColor: color(id) }} aria-hidden="true" />
      <span>{name(id)} ×{result.tickets.filter(ticket => ticket === id).length}</span>
    </li>)}</ul>
    {!spinning && <PineconeRating uid={uid} roomId={roomId} />}
  </section>;
}
