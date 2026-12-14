// SOCIAL-1 security: clear app-level sensitive caches on sign-out and
// account switching. Supabase Auth removes its own session storage during
// signOut; this clears HoopCheck's Cache Storage entries and namespaced
// web storage so a shared device never keeps the previous account's data.
export async function clearSensitiveCaches(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
  } catch { /* Cache Storage unavailable; nothing else to clear there. */ }
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const doomed: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key && (key.startsWith("hoopcheck") || key.startsWith("hc-") || key.startsWith("hoopfeed"))) doomed.push(key);
      }
      doomed.forEach(key => store.removeItem(key));
    } catch { /* Storage blocked (private mode); continue. */ }
  }
}
