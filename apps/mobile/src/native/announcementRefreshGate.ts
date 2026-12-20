// Each focused screen owns one read pair. Repeated active events and timer
// ticks cannot cancel a healthy read, and stale results cannot cross a blur
// or foreground boundary.
export function createAnnouncementRefreshGate(initialState: string | null) {
  let active = initialState === "active";
  let closed = false;
  let pending: AbortController | null = null;
  function cancel() {
    const previous = pending;
    pending = null;
    previous?.abort();
  }
  return {
    transition(state: string): "none" | "suspend" | "resume" {
      const next = state === "active";
      if (closed || next === active) return "none";
      active = next;
      if (!active) { cancel(); return "suspend"; }
      return "resume";
    },
    begin(): AbortController | null {
      if (closed || !active || pending) return null;
      pending = new AbortController();
      return pending;
    },
    current(controller: AbortController): boolean {
      return !closed && active && pending === controller;
    },
    finish(controller: AbortController) {
      if (pending === controller) pending = null;
    },
    close() {
      closed = true;
      cancel();
    },
  };
}
