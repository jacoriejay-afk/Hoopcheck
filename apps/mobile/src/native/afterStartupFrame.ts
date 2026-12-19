/** Release nonessential work after a frame opportunity following root layout.
 * This is a scheduling boundary, not evidence that the screen painted or is interactive. */
export function afterStartupFrame(
  request: (callback: () => void) => number,
  cancel: (id: number) => void,
  ready: () => void,
) {
  let active = true;
  let second: number | undefined;
  const first = request(() => {
    if (!active) return;
    second = request(() => {
      if (active) ready();
    });
  });
  return () => {
    active = false;
    cancel(first);
    if (second !== undefined) cancel(second);
  };
}
