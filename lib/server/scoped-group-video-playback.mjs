const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function scopedVideoPlaybackEnabled(env) {
  return env.HOOPCHECK_SCOPED_VIDEO_PLAYBACK_ACCEPTED === "true" &&
    env.HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED === "true" &&
    env.HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED === "true";
}

export async function readScopedGroupVideo({ scope, viewerId, signal, proof, download }) {
  const validate = value => {
    if (signal.aborted || !value || value.userId !== viewerId ||
        Object.keys(scope).some(key => value[key] !== scope[key]) ||
        !uuid.test(value.mediaId ?? "") || !uuid.test(value.authorId ?? "") ||
        !Number.isSafeInteger(value.byteCount) || value.byteCount < 12 || value.byteCount > 52428800 ||
        !/^[a-f0-9]{64}$/.test(value.sha256 ?? "")) throw Error("Video unavailable");
    return value;
  };
  const before = validate(await proof());
  const bytes = await download(before);
  const after = validate(await proof());
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== before.byteCount ||
      Object.keys(before).some(key => before[key] !== after[key])) throw Error("Video unavailable");
  return bytes;
}
