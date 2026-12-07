import { useEffect, useState } from "react";
import { invoke } from "../lib/api";

export function useCountdown(roomId: string, deadlineAtMs: number | undefined) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    if (deadlineAtMs === undefined) return;
    let active = true;
    let polling: number | undefined;
    let retry: number | undefined;
    let pending = false;
    let delay = 500;
    const end = deadlineAtMs;
    async function synchronize() {
      if (!active || pending) return;
      window.clearTimeout(retry);
      pending = true;
      try {
        const { serverNowMs } = await invoke<{ serverNowMs: number }>("getRoundClock", { roomId });
        if (!active) return;
        delay = 500;
        window.clearInterval(polling);
        const reference = performance.now();
        const update = () => setRemaining(Math.max(0, Math.ceil((end - serverNowMs - performance.now() + reference) / 1000)));
        update();
        polling = window.setInterval(update, 250);
      } catch {
        if (active) retry = window.setTimeout(() => void synchronize(), delay);
        delay = Math.min(delay * 2, 8_000);
      } finally {
        pending = false;
      }
    }
    void synchronize();
    window.addEventListener("online", synchronize);
    return () => {
      active = false;
      window.clearInterval(polling);
      window.clearTimeout(retry);
      window.removeEventListener("online", synchronize);
    };
  }, [roomId, deadlineAtMs]);
  return remaining;
}

export function formatCountdown(seconds: number | null) {
  if (seconds === null) return "—:—";
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}
