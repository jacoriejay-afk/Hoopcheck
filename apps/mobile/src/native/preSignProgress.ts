import { normalizePreSignProgress, preSignChecklistKey, type PreSignTeam } from "../../../../lib/pre-sign/checks.ts";

type Progress = ReturnType<typeof normalizePreSignProgress>;
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export function nativePreSignProgressKey(owner: string | null, team: PreSignTeam | null) {
  if (!owner || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner)) return null;
  return preSignChecklistKey(team) + ":owner:" + owner.toLowerCase();
}

/** Serialize local writes and reads even when a checklist is remounted. */
export function createNativePreSignProgress(storage: Storage) {
  const queues = new Map<string, Promise<unknown>>();
  function serial<T>(key: string, work: () => Promise<T>): Promise<T> {
    const next = (queues.get(key) ?? Promise.resolve()).then(work);
    const tail = next.catch(() => undefined);
    queues.set(key, tail);
    void tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return next;
  }
  async function read(key: string): Promise<Progress> {
    const raw = await storage.getItem(key);
    if (raw === null) return [];
    if (raw.length > 512) throw new Error("Invalid saved checklist");
    const decoded: unknown = JSON.parse(raw);
    if (!Array.isArray(decoded)) throw new Error("Invalid saved checklist");
    return normalizePreSignProgress(decoded);
  }
  return {
    load: (key: string) => serial(key, () => read(key)),
    toggle: (key: string, id: Progress[number]) => serial(key, async () => {
      const current = await read(key);
      const next = normalizePreSignProgress(current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
      await storage.setItem(key, JSON.stringify(next));
      const persisted = await read(key);
      if (JSON.stringify(persisted) !== JSON.stringify(next)) throw new Error("Checklist write not confirmed");
      return persisted;
    }),
    reset: (key: string) => serial(key, async () => {
      await storage.removeItem(key);
      if (await storage.getItem(key) !== null) throw new Error("Checklist reset not confirmed");
      return [] as Progress;
    }),
  };
}
