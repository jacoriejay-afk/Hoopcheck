/** A mounted private ticket view may bind exactly one account. Token rotation for
 * that same account does not invalidate it. Sign-out, a different account or
 * unmount permanently invalidates outstanding reads and mutation receipts. */
export function createSupportSessionScope() {
  let owner: string | undefined;
  let active = true;
  return {
    get active() { return active; },
    bind(userId: string) {
      if (!active || !userId || (owner !== undefined && owner !== userId)) return false;
      owner = userId;
      return true;
    },
    matches(userId: string | undefined) {
      return active && owner !== undefined && userId === owner;
    },
    observe(userId: string | undefined) {
      if (active && owner !== undefined && userId !== owner) active = false;
      return active;
    },
    invalidate() { active = false; },
  };
}
