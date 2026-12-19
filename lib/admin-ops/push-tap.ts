/** Only the exact generic admin payload is recognized. Never use payload URLs or IDs. */
export function createAdminPushTapHandler() {
  const seen = new Set<string>();
  return async (id: unknown, data: unknown, signal: AbortSignal, verify: () => Promise<boolean>, openSettings: () => void) => {
    if (signal.aborted || typeof id !== 'string' || !id || id.length > 256 || !data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== 1 || (data as {kind?: unknown}).kind !== 'admin_alert' || seen.has(id)) return false;
    seen.add(id);
    if (seen.size > 64) seen.delete(seen.values().next().value!);
    try {
      if (!await verify() || signal.aborted) return false;
      openSettings();
      return true;
    } catch { return false; }
  };
}
