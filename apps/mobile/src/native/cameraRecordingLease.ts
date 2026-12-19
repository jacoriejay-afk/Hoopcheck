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

/**
 * A remounted camera must not start a second native request just because
 * the first UI timed out or closed. Only the native promise's settlement
 * releases this process-local exclusion, not a watchdog or React cleanup.
 */
export function createNativeCameraCaptureGate() {
  let active: symbol | null = null;
  return {
    acquire() {
      if (active) return null;
      const owner=Symbol("native camera capture");
      active=owner;
      let interrupted=false;
      return {
        interrupt(){interrupted=true;},
        canAdopt(){return active===owner&&!interrupted;},
        finish(){if(active===owner)active=null;},
      };
    },
  };
}
export type NativeCameraOperation=NonNullable<ReturnType<ReturnType<typeof createNativeCameraCaptureGate>["acquire"]>>;
export const nativeCameraCaptureGate=createNativeCameraCaptureGate();
