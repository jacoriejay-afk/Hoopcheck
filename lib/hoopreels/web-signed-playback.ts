import type { ReelVideoSource } from "./video-source";
import type Hls from "hls.js";

export type SignedPlaybackStatus = "ready" | "unsupported" | "error";
type HlsModule = typeof import("hls.js");

/** Only a caller-validated signed catalog source may reach this adapter.
 * Native HLS first; lazy, locally bundled MSE fallback. No unsigned URL,
 * credential forwarding, persistent media cache, automatic refresh or replay.
 * Every invalidation destroys the engine and clears the media element. */
export function startSignedWebPlayback(
  node: HTMLVideoElement,
  source: ReelVideoSource,
  doc: Document,
  notify: (status: SignedPlaybackStatus) => void,
  loadHls: () => Promise<HlsModule> = () => import("hls.js"),
) {
  let stopped = false;
  let engine: Hls | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const remaining = () => source.expiresAt - Date.now() - 90_000;
  const active = () => !stopped && !doc.hidden && remaining() > 0;
  function stop() {
    if (stopped) return;
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    doc.removeEventListener("visibilitychange", onVisibility);
    node.removeEventListener("error", fail);
    try { engine?.destroy(); } finally {
      engine = undefined;
      node.pause();
      node.removeAttribute("src");
      node.removeAttribute("poster");
      node.load();
    }
  }
  function fail() {
    if (stopped) return;
    stop();
    notify("error");
  }
  function onVisibility() { if (doc.hidden) stop(); }
  function expire() { if (remaining() > 0) schedule(); else fail(); }
  function schedule() { timer = setTimeout(expire, Math.min(Math.max(0, remaining()), 2_147_483_647)); }
  doc.addEventListener("visibilitychange", onVisibility);
  node.addEventListener("error", fail);
  schedule();
  void Promise.resolve().then(async () => {
    if (!active()) { fail(); return; }
    node.poster = source.posterUrl;
    if (source.provider === "storage") {
      if (!node.canPlayType("video/mp4")) { stop(); notify("unsupported"); return; }
      node.src = source.videoUrl;
      notify("ready");
      return;
    }
    if (node.canPlayType("application/vnd.apple.mpegurl") || node.canPlayType("application/x-mpegURL")) {
      node.src = source.hlsUrl;
      notify("ready");
      return;
    }
    const { default: HlsConstructor } = await loadHls();
    if (!active()) { fail(); return; }
    if (!HlsConstructor.isSupported()) { stop(); notify("unsupported"); return; }
    engine = new HlsConstructor({
      debug: false,
      enableWorker: false,
      backBufferLength: 0,
      maxBufferLength: 12,
      xhrSetup: xhr => { xhr.withCredentials = false; },
    });
    engine.on(HlsConstructor.Events.ERROR, (_event, data) => { if (data.fatal) fail(); });
    engine.attachMedia(node);
    if (!active()) { fail(); return; }
    engine.loadSource(source.hlsUrl);
    if (active()) notify("ready");
  }).catch(fail);
  return stop;
}
