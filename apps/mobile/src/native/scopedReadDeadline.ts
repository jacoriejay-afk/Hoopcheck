import { awaitAbortable } from "./awaitAbortable.ts";

/** Read-only scope: a child deadline never cancels siblings or the parent. */
export async function scopedReadDeadline<T>(
  read: (signal: AbortSignal) => PromiseLike<T>,
  parent: AbortSignal | undefined,
  milliseconds: number,
): Promise<T> {
  const child = new AbortController();
  const cancel = () => child.abort();
  if (parent?.aborted) cancel();
  else parent?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, milliseconds);
  try {
    return await awaitAbortable(() => read(child.signal), child.signal, "Read cancelled or timed out.");
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
    child.abort();
  }
}
