export function startFixtureWorker() {
  let active = false;
  const interval = setInterval(async () => {
    if (active) return;
    active = true;
    try {
      await fetch("http://127.0.0.1:5001/demo-nseekingfoodu/asia-east1/fixtureTick", {
        method: "POST",
        headers: { "content-type": "application/json", connection: "close" },
        body: '{"data":{}}',
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      // The emulator may still be starting or have just stopped.
    } finally {
      active = false;
    }
  }, 1_000);
  interval.unref();
  return () => clearInterval(interval);
}
