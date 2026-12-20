type SplashBridge = {
  hold: () => Promise<unknown>;
  hide: () => Promise<unknown>;
};

/**
 * Begin the native hold before React mounts. The handoff reveals the navigator
 * after its first paint opportunity. A bounded watchdog retries even if more
 * than one native hide call rejects or stalls.
 * Neither the hold nor the watchdog changes authentication or layout readiness.
 */
export function startSplashHandoff(enabled: boolean, bridge: SplashBridge, deadlineMs: number) {
  if (!enabled) return () => {};
  let hidden = false;
  let laidOut = false;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let watchdogAttempts = 0;
  const retryMs = 500;
  try { void bridge.hold().catch(() => {}); } catch { /* Holding is best-effort. */ }
  function hide() {
    if (hidden) return;
    try {
      void bridge.hide().then(() => {
        hidden = true;
        if (watchdog !== undefined) clearTimeout(watchdog);
      }, () => {
        // A bounded watchdog or the first-paint handoff can retry.
      });
    } catch { /* Keep the bounded retry sources available. */ }
  }
  function watchdogTick() {
    if (hidden) return;
    watchdogAttempts++;
    hide();
    if (!hidden && watchdogAttempts < 3) watchdog = setTimeout(watchdogTick, retryMs);
  }
  watchdog = setTimeout(watchdogTick, deadlineMs);
  return () => {
    if (laidOut) return;
    laidOut = true;
    hide();
  };
}
