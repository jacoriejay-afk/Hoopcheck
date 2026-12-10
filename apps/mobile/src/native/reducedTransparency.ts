/** Prefer the latest OS event over a delayed initial preference response.
 * Callers begin opaque and retain that safe state on an unsuccessful read. */
export function observeReducedTransparency(
  read: () => Promise<boolean>,
  subscribe: (listener: (value: boolean) => void) => { remove: () => void },
  onChange: (value: boolean) => void,
): () => void {
  let active = true;
  let receivedEvent = false;
  const subscription = subscribe(value => {
    if (!active) return;
    receivedEvent = true;
    onChange(value);
  });
  void Promise.resolve().then(() => read()).then(value => {
    if (active && !receivedEvent) onChange(value);
  }).catch(() => {});
  return () => {
    active = false;
    subscription.remove();
  };
}
