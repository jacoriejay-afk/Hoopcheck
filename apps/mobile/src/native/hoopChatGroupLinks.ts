import type { SupabaseClient } from "@supabase/supabase-js";
import { awaitAbortable } from "./awaitAbortable.ts";
import { groupAlertId } from "./groupAlertLinks.ts";
import { readGroupDirectoryPage } from "./groupDirectoryPage.ts";

export const hoopChatGroupLinksEnabled =
  process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true" &&
  process.env.EXPO_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED === "true" &&
  process.env.EXPO_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED === "true";

export function hoopChatDiscussionHint({ discussion, channel, group, slug, invitation }: {
  discussion?: unknown; channel?: unknown; group?: unknown; slug?: unknown; invitation?: unknown;
}): string | null {
  if (!hoopChatGroupLinksEnabled || [channel, group, slug, invitation].some(value => value !== undefined)) return null;
  return groupAlertId(discussion);
}

export function hoopChatGroupDestination(id: string) {
  const discussion = groupAlertId(id);
  return discussion ? { pathname: "/hoopgroups" as const, params: { discussion } } : null;
}

export async function readHoopChatGroupLinks(client: SupabaseClient, owner: string, after: string | null, signal: AbortSignal) {
  const unreachable = "Group channels could not be verified.";
  if (!groupAlertId(owner) || signal.aborted) throw Error(unreachable);
  const session = await awaitAbortable(() => client.auth.getSession(), signal, unreachable);
  const token = session.data.session?.access_token;
  if (session.error || session.data.session?.user.id !== owner || !token || token.length > 16384 || /\s/.test(token)) throw Error(unreachable);
  const verified = await awaitAbortable(() => client.auth.getUser(token), signal, unreachable);
  if (verified.error || verified.data.user?.id !== owner) throw Error(unreachable);
  // SECURITY INVOKER RPC: joined spaces only, with private channel names already
  // filtered by caller RLS. Never fetch message bodies or synthesize DMs.
  const page = await readGroupDirectoryPage(client, owner, "Bearer " + token, { mode: "joined", query: "", after }, signal);
  const memberships = new Map(page.spaces.filter(space => page.joined.includes(space.id)).map(space => [space.id, space.name]));
  const rows = page.channels.flatMap(channel => {
    const groupName = memberships.get(channel.space_id);
    return groupName && groupAlertId(channel.id) ? [{ id: channel.id, name: channel.name, groupName }] : [];
  });
  return { rows, next: page.next };
}
