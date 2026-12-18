import type { SupabaseClient } from "@supabase/supabase-js";

// Both clients remain default-off; a client flag never grants the database RPC.
export const nativePrivateStoryRepliesEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED === "true";
export const webPrivateStoryRepliesEnabled =
  process.env.NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED === "true";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = () => Error("Private reply isn’t available for this Story.");
const unconfirmed = () => Error("Reply not confirmed. Retry the same draft.");
const safeToken = (v: unknown): v is string => typeof v === "string" && v.length <= 16384 && /^\S+$/.test(v);

type StoryReplyScope = { owner: string; author: string; story: string; expiresAt: string };
export type AcceptedStoryReply = Readonly<StoryReplyScope & { request: string }>;

function checkIds(scope: StoryReplyScope): void {
  if (![scope.owner,scope.author,scope.story].every(id => typeof id === "string" && UUID.test(id))
    || scope.owner === scope.author || !Number.isFinite(Date.parse(scope.expiresAt))
    || Date.parse(scope.expiresAt) <= Date.now()) throw unavailable();
}

async function signature(client: SupabaseClient, owner: string, signal: AbortSignal) {
  const before = await client.auth.getSession();
  const token = before.data.session?.access_token;
  if (before.error || before.data.session?.user.id !== owner || !safeToken(token) || signal.aborted) throw unavailable();
  const identity = await client.auth.getUser(token);
  if (identity.error || identity.data.user?.id !== owner || signal.aborted) throw unavailable();
  const confirm = async () => {
    const latest = await client.auth.getSession();
    if (latest.error || latest.data.session?.user.id !== owner || latest.data.session.access_token !== token || signal.aborted)
      throw unconfirmed();
  };
  await confirm();
  return { bearer:"Bearer "+token, confirm };
}

async function withReplyDeadline<T>(outer: AbortSignal, fn: (signal: AbortSignal) => Promise<T>) {
  if (outer.aborted) throw unconfirmed();
  const ctrl = new AbortController();
  const cancel = () => ctrl.abort();
  outer.addEventListener("abort",cancel,{once:true});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([new Promise<never>((_,reject) => {
      ctrl.signal.addEventListener("abort",() => reject(unconfirmed()),{once:true});
      timer = setTimeout(cancel,10000);
    }), Promise.resolve().then(() => fn(ctrl.signal))]);
  } finally {
    if (timer) clearTimeout(timer);
    outer.removeEventListener("abort",cancel);
    ctrl.abort();
  }
}

export function privateStoryReplyClient(client: SupabaseClient, platform: "web" | "native") {
  const enabled = platform === "web" ? webPrivateStoryRepliesEnabled : nativePrivateStoryRepliesEnabled;
  return {
    // The viewer must pass its current Story projection (no arbitrary peer picker).
    // This is only a composer availability check. The RPC enforces story visibility and expiry atomically.
    async accepted(input: StoryReplyScope, outer: AbortSignal): Promise<AcceptedStoryReply|null> {
      if (!enabled) return null;
      const scope = {...input};
      checkIds(scope);
      return withReplyDeadline(outer,async signal => {
        const {bearer,confirm} = await signature(client,scope.owner,signal);
        const result = await client.from("player_contact_requests").select("id,requester_id,player_id,status")
          .eq("status","accepted")
          .or(`and(requester_id.eq.${scope.owner},player_id.eq.${scope.author}),and(requester_id.eq.${scope.author},player_id.eq.${scope.owner})`)
          .limit(2).setHeader("Authorization",bearer).setHeader("Cache-Control","no-store").abortSignal(signal);
        await confirm();
        checkIds(scope);
        if (result.error || !Array.isArray(result.data)) throw unavailable();
        if (result.data.length !== 1) return null; // No silent routing if ambiguous.
        const row = result.data[0];
        if (row?.status !== "accepted" || typeof row.id !== "string" || !UUID.test(row.id)
          || !((row.requester_id === scope.owner && row.player_id === scope.author)
            || (row.requester_id === scope.author && row.player_id === scope.owner))) throw unavailable();
        return { ...scope,request:row.id };
      });
    },
    async send(input: AcceptedStoryReply, proposed: { id: string; body: string }, outer: AbortSignal) {
      if (!enabled) throw unavailable();
      const scope = {...input}, draft = {...proposed};
      checkIds(scope);
      const body = typeof draft.body === "string" ? draft.body.trim() : "";
      if (!UUID.test(scope.request) || !UUID.test(draft.id) || !body || draft.body.length > 2000) throw unavailable();
      return withReplyDeadline(outer,async signal => {
        const {bearer,confirm} = await signature(client,scope.owner,signal);
        checkIds(scope);
        // One write path only. No direct messages INSERT, contact request, public comment or Share.
        // Keep the same caller-generated ID and text if a transport error leaves delivery uncertain.
        const result = await client.rpc("reply_to_story_via_accepted_hoopchat",{
          p_story_id:scope.story,p_request_id:scope.request,p_message_id:draft.id,p_body:body,
        }).setHeader("Authorization",bearer).setHeader("Cache-Control","no-store").abortSignal(signal);
        await confirm();
        if (result.error) throw unconfirmed();
        if (result.data === null) throw unavailable();
        if (result.data !== draft.id) throw unconfirmed();
        return draft.id;
      });
    },
  };
}
