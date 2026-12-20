const postId=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Retain the fast timeline transition and allow UIKit edge-back when it was pushed. */
export function feedDetailStackMotion(params:unknown,platform:string,reduced:boolean) {
  const value=params as {post?:unknown;focus?:unknown}|undefined;
  const exact=value?.focus==="1"&&typeof value.post==="string"&&postId.test(value.post);
  const ios=platform==="ios"&&exact;
  return {gestureEnabled:platform==="ios",animation:ios&&!reduced?"default" as const:"none" as const};
}
