import { guardNativeFileAccess, nativeRawCapabilityAllowed } from "./reviewRawEffects.ts";
import { File, Paths } from "expo-file-system";
import type { Photo, Video } from "./mediaSelection";

export const nativeCameraEnabled = nativeRawCapabilityAllowed("device-files") && process.env.EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED === "true";
export const CAMERA_MAX_BYTES = 50 * 1024 * 1024;
export const CAMERA_MAX_SECONDS = 60;
export type NativeCapture = { kind:"photo"; photo:Photo } | { kind:"video"; video:Video };

export const CAMERA_READY_DEADLINE_MS = 12_000;

/** SDK 54 iOS updates capture mode on its existing AVCaptureSession. Android
 * keeps its existing rebinding and readiness handshake; a genuine iOS retry
 * or a lens change also gets a fresh generation. */
export function keepCameraPreviewForMode(platform: string, ready: boolean) {
  return platform === "ios" && ready;
}

/** Native callbacks can outlive a facing/mode remount. Keep the shutter
 * closed immediately, independent of React rendering a disabled button. */
export function createCameraPreviewGate() {
  let revision=0;
  let state:"opening"|"ready"|"failed"="opening";
  return {
    reset(){state="opening";return ++revision;},
    ready(expected:number){
      if(expected!==revision||state!=="opening")return false;
      state="ready";return true;
    },
    fail(expected:number){
      if(expected!==revision||state==="failed")return false;
      state="failed";return true;
    },
    expire(expected:number){
      if(expected!==revision||state!=="opening")return false;
      state="failed";return true;
    },
    canCapture(expected:number){return expected===revision&&state==="ready";},
  };
}

/** Only accept/delete temporary files inside the app's own cache. */
export function isCameraCacheFile(uri: string, cache = Paths.cache.uri): boolean {
  try {
    const candidate = new URL(uri), root = new URL(cache);
    const path = decodeURIComponent(candidate.pathname);
    const base = decodeURIComponent(root.pathname).replace(/\/+$/,"") + "/";
    return candidate.protocol === "file:" && root.protocol === "file:" && !candidate.host && !candidate.search && !candidate.hash &&
      !path.includes("\\") && !path.split("/").includes("..") && path.startsWith(base) && path.length > base.length;
  } catch { return false; }
}
export function discardCameraFile(uri: string) {
  if (!isCameraCacheFile(uri)) return;
  try { const file = guardNativeFileAccess(()=>new File(uri)); if (file.exists) file.delete(); } catch { /* Best-effort cleanup of an app-owned temporary capture. */ }
}
export function prepareCameraVideo(uri: string): Video {
  if (!isCameraCacheFile(uri)) throw Error("Camera recording could not be verified.");
  const type = /\.mov$/i.test(uri) ? "video/quicktime" : /\.mp4$/i.test(uri) ? "video/mp4" : null;
  const size = guardNativeFileAccess(()=>new File(uri)).size;
  if (!type || !Number.isSafeInteger(size) || size < 1 || size > CAMERA_MAX_BYTES) throw Error("Record an MP4 or MOV video up to 50 MB.");
  return {uri,type,size,name:type==="video/mp4"?"video.mp4":"video.mov"};
}
