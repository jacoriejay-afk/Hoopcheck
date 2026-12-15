import type { SupabaseClient } from "@supabase/supabase-js";
export type ContactMessage = { id: string; request_id: string; sender_id: string; body: string; created_at: string; reply_to_id?: string | null;
  attachment_path?: string | null; attachment_mime?: string | null; attachment_size_bytes?: number | null;
  attachment_kind?: string | null; attachment_duration_ms?: number | null; moderation_status?: string };
export const CHAT_HISTORY_PAGE_SIZE = 50;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
export type HistoryCursor = Pick<ContactMessage,"id"|"created_at">;
const ATTACHMENT_COLUMNS = ",attachment_path,attachment_mime,attachment_size_bytes,attachment_kind,attachment_duration_ms,moderation_status";
export async function readConversationPage(client: SupabaseClient, requestId: string, signal: AbortSignal, before?: HistoryCursor, verifiedBearer?: string, structuredReplies = false, withAttachments = false): Promise<ContactMessage[]> {
  if (!uuid.test(requestId)) throw Error("Invalid conversation.");
  let query = client.from("player_contact_messages").select((structuredReplies ? "id,request_id,sender_id,body,created_at,reply_to_id" : "id,request_id,sender_id,body,created_at") + (withAttachments ? ATTACHMENT_COLUMNS : ""))
    .eq("request_id",requestId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(CHAT_HISTORY_PAGE_SIZE);
  if (before) {
    if (!uuid.test(before.id) || !timestamp.test(before.created_at) || !Number.isFinite(Date.parse(before.created_at))) throw Error("Invalid history cursor.");
    query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
  }
  if (verifiedBearer !== undefined) {
    if (!/^Bearer [^\s]+$/.test(verifiedBearer)) throw Error("Invalid conversation session.");
    query = query.setHeader("Authorization",verifiedBearer);
  }
  if (signal.aborted) throw Error("Conversation history check expired.");
  const {data,error} = await query.abortSignal(signal);
  if (signal.aborted) throw Error("Conversation history check expired.");
  if (error) throw Error("Conversation history could not be loaded. Try again.");
  // A partial/malformed result is not a verified history page. Dropping rows
  // silently changes pagination boundaries and can advance read state past them.
  const rows: unknown = data;
  if (!Array.isArray(rows) || rows.length > CHAT_HISTORY_PAGE_SIZE) throw Error("Invalid conversation history.");
  const seen = new Set<string>();
  const page: ContactMessage[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row) || row.request_id !== requestId ||
        typeof row.id !== "string" || !uuid.test(row.id) || seen.has(row.id.toLowerCase()) ||
        typeof row.sender_id !== "string" || !uuid.test(row.sender_id) || typeof row.body !== "string" ||
        typeof row.created_at !== "string" || !timestamp.test(row.created_at) || !Number.isFinite(Date.parse(row.created_at)) ||
        (structuredReplies && row.reply_to_id !== null && (typeof row.reply_to_id !== "string" || !uuid.test(row.reply_to_id) || row.reply_to_id.toLowerCase() === row.id.toLowerCase()))) {
      throw Error("Invalid conversation history.");
    }
    if (withAttachments) {
      const a = row as Record<string, unknown>;
      const kinds = ["image", "file", "voice"];
      const statuses = ["pending", "approved", "rejected", "removed"];
      if (!((a.attachment_path === null && a.attachment_kind === null && a.attachment_mime === null)
        || (typeof a.attachment_path === "string" && a.attachment_path.length > 0
          && kinds.includes(a.attachment_kind as string) && typeof a.attachment_mime === "string"))
        || !statuses.includes(a.moderation_status as string)
        || !(a.attachment_duration_ms === null || (typeof a.attachment_duration_ms === "number" && a.attachment_duration_ms > 0))
        || !(a.attachment_size_bytes === null || (typeof a.attachment_size_bytes === "number" && a.attachment_size_bytes > 0))) {
        throw Error("Invalid conversation history.");
      }
    }
    seen.add(row.id.toLowerCase());
    const r = row as unknown as Record<string, unknown>;
    page.push({id:row.id, request_id:row.request_id, sender_id:row.sender_id, body:row.body, created_at:row.created_at,
      ...(structuredReplies ? {reply_to_id:row.reply_to_id} : {}),
      ...(withAttachments ? {
        attachment_path: r.attachment_path as string | null, attachment_mime: r.attachment_mime as string | null,
        attachment_size_bytes: r.attachment_size_bytes as number | null, attachment_kind: r.attachment_kind as string | null,
        attachment_duration_ms: r.attachment_duration_ms as number | null, moderation_status: r.moderation_status as string,
      } : {})});
  }
  return page;
}
export function appendConversationPage(previous: ContactMessage[], older: ContactMessage[]): ContactMessage[] {
  const seen = new Set(previous.map(row=>row.id));
  return [...previous,...older.filter(row=>{if(seen.has(row.id))return false;seen.add(row.id);return true;})];
}
export function refreshConversationPage(previous: ContactMessage[], newest: ContactMessage[]) {
  if (newest.length < CHAT_HISTORY_PAGE_SIZE) return newest;
  const oldestNewestId = newest[newest.length - 1].id;
  const boundary = previous.findIndex(row => row.id === oldestNewestId);
  return boundary < 0 ? newest : appendConversationPage(newest, previous.slice(boundary + 1));
}
export function matchesConversationSearch(query:string, name:string, username?:string|null) {
  const term=query.trim().toLocaleLowerCase();
  return !term || name.toLocaleLowerCase().includes(term) || Boolean(username && ("@"+username).toLocaleLowerCase().includes(term));
}

/** The server inbox only filters against the last submitted query, not the draft input. */
export function hasConversationSearch(serverInbox:boolean,input:string,applied:string):boolean {
  return (serverInbox?applied:input).trim().length>0;
}
