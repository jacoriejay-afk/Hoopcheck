/** Read independent channel payloads together, after the caller has verified
 * membership, access and blocks under the same signed session. The caller still
 * rechecks authorization before exposing either result. */
export async function readGroupChannelBatch<M, U>(posts: () => PromiseLike<M>, unread?: () => PromiseLike<U>): Promise<[M, U | null]> {
  // Unread is optional; failures must neither suppress posts nor fabricate counts.
  const unreadResult = unread ? Promise.resolve().then(unread).catch(() => null) : Promise.resolve(null);
  return Promise.all([Promise.resolve().then(posts), unreadResult]);
}

