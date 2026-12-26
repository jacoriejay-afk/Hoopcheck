type Permission = { granted: boolean; canAskAgain: boolean };
type Registration = {
  preference(signal: AbortSignal): Promise<boolean>;
  permission(): Promise<Permission>;
  requestPermission(): Promise<Permission>;
  token(): Promise<string>;
  sync(token: string | null, signal: AbortSignal): Promise<void>;
};

export type ChatPushRegistrationStatus = "registered" | "disabled" | "permission_required" | "deferred" | "interrupted" | "preference_unverified" | "permission_unavailable" | "token_unavailable" | "registration_unconfirmed" | "timed_out";

export async function reconcileChatPush(registration: Registration, prompt: boolean, signal: AbortSignal): Promise<ChatPushRegistrationStatus> {
  if (signal.aborted) return "interrupted";
  const enabled = await registration.preference(signal);
  if (signal.aborted) return "interrupted";
  if (!enabled) {
    await registration.sync(null, signal);
    return signal.aborted ? "interrupted" : "disabled";
  }
  let permission = await registration.permission();
  if (signal.aborted) return "interrupted";
  if (prompt && !permission.granted && permission.canAskAgain) {
    // Consent may have changed while reading native permission state.
    const beforePrompt = await registration.preference(signal);
    if (signal.aborted) return "interrupted";
    if (!beforePrompt) {
      await registration.sync(null, signal);
      return signal.aborted ? "interrupted" : "disabled";
    }
    permission = await registration.requestPermission();
  }
  if (signal.aborted) return "interrupted";
  if (!permission.granted) {
    await registration.sync(null, signal);
    return signal.aborted ? "interrupted" : "permission_required";
  }
  // The OS prompt and token request can outlive the original opt-in.
  const beforeToken = await registration.preference(signal);
  if (signal.aborted) return "interrupted";
  if (!beforeToken) {
    await registration.sync(null, signal);
    return signal.aborted ? "interrupted" : "disabled";
  }
  const token = await registration.token();
  if (signal.aborted) return "interrupted";
  const stillEnabled = await registration.preference(signal);
  if (signal.aborted) return "interrupted";
  await registration.sync(stillEnabled ? token : null, signal);
  return signal.aborted ? "interrupted" : stillEnabled ? "registered" : "disabled";
}

/** Expose only coarse stages. Never propagate provider error text or a token. */
export async function runChatPushRegistration(registration: Registration, prompt: boolean, signal: AbortSignal): Promise<ChatPushRegistrationStatus> {
  let failure: ChatPushRegistrationStatus = "preference_unverified";
  const at = async <T>(stage: ChatPushRegistrationStatus, action: () => Promise<T>): Promise<T> => {
    failure = stage;
    return action();
  };
  try {
    return await reconcileChatPush({
      preference: s => at("preference_unverified", () => registration.preference(s)),
      permission: () => at("permission_unavailable", () => registration.permission()),
      requestPermission: () => at("permission_unavailable", () => registration.requestPermission()),
      token: () => at("token_unavailable", async () => {
        const token = await registration.token();
        if (typeof token !== "string" || !token) throw Error("Registration token unavailable");
        return token;
      }),
      sync: (token, s) => at("registration_unconfirmed", () => registration.sync(token, s)),
    }, prompt, signal);
  } catch {
    return signal.aborted ? "interrupted" : failure;
  }
}

/** A foreground/token burst needs at most one pending refresh, not an
 * unbounded queue. Only an explicit pending request may prompt for permission.
 * The caller owns the deadline and must fence late native results. */
export function createChatPushRefreshQueue(
  run: (prompt: boolean, explicit: boolean) => Promise<ChatPushRegistrationStatus | void>,
  signal: AbortSignal,
) {
  type Slot = { prompt: boolean; explicit: boolean; result: Promise<ChatPushRegistrationStatus>; settle: (status: ChatPushRegistrationStatus) => void };
  let pending: Slot | null = null;
  let current: Slot | null = null;
  let running = false;
  signal.addEventListener("abort", () => {
    current?.settle("interrupted");
    pending?.settle("interrupted");
    pending = null;
  }, { once: true });
  async function drain() {
    try {
      while (!signal.aborted && pending !== null) {
        const slot: Slot = pending;
        pending = null;
        current = slot;
        try {
          const status = await run(slot.prompt, slot.explicit);
          slot.settle(signal.aborted ? "interrupted" : status ?? "deferred");
        } catch {
          slot.settle(signal.aborted ? "interrupted" : "deferred");
        } finally { current = null; }
      }
    } finally {
      running = false;
      if (signal.aborted) { pending?.settle("interrupted"); pending = null; }
    }
  }
  return (prompt = false, explicit = prompt): Promise<ChatPushRegistrationStatus> => {
    if (signal.aborted) return Promise.resolve("interrupted");
    if (pending) {
      pending.prompt ||= prompt;
      pending.explicit ||= explicit;
    } else {
      let settle!: Slot["settle"];
      const result = new Promise<ChatPushRegistrationStatus>(resolve => { settle = resolve; });
      pending = { prompt, explicit, result, settle };
    }
    const result = pending.result;
    if (!running) {
      running = true;
      void Promise.resolve().then(drain);
    }
    return result;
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
