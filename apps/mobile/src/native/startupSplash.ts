type SplashBridge = {
  hold: () => Promise<unknown>;
  hide: () => Promise<unknown>;
};

/**
 * Begin the native hold before React mounts. The first layout reveals the
 * navigator immediately. Keep the existing watchdog armed until the native
 * bridge acknowledges a hide, so a rejection or stalled bridge call can retry.
 * Neither the hold nor the watchdog changes authentication or layout readiness.
 */
export function startSplashHandoff(enabled: boolean, bridge: SplashBridge, deadlineMs: number) {
  if (!enabled) return () => {};
  let hidden = false;
  let laidOut = false;
  try { void bridge.hold().catch(() => {}); } catch { /* Holding is best-effort. */ }
  function hide() {
    if (hidden) return;
    try {
      void bridge.hide().then(() => {
        hidden = true;
        clearTimeout(watchdog);
      }, () => {
        // Retry via the other source: first root layout, or the watchdog.
      });
    } catch { /* Keep the other bounded retry source available. */ }
  }
  const watchdog = setTimeout(hide, deadlineMs);
  return () => {
    if (laidOut) return;
    laidOut = true;
    hide();
  };
}
