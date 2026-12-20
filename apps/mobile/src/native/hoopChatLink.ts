import type { SupabaseClient } from "@supabase/supabase-js";

export function conversationLinkId(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    ? value.toLowerCase()
    : null;
}

export async function readLinkedConversation(
  client: SupabaseClient,
  id: string,
  owner: string,
  bearer: string,
  signal: AbortSignal,
) {
  if (!conversationLinkId(id) || !conversationLinkId(owner) || !/^Bearer \S+$/.test(bearer) || signal.aborted) return null;
  const result = await client.rpc("resolve_hoopchat_destination", { p_request_id: id })
    .setHeader("Authorization", bearer).abortSignal(signal).maybeSingle();
  const row = result.data as { id: string; requester_id: string; player_id: string; status: string; created_at: string } | null;
  if (signal.aborted || result.error || !row || row.id !== id || row.status !== "accepted" ||
    !conversationLinkId(row.requester_id) || !conversationLinkId(row.player_id) || row.requester_id.toLowerCase()===row.player_id.toLowerCase() ||
    ![row.requester_id, row.player_id].includes(owner) || !Number.isFinite(Date.parse(row.created_at))) return null;
  return { ...row, message: null };
}

// Legacy notification thread hints and canonical conversation links share
// the same server-authorized destination lookup. Never fall back to a direct
// request-table read when the reviewed RPC is unavailable.
export const parseChatThread = conversationLinkId;
export type ChatThreadRow = {id:string;requester_id:string;player_id:string;message:string|null;status:string;created_at:string};
export async function readLinkedChatThread(client:SupabaseClient,viewer:string,hint:unknown,blocked:ReadonlySet<string>,bearer:string,signal:AbortSignal):Promise<ChatThreadRow|null>{
  const id=parseChatThread(hint);
  if(!id)return null;
  if(!conversationLinkId(viewer)||!/^Bearer \S+$/.test(bearer)||signal.aborted)throw Error("Conversation unavailable.");
  const row=await readLinkedConversation(client,id,viewer,bearer,signal);
  if(signal.aborted)throw Error("Conversation unavailable.");
  if(!row||row.requester_id===row.player_id||blocked.has(row.requester_id===viewer?row.player_id:row.requester_id))return null;
  const session=await client.auth.getSession();
  if(signal.aborted||session.error||session.data.session?.user.id!==viewer||"Bearer "+session.data.session.access_token!==bearer)throw Error("Conversation unavailable.");
  return row;
}
