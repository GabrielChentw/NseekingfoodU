import { useEffect, useState } from "react";
import type { Candidate, RoundResult } from "../../../functions/src/contracts";
import { PineconeRating } from "../ratings/PineconeRating";

const colors = ["#93c9a3", "#efb387", "#a6c3df", "#d6bf83", "#d7acd0", "#9ed4ce"];
const DURATION = 1400;

export function Wheel({ result, restaurants, uid, roomId, animate }: {
  result: RoundResult; restaurants: Candidate[]; uid: string; roomId: string; animate: boolean;
}) {
  const [spinning, setSpinning] = useState(() => animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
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
    <h1 aria-live="polite">{spinning ? "看看今天吃哪家" : name(result.restaurantId)}</h1>
    <div className="wheel" role="img" aria-label="依店家票數分格的輪盤">
      <div className={"wheel-face" + (spinning ? " spinning" : "")}
        style={{ background: "conic-gradient(" + gradient + ")", transform: "rotate(" + stop + "deg)", "--wheel-stop": stop + "deg" } as React.CSSProperties} />
    </div>
    <ul className="wheel-legend">{unique.map(id => <li key={id}><span style={{ backgroundColor: color(id) }} />{name(id)} ×{result.tickets.filter(ticket => ticket === id).length}</li>)}</ul>
    {!spinning && <PineconeRating uid={uid} roomId={roomId} />}
  </section>;
}
