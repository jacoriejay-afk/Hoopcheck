type Permission = { granted: boolean; canAskAgain: boolean };
type Registration = {
  preference(signal: AbortSignal): Promise<boolean>;
  permission(): Promise<Permission>;
  requestPermission(): Promise<Permission>;
  token(): Promise<string>;
  sync(token: string | null, signal: AbortSignal): Promise<void>;
};

export async function reconcileChatPush(registration: Registration, prompt: boolean, signal: AbortSignal) {
  if (signal.aborted) return;
  const enabled = await registration.preference(signal);
  if (signal.aborted) return;
  if (!enabled) {
    await registration.sync(null, signal);
    return;
  }
  let permission = await registration.permission();
  if (signal.aborted) return;
  if (prompt && !permission.granted && permission.canAskAgain) {
    // Consent may have changed while reading native permission state.
    const beforePrompt = await registration.preference(signal);
    if (signal.aborted) return;
    if (!beforePrompt) {
      await registration.sync(null, signal);
      return;
    }
    permission = await registration.requestPermission();
  }
  if (signal.aborted) return;
  if (!permission.granted) {
    await registration.sync(null, signal);
    return;
  }
  // The OS prompt and token request can outlive the original opt-in.
  const beforeToken = await registration.preference(signal);
  if (signal.aborted) return;
  if (!beforeToken) {
    await registration.sync(null, signal);
    return;
  }
  const token = await registration.token();
  if (signal.aborted) return;
  const stillEnabled = await registration.preference(signal);
  if (signal.aborted) return;
  await registration.sync(stillEnabled ? token : null, signal);
}

/** A foreground/token burst needs at most one pending refresh, not an
 * unbounded queue. Only an explicit pending request may prompt for permission.
 * The caller owns the deadline and must fence late native results. */
export function createChatPushRefreshQueue(run: (prompt: boolean) => Promise<void>, signal: AbortSignal) {
  let pending: boolean | null = null;
  let running = false;
  async function drain() {
    try {
      while (!signal.aborted && pending !== null) {
        const prompt = pending;
        pending = null;
        try { await run(prompt); } catch { /* Next refresh may recover. */ }
      }
    } finally {
      running = false;
      if (signal.aborted) pending = null;
    }
  }
  return (prompt = false) => {
    if (signal.aborted) return;
    pending = pending === true || prompt;
    if (!running) {
      running = true;
      void Promise.resolve().then(drain);
    }
  };
}

export function isGenericChatPush(id: unknown, data: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 256 &&
    !!data && typeof data === "object" && !Array.isArray(data) &&
    Object.keys(data).length === 1 && (data as {path?: unknown}).path === "/notifications";
}
function rememberReceipt(seen:Set<string>,id:string){
  seen.add(id);
  if (seen.size > 64) seen.delete(seen.values().next().value!);
}
export function createChatPushReceipts() {
  const seen = new Set<string>();
  return (id: unknown, data: unknown) => {
    if (!isGenericChatPush(id,data) || seen.has(id)) return false;
    rememberReceipt(seen,id);
    return true;
  };
}

type TapActions={
  check():Promise<boolean>;
  navigate():void;
  acknowledge(id:string):Promise<void>;
};
/** Leave the OS response intact on a transient verification failure. A
 * reconnect/foreground replay can then retry within the same signed-in scope. */
export function createChatPushTapHandler(actions:TapActions,signal:AbortSignal){
  const pending=new Set<string>(),finished=new Set<string>();
  return async (id:unknown,data:unknown)=>{
    if(signal.aborted||!isGenericChatPush(id,data)||pending.has(id)||finished.has(id)||pending.size>=8)return;
    pending.add(id);
    try{
      const allowed=await actions.check();
      if(signal.aborted)return;
      if(allowed)actions.navigate();
      if(signal.aborted)return;
      rememberReceipt(finished,id);
      await actions.acknowledge(id);
    }catch{/* Retain unverified taps for the next foreground attempt. */}
    finally{pending.delete(id);}
  };
}
