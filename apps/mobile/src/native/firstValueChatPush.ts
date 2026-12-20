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

/** Only the caller's explicit settings/dialog choice may establish the device
 * prompt stage without a completed first-value action. The signed preference
 * is checked before marking the choice, including when OS permission exists. */
export function devicePushPreference(
 read:(signal:AbortSignal)=>Promise<boolean>,
 gate:Pick<ReturnType<typeof createFirstValuePushGate>,"reserveOffer">,
 explicit:boolean,
 active:()=>boolean,
){
 let prepared=false;
 return async(signal:AbortSignal)=>{
  const enabled=await read(signal);
  const allowed=()=>!signal.aborted&&active();
  if(explicit&&enabled&&!prepared&&allowed()){
   prepared=true;
   await gate.reserveOffer(allowed);
  }
  return enabled;
 };
}
