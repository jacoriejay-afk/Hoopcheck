type ConsentStage = "offered" | "requested";
type ConsentStore = {
  read(): Promise<string | null>;
  write(stage: ConsentStage): Promise<void>;
};

/** Device-wide and contains no account IDs or provider tokens. Serialize so two
 * completed actions, two screen taps, or fast account switches cannot double-ask. */
export function createFirstValuePushGate(store: ConsentStore) {
  let tail = Promise.resolve();
  function transition(next: ConsentStage, allowed: () => boolean): Promise<boolean> {
    const result = tail.then(async () => {
      if (!allowed()) return false;
      const current = await store.read();
      if (!allowed()) return false;
      if (next === "offered" ? current !== null : current !== "offered") return false;
      await store.write(next);
      return allowed();
    });
    tail = result.then(() => undefined, () => undefined);
    return result;
  }
  return {
    async hasFirstValue() {
      const stage = await store.read();
      return stage === "offered" || stage === "requested";
    },
    reserveOffer: (allowed: () => boolean) => transition("offered", allowed),
    reserveRequest: (allowed: () => boolean) => transition("requested", allowed),
  };
}
