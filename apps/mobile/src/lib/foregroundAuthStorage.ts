type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

// Supabase's process lock serializes getSession calls, and each call otherwise
// crosses the native storage bridge, even for the same unchanged session.
// Coalesce only the session key for a short foreground burst. This is not an
// authorization cache: Auth still checks expiry, refreshes, and verifies
// server-side as before. PKCE and other keys always read through to storage.
// Wrap this adapter in serializeAuthStorage so pending writes are respected.
export function createForegroundAuthStorage(
  storage: Storage,
  sessionKey: string,
  isForeground: () => boolean,
  clock = Date.now,
  burstMs = 1000,
) {
  let epoch = 0;
  let cached: { value: string; at: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function invalidate() {
    epoch++;
    cached = null;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  return {
    invalidate,
    async getItem(key: string) {
      if (key !== sessionKey) return storage.getItem(key);
      if (!isForeground()) {
        invalidate();
        return storage.getItem(key);
      }
      const now = clock();
      if (cached && now >= cached.at && now - cached.at < burstMs) return cached.value;
      invalidate();
      const generation = epoch;
      const value = await storage.getItem(key);
      // Never memoize a missing session, failed read, or a read that straddled
      // a write, sign-out or app-state change.
      if (generation === epoch && isForeground() && value !== null && clock() - now < burstMs && clock() >= now) {
        cached = { value, at: now };
        timer = setTimeout(invalidate, Math.max(0, burstMs - (clock() - now)));
      }
      return value;
    },
    async setItem(key: string, value: string) {
      if (key === sessionKey) invalidate();
      await storage.setItem(key, value);
    },
    async removeItem(key: string) {
      if (key === sessionKey) invalidate();
      await storage.removeItem(key);
    },
  };
}
