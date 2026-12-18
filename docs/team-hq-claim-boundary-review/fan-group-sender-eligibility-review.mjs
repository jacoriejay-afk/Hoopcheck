// Review-only candidate reference. No production imports or runtime route.
// Adapter must bind actor from verified AAL2 session, current publication and active group.
// Eligibility reads, opt-out, capability consumption and authorized invite insertion
// must use one transaction and agreed locking (scope then recipient then invite).
const handle = /^[a-z0-9_]{3,30}$/;
const capability = /^[A-Za-z0-9_-]{43}$/; // 32-byte random, base64url; provider is trusted server only
const ttl = 120_000;
const available = x => x?.active === true && x?.fan === true &&
  x?.normal === true && x?.publicProfile === true && x?.deleting === false;
const allowed = x => x?.signed === true && x?.exactScope === true &&
  x?.owner === true && available(x.author) && x?.heldOrRemoved === false &&
  typeof x.generation === 'string' && x.generation.length > 0;
const recipientAllowed = x => available(x?.member) && x?.sameGroup === true &&
  x?.distinctFromAuthor === true && x?.blockedEitherDirection === false &&
  x?.optedIn === true && typeof x.optInEpoch === 'string' && x.optInEpoch.length > 0;
export function issueRecipient(snapshot, recipient, exactHandle, now, mintOpaque) {
  if (!allowed(snapshot) || !recipientAllowed(recipient) || typeof exactHandle !== 'string' || !handle.test(exactHandle) ||
      recipient.handle !== exactHandle || !Number.isSafeInteger(now + ttl) ||
      typeof snapshot.authorKey !== 'string' || typeof snapshot.scope !== 'string' ||
      typeof recipient.key !== 'string' || snapshot.authorKey === recipient.key) return null;
  const token = mintOpaque();
  if (typeof token !== 'string' || !capability.test(token)) return null;
  return {
    // Private record. A storage adapter persists only the token hash, never plaintext.
    binding: {authorKey:snapshot.authorKey, recipientKey:recipient.key, scope:snapshot.scope, action:'fan-group-collaboration-invite',
      generation:snapshot.generation, optInEpoch:recipient.optInEpoch, expiresAt:now + ttl},
    response:{label:exactHandle, capability:token, expiresAt:now + ttl},
  };
}
export function mayConsumeRecipient(snapshot, recipient, binding, now) {
  return allowed(snapshot) && recipientAllowed(recipient) && !!binding && snapshot.authorKey !== recipient.key &&
    typeof snapshot.authorKey === 'string' && snapshot.authorKey === binding.authorKey &&
    typeof snapshot.scope === 'string' && snapshot.scope === binding.scope &&
    binding.action === 'fan-group-collaboration-invite' && snapshot.generation === binding.generation && typeof recipient.key === 'string' &&
    recipient.key === binding.recipientKey && recipient.optInEpoch === binding.optInEpoch &&
    binding.used === false && Number.isSafeInteger(now) && Number.isSafeInteger(binding.expiresAt) &&
    binding.expiresAt > now;
}
