/** Hold a successful public, anonymous result only on the exact active
 * route/network scope while revalidating. This is not a private/auth cache.
 * Failure, offline, blur and scope changes never expose the old snapshot. */
export function publicRouteSnapshotVisible(
  scope:string, loadedScope:string|null, focused:boolean, offline:boolean, failed:boolean
):boolean {
  return scope===loadedScope && focused && !offline && !failed;
}
