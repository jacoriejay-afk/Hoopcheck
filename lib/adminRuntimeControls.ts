export type RuntimeControls = { feed_publication_paused: boolean; fan_feed_publication_paused: boolean; revision: number };
export const RUNTIME_FIELDS = 'feed_publication_paused,fan_feed_publication_paused,revision';
export function parseRuntimeControls(input: unknown): RuntimeControls | null {
  if (!input || typeof input !== 'object') return null;
  const v = input as Partial<RuntimeControls>;
  if (typeof v.feed_publication_paused !== 'boolean' || typeof v.fan_feed_publication_paused !== 'boolean' || typeof v.revision !== 'number' || !Number.isSafeInteger(v.revision) || v.revision < 0 || v.revision > 2147483647) return null;
  return { feed_publication_paused: v.feed_publication_paused, fan_feed_publication_paused: v.fan_feed_publication_paused, revision: v.revision };
}
export function runtimeUpdate(value: RuntimeControls): RuntimeControls {
  const parsed = parseRuntimeControls(value);
  if (!parsed || parsed.revision === 2147483647) throw Error('Reload current settings.');
  return {...parsed, revision: parsed.revision + 1};
}
