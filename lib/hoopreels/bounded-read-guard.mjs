// Per-process protection supplements the durable, cumulative database reservation.
// A timed-out task retains its slot until it actually settles. This prevents
// uncooperative I/O from creating an unbounded number of background reads.
export function createBoundedReadGuard({ timeoutMs = 15000, maxConcurrent = 1 } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000 ||
      !Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 2) {
    throw Error("Invalid Reel read limits");
  }
  let active = 0;
  return async function run(task, requestSignal) {
    if (typeof task !== "function" || requestSignal?.aborted || active >= maxConcurrent) {
      throw Error("Reel delivery held");
    }
    active++;
    const controller = new AbortController();
    const abort = () => controller.abort(Error("Reel delivery held"));
    const deadline = setTimeout(abort, timeoutMs);
    requestSignal?.addEventListener("abort", abort, { once: true });
    if (requestSignal?.aborted) abort();
    let rejectAbort;
    const interrupted = new Promise((_, reject) => {
      rejectAbort = () => reject(Error("Reel delivery held"));
      controller.signal.addEventListener("abort", rejectAbort, { once: true });
      if (controller.signal.aborted) rejectAbort();
    });
    const work = Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return task(controller.signal);
    });
    // Release only after the underlying operation settles, including on timeout.
    work.then(() => { active--; }, () => { active--; });
    try {
      return await Promise.race([work, interrupted]);
    } finally {
      clearTimeout(deadline);
      requestSignal?.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", rejectAbort);
    }
  };
}
