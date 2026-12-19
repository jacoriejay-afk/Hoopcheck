export const dockLayouts = ["standard", "chat-first", "feed", "chat-feed"] as const;
export type DockLayout = typeof dockLayouts[number];

export function allowedDockLayout(value: unknown): DockLayout {
  return dockLayouts.find(layout => layout === value) ?? "standard";
}

export function effectiveDockLayout(value: DockLayout, canUseFeed: boolean): DockLayout {
  if (!canUseFeed && value === "feed") return "standard";
  if (!canUseFeed && value === "chat-feed") return "chat-first";
  return value;
}

type DockSetting = { layout: DockLayout; state: "idle" | "loading" | "ready" | "saving" | "restore-error" | "save-error" };
const defaults: DockSetting = Object.freeze({ layout: "standard", state: "idle" });
const storageKey = (owner: string) => "hoopcheck:main-dock-preference:v1:" + owner;

export function createDockPreferenceStore(
  read: (key: string) => Promise<string | null>,
  write: (key: string, value: string) => Promise<unknown>,
) {
  const entries = new Map<string, DockSetting>();
  const listeners = new Map<string, Set<() => void>>();
  const get = (owner: string | null) => owner ? entries.get(owner) ?? defaults : defaults;
  function publish(owner: string, value: DockSetting) {
    entries.set(owner, value);
    listeners.get(owner)?.forEach(listener => listener());
  }
  function subscribe(owner: string | null, listener: () => void) {
    if (!owner) return () => {};
    const group = listeners.get(owner) ?? new Set();
    group.add(listener);
    listeners.set(owner, group);
    return () => { group.delete(listener); if (!group.size) listeners.delete(owner); };
  }
  async function load(owner: string, retry = false) {
    const current = get(owner);
    if (current.state !== "idle" && !(retry && current.state === "restore-error")) return;
    publish(owner, { ...defaults, state: "loading" });
    try {
      const saved = await read(storageKey(owner));
      publish(owner, { layout: allowedDockLayout(saved), state: "ready" });
    } catch {
      // Never write a default over a preference we could not read.
      publish(owner, { ...defaults, state: "restore-error" });
    }
  }
  async function save(owner: string, layout: DockLayout) {
    const current = get(owner);
    if (current.state !== "ready" && current.state !== "save-error") return;
    const next = allowedDockLayout(layout);
    publish(owner, { layout: current.layout, state: "saving" });
    try {
      await write(storageKey(owner), next);
      publish(owner, { layout: next, state: "ready" });
    } catch {
      publish(owner, { layout: current.layout, state: "save-error" });
    }
  }
  return { get, subscribe, load, save };
}
