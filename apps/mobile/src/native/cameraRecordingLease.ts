// Expo Camera 17 exposes no recording-start callback. Give the native start
// call a short runway before a rapid release/stop, retaining the exact view.
export function createCameraRecordingLease(
  stopNative: () => void,
  onStalled: () => void,
  minimumStartMs = 350,
  settleDeadlineMs = 5_000,
) {
  const started = Date.now();
  let requested = false, stopped = false, finished = false;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (finished || stopped) return;
    stopped = true;
    clearTimeout(stopTimer);
    deadline = setTimeout(() => { if (!finished) onStalled(); }, settleDeadlineMs);
    try { stopNative(); } catch { /* Native may already be finishing. */ }
  };
  return {
    requestStop(immediate = false) {
      if (finished || stopped) return;
      if (immediate) { requested = true; stop(); return; }
      if (requested) return;
      requested = true;
      const delay = Math.max(0, minimumStartMs - (Date.now() - started));
      if (delay) stopTimer = setTimeout(stop, delay);
      else stop();
    },
    finish() {
      finished = true;
      clearTimeout(stopTimer);
      clearTimeout(deadline);
    },
  };
}
