import type { SupabaseClient } from "@supabase/supabase-js";
import { pinFeedSession } from "./feed-session.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const pageSize = 25;
export type BookmarkCollection = { id: string; name: string };
export type BookmarkEntry = { id: string; title: string; visible: boolean };
export type CollectionCommand =
  | { action: "create"; name: string }
  | { action: "rename"; id: string; name: string }
  | { action: "delete"; id: string }
  | { action: "add" | "remove"; id: string; postId: string };

export function collectionName(name: string) {
  const normalized = name.trim();
  return normalized && Array.from(normalized).length <= 60 && !/[\p{Cc}]/u.test(normalized) ? normalized : null;
}

export async function readBookmarkCollections(client: SupabaseClient, owner: string, after: string | null, signal: AbortSignal) {
  if (after && !uuid.test(after)) throw Error("Invalid collection.");
  const { header, verify } = await pinFeedSession(client, owner, signal);
  let query = client.from("feed_bookmark_collections").select("id,name").eq("user_id", owner).order("id").limit(pageSize + 1);
  if (after) query = query.gt("id", after);
  const { data, error } = await query.setHeader("Authorization", header).abortSignal(signal);
  await verify();
  if (error || !Array.isArray(data) || data.length > pageSize + 1 || data.some(row => !uuid.test(row.id) || typeof row.name !== "string" || !collectionName(row.name))) throw Error("Collections could not be loaded.");
  return { rows: data.slice(0, pageSize) as BookmarkCollection[], next: data.length > pageSize ? data[pageSize - 1].id as string : null };
}

export async function readBookmarkCollectionItems(client: SupabaseClient, owner: string, id: string, after: string | null, signal: AbortSignal) {
  if (!uuid.test(id) || (after && !uuid.test(after))) throw Error("Invalid collection.");
  const { header, verify } = await pinFeedSession(client, owner, signal);
  let query = client.from("feed_bookmark_collection_items").select("post_id").eq("user_id", owner).eq("collection_id", id).order("post_id").limit(pageSize + 1);
  if (after) query = query.gt("post_id", after);
  const items = await query.setHeader("Authorization", header).abortSignal(signal);
  if (items.error || !Array.isArray(items.data) || items.data.length > pageSize + 1 || items.data.some(row => !uuid.test(row.post_id))) throw Error("Collection could not be loaded.");
  const ids = items.data.slice(0, pageSize).map(row => row.post_id as string);
  const [posts, archives] = ids.length ? await Promise.all([
    client.from("feed_posts").select("id,body").in("id", ids).eq("status", "approved").neq("post_kind", "story").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).setHeader("Authorization", header).abortSignal(signal),
    client.from("feed_post_archives").select("post_id").eq("user_id", owner).in("post_id", ids).setHeader("Authorization", header).abortSignal(signal),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  await verify();
  if (posts.error || archives.error || !Array.isArray(posts.data) || !Array.isArray(archives.data)) throw Error("Post access could not be verified.");
  const hidden = new Set(archives.data.map(row => row.post_id));
  const available = new Map(posts.data.map(row => [row.id, row.body]));
  return { rows: ids.map(id => {
    const visible = available.has(id) && !hidden.has(id);
    const body = visible ? available.get(id) : null;
    return { id, visible, title: typeof body === "string" && body.trim() ? body.trim().slice(0, 120) : visible ? "View saved post" : "Post unavailable" };
  }), next: items.data.length > pageSize ? ids[ids.length - 1] : null };
}

export async function changeBookmarkCollection(client: SupabaseClient, owner: string, command: CollectionCommand, signal: AbortSignal) {
  if ("id" in command && !uuid.test(command.id) || "postId" in command && !uuid.test(command.postId)) throw Error("Invalid collection.");
  const name = "name" in command ? collectionName(command.name) : null;
  if ("name" in command && !name) throw Error("Enter a collection name up to 60 characters.");
  const { header, verify } = await pinFeedSession(client, owner, signal);
  const collections = client.from("feed_bookmark_collections");
  const items = client.from("feed_bookmark_collection_items");
  switch (command.action) {
    case "create":
    case "rename":
    case "delete": {
      const query = command.action === "create" ? collections.insert({ name }) : command.action === "rename"
        ? collections.update({ name }).eq("id", command.id).eq("user_id", owner)
        : collections.delete().eq("id", command.id).eq("user_id", owner);
      const { data, error } = await query.select("id,name").setHeader("Authorization", header).abortSignal(signal).maybeSingle();
      await verify();
      if (error?.code === "23505") throw Error("A collection already uses that name.");
      if (error || !data || !uuid.test(data.id) || (command.action !== "create" && data.id !== command.id)) throw Error("Collection change could not be confirmed.");
      return data as BookmarkCollection;
    }
    case "add":
    case "remove": {
      const query = command.action === "add" ? items.insert({ collection_id: command.id, post_id: command.postId })
        : items.delete().eq("collection_id", command.id).eq("post_id", command.postId).eq("user_id", owner);
      const { data, error } = await query.select("collection_id,post_id").setHeader("Authorization", header).abortSignal(signal).maybeSingle();
      await verify();
      if (command.action === "add" && error?.code === "23505") return null;
      if (error || data?.collection_id !== command.id || data?.post_id !== command.postId) throw Error("Collection change could not be confirmed.");
      return null;
    }
  }
}
