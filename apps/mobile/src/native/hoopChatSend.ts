import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContactMessage } from "./hoopChatHistory";

type OutgoingMessage = Omit<ContactMessage, "created_at">;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const uncertain = () => new Error("Delivery could not be confirmed. You can retry the same message.");

// A native fetch can ignore abort. Settle the UI without acknowledging a late
// write; the existing pending message ID remains the retry reconciliation fence.
function awaitDelivery<T>(task:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(uncertain());return;}
    const abort=()=>reject(uncertain());
    signal.addEventListener("abort",abort,{once:true});
    Promise.resolve().then(()=>{
      if(signal.aborted)throw uncertain();
      return task();
    }).then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
  });
}

export function prepareConversationMessage(
  pending: Map<string, OutgoingMessage>,
  thread: string,
  viewer: string,
  body: string,
  createId: () => string,
  replyToId?: string,
) {
  const text = body.trim();
  if (!text || text.length > 2000) throw Error("Write a message of up to 2000 characters. Your draft is retained.");
  const previous = pending.get(thread);
  if (replyToId !== undefined && !uuid.test(replyToId)) throw Error("Invalid reply target.");
  if (previous?.sender_id === viewer && previous.body === text && previous.reply_to_id === replyToId) return previous;
  const id = createId();
  if (!uuid.test(id) || id.toLowerCase() === replyToId?.toLowerCase() || id.toLowerCase() === previous?.id.toLowerCase()) throw Error("Invalid message ID. Your draft is retained.");
  const message = { id, request_id: thread, sender_id: viewer, body: text, ...(replyToId !== undefined ? {reply_to_id:replyToId} : {}) };
  pending.set(thread, message);
  return message;
}

export async function sendConversationMessage(
  client: SupabaseClient,
  message: OutgoingMessage,
  signal: AbortSignal,
  bearer: string,
) {
  if (signal.aborted) throw uncertain();
  if (!uuid.test(message.id) || !uuid.test(message.request_id) || !uuid.test(message.sender_id)
      || typeof message.body !== "string" || !message.body.trim() || message.body.length > 2000
      || (message.reply_to_id != null && (!uuid.test(message.reply_to_id) || message.reply_to_id.toLowerCase() === message.id.toLowerCase()))
      || typeof bearer !== "string" || bearer.length > 16391 || !/^Bearer \S+$/.test(bearer)) throw Error("Invalid message request.");
  const { error } = await awaitDelivery(()=>client.from("player_contact_messages").insert(message)
    .setHeader("Authorization", bearer).abortSignal(signal),signal);
  if (signal.aborted) throw new Error("Delivery could not be confirmed. You can retry the same message.");
  if (!error) return;
  if (error.code === "23505" && !signal.aborted) {
    // A previous attempt may have committed before the network dropped.
    // Keep the private body out of the request URL and confirm it locally.
    const existing = await awaitDelivery(()=>client.from("player_contact_messages").select(message.reply_to_id ? "body,reply_to_id" : "body")
      .eq("id", message.id).eq("request_id", message.request_id).eq("sender_id", message.sender_id)
      .setHeader("Authorization", bearer).abortSignal(signal).maybeSingle(),signal);
    const row: unknown = existing.data;
    if (!signal.aborted && !existing.error && row && typeof row === "object" && "body" in row && row.body === message.body && (!message.reply_to_id || ("reply_to_id" in row && row.reply_to_id === message.reply_to_id))) return;
  }
  throw new Error("Delivery could not be confirmed. You can retry the same message.");
}
