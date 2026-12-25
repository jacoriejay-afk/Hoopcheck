const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyPattern = /^(game:chat|contact:chat|group:post|group:comment|hoopgroups:draft|hoopgroups:reply|profile:edit|profile:appearance|feed:post):[0-9a-f-]{36}$/i;
export function isDraftKey(userId: string, key: string) {
  if (!keyPattern.test(key)) return false;
  if (/^profile:(edit|appearance):/.test(key) && ![`profile:edit:${userId}`, `profile:appearance:${userId}`].includes(key)) return false;
  if (key.startsWith("feed:post:") && key !== `feed:post:${userId}`) return false;
  return true;
}
function draftTextCap(key: string) { return key.startsWith("profile:edit:") ? 8000 : 2000; }

// Optional SecureStore-shaped persistence (same adapter shape and paging as
// the feed comment drafts): values are written in small pages because
// SecureStore entries must stay small, partitioned per owner, and hydrated
// back into memory on sign-in. Without an adapter the store is memory-only,
// exactly as before. Drafts are never published or sent by the store.
export type DraftStorage = { read(key: string): Promise<string | null>; write(key: string, value: string): Promise<void>; remove(key: string): Promise<void> };
export const DRAFT_PERSIST_INTERVAL_MS = 750;
const STORAGE_PREFIX = "hoopcheck.drafts.v1";
const PAGE = 450; // Worst case <1.4 KB UTF-8 per SecureStore value.
const MAX_PAGES = 32; // An 8,000-char profile draft needs 18 pages.

export function createDraftStore(persistence?: DraftStorage, schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout> = setTimeout) {
  let owner: string | null = null;
  let values = new Map<string, string>();
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };

  const indexKey = (forOwner: string) => `${STORAGE_PREFIX}.${forOwner.toLowerCase()}.index`;
  const draftBase = (forOwner: string, key: string) => `${STORAGE_PREFIX}.${forOwner.toLowerCase()}.${key.replace(/:/g, ".")}`;
  async function writePaged(base: string, text: string) {
    const chunks: string[] = [];
    // Never split a UTF-16 surrogate pair across native calls.
    for (let i = 0; i < text.length;) {
      let end = Math.min(i + PAGE, text.length);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      chunks.push(text.slice(i, end)); i = end;
    }
    if (chunks.length > MAX_PAGES) throw Error("Draft storage limit");
    await persistence!.write(`${base}.count`, String(chunks.length));
    await Promise.all(chunks.map((chunk, i) => persistence!.write(`${base}.${i}`, chunk)));
  }
  async function readPaged(base: string): Promise<string | null> {
    const raw = await persistence!.read(`${base}.count`);
    if (raw === null) return null;
    const count = Number(raw);
    if (!Number.isSafeInteger(count) || count < 0 || count > MAX_PAGES) throw Error("Invalid draft page count");
    const pages = await Promise.all(Array.from({ length: count }, (_, i) => persistence!.read(`${base}.${i}`)));
    if (pages.some(page => page === null)) throw Error("Incomplete draft pages");
    return pages.join("");
  }
  async function removePaged(base: string) {
    const raw = await persistence!.read(`${base}.count`).catch(() => null);
    const parsed = raw === null ? 0 : Number(raw);
    const count = Number.isSafeInteger(parsed) && parsed > 0 && parsed <= MAX_PAGES ? parsed : 0;
    await Promise.allSettled(Array.from({ length: count }, (_, i) => persistence!.remove(`${base}.${i}`)));
    await persistence!.remove(`${base}.count`);
  }

  let dirty = new Set<string>();
  let job: ReturnType<typeof setTimeout> | null = null;
  let flushChain: Promise<void> = Promise.resolve();
  async function flush(forOwner: string, snapshot: Map<string, string>, keys: Set<string>) {
    try {
      for (const key of keys) {
        const base = draftBase(forOwner, key);
        const text = snapshot.get(key);
        if (text) await writePaged(base, text); else await removePaged(base);
      }
      await writePaged(indexKey(forOwner), JSON.stringify([...snapshot.keys()]));
    } catch {
      // A failed write-through keeps the keys dirty for the next attempt when
      // that owner is still current; memory remains the live source of truth.
      if (forOwner === owner) { for (const key of keys) dirty.add(key); queuePersist(); }
    }
  }
  function takeDirty(): { forOwner: string; snapshot: Map<string, string>; keys: Set<string> } | null {
    if (!persistence || !owner || dirty.size === 0) return null;
    const batch = { forOwner: owner, snapshot: new Map(values), keys: dirty };
    dirty = new Set();
    return batch;
  }
  function queuePersist() {
    if (!persistence || job !== null) return;
    job = schedule(() => {
      job = null;
      const batch = takeDirty();
      if (batch) flushChain = flushChain.then(() => flush(batch.forOwner, batch.snapshot, batch.keys));
    }, DRAFT_PERSIST_INTERVAL_MS);
  }
  function flushNow() {
    if (job !== null) { clearTimeout(job); job = null; }
    const batch = takeDirty();
    if (batch) flushChain = flushChain.then(() => flush(batch.forOwner, batch.snapshot, batch.keys));
  }
  function hydrate(forOwner: string) {
    if (!persistence) return;
    void (async () => {
      try {
        const rawIndex = await readPaged(indexKey(forOwner));
        if (rawIndex === null || forOwner !== owner) return;
        const listed: unknown = JSON.parse(rawIndex);
        if (!Array.isArray(listed)) return;
        const restored = new Map<string, string>();
        for (const key of listed.slice(0, 64)) {
          if (typeof key !== "string" || !isDraftKey(forOwner, key) || restored.has(key)) continue;
          const text = await readPaged(draftBase(forOwner, key)).catch(() => null);
          if (text) restored.set(key, text.slice(0, draftTextCap(key)));
        }
        if (forOwner !== owner || restored.size === 0) return;
        // Memory wins: hydration only fills keys the user has not already
        // edited since this sign-in began.
        let changed = false;
        const next = new Map(values);
        for (const [key, text] of restored) if (!next.has(key)) { next.set(key, text); changed = true; }
        if (changed) { values = next; notify(); }
      } catch { /* unreadable storage simply starts empty */ }
    })();
  }

  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    switchUser(userId: string | null) {
      const next = userId && uuid.test(userId) ? userId : null;
      if (next === owner) return;
      // Persist the outgoing owner's pending drafts before memory clears, so
      // sign-out never loses the last keystrokes; the partition is per owner,
      // so nothing becomes visible to a different account.
      flushNow();
      owner = next; values = new Map(); notify();
      if (next) hydrate(next);
    },
    read(userId: string | undefined, key: string) { return userId && userId === owner ? values.get(key) || "" : ""; },
    write(userId: string | undefined, key: string, text: string) {
      if (!userId || userId !== owner || !isDraftKey(userId, key)) return false;
      const value = text.slice(0, draftTextCap(key));
      if ((values.get(key) || "") === value) return true;
      const next = new Map(values); next.delete(key);
      if (value) next.set(key, value);
      while (next.size > 64) next.delete(next.keys().next().value!);
      values = next; notify();
      if (persistence) { dirty.add(key); queuePersist(); }
      return true;
    },
  };
}
