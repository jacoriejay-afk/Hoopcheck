import type { SupabaseClient } from "@supabase/supabase-js";

// Both clients remain default-off; a client flag never grants the database RPC.
// The candidate RPCs stay review-only until promotion and isolated acceptance
// land; only then may either flag be turned on.
export const nativePrivateStoryReactionsEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED === "true";
export const webPrivateStoryReactionsEnabled =
  process.env.NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED === "true";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = () => Error("Reactions aren’t available for this Story.");
const unconfirmed = () => Error("Reaction not confirmed. Retry.");
const safeToken = (v: unknown): v is string => typeof v === "string" && v.length <= 16384 && /^\S+$/.test(v);

// A reaction is not a message: it creates no HoopChat row, no contact request,
// no notification and no public count. Kinds are a closed set; 'check' is the
// HoopCheck-native reaction. The author only ever sees aggregate counts.
export const storyReactionKinds = ["check", "heart", "fire"] as const;
export type StoryReactionKind = (typeof storyReactionKinds)[number];
export type StoryReactionState = Readonly<Record<StoryReactionKind, boolean>>;
export type StoryReactionCounts = Readonly<Record<StoryReactionKind, number>>;
export type StoryReactionScope = { owner: string; author: string; story: string; expiresAt: string };
export type StoryReactionAuthorScope = { owner: string; story: string; expiresAt: string };

// Called only by the client/effect/event paths; never read a clock in render.
export function storyReactionScopeUnexpired(expiresAt: unknown): boolean {
  const expiry = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
  return Number.isFinite(expiry) && expiry > Date.now();
}
function checkExpiry(expiresAt: unknown): void {
  if (!storyReactionScopeUnexpired(expiresAt)) throw unavailable();
}
function checkViewerScope(scope: StoryReactionScope): void {
  if (![scope.owner, scope.author, scope.story].every(id => typeof id === "string" && UUID.test(id))
    || scope.owner === scope.author) throw unavailable();
  checkExpiry(scope.expiresAt);
}
function checkAuthorScope(scope: StoryReactionAuthorScope): void {
  if (![scope.owner, scope.story].every(id => typeof id === "string" && UUID.test(id))) throw unavailable();
  checkExpiry(scope.expiresAt);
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
  return { bearer: "Bearer " + token, confirm };
}

async function withReactionDeadline<T>(outer: AbortSignal, fn: (signal: AbortSignal) => Promise<T>) {
  if (outer.aborted) throw unconfirmed();
  const ctrl = new AbortController();
  const cancel = () => ctrl.abort();
  outer.addEventListener("abort", cancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([new Promise<never>((_, reject) => {
      ctrl.signal.addEventListener("abort", () => reject(unconfirmed()), { once: true });
      timer = setTimeout(cancel, 10000);
    }), Promise.resolve().then(() => fn(ctrl.signal))]);
  } finally {
    if (timer) clearTimeout(timer);
    outer.removeEventListener("abort", cancel);
    ctrl.abort();
  }
}

// The reaction functions live in the private schema; there is no public table
// access and no public-schema wrapper.
async function callReactionRpc(client: SupabaseClient, fn: string, args: Record<string, unknown>, bearer: string, signal: AbortSignal) {
  const result = await client.schema("private").rpc(fn, args)
    .setHeader("Authorization", bearer).setHeader("Cache-Control", "no-store").abortSignal(signal);
  return result as { data: unknown; error: unknown };
}

function parseViewerState(kind: StoryReactionKind, data: unknown): boolean {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw unavailable();
  const row = data as Record<string, unknown>;
  if (Object.keys(row).length !== 2 || row.reaction !== kind || typeof row.reacted !== "boolean") throw unavailable();
  return row.reacted;
}

// Aggregate counts only. Any extra key (for example a reactor identity list),
// unknown kind or non-count value makes the whole payload unusable.
function parseAuthorCounts(data: unknown): StoryReactionCounts {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw unavailable();
  const row = data as Record<string, unknown>;
  if (Object.keys(row).length !== 1 || !row.counts || typeof row.counts !== "object" || Array.isArray(row.counts))
    throw unavailable();
  const counts: Record<StoryReactionKind, number> = { check: 0, heart: 0, fire: 0 };
  for (const [kind, value] of Object.entries(row.counts as Record<string, unknown>)) {
    if (!(storyReactionKinds as readonly string[]).includes(kind)
      || typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw unavailable();
    counts[kind as StoryReactionKind] = value;
  }
  return counts;
}

export function privateStoryReactionsClient(client: SupabaseClient, platform: "web" | "native") {
  const enabled = platform === "web" ? webPrivateStoryReactionsEnabled : nativePrivateStoryReactionsEnabled;
  return {
    // The viewer passes its current Story projection (no arbitrary peer picker).
    // This reads only the caller's own reaction state; the RPC enforces story
    // visibility, the bilateral block boundary and expiry atomically.
    async state(input: StoryReactionScope, outer: AbortSignal): Promise<StoryReactionState | null> {
      if (!enabled) return null;
      const scope = { ...input };
      checkViewerScope(scope);
      return withReactionDeadline(outer, async signal => {
        const { bearer, confirm } = await signature(client, scope.owner, signal);
        const state = {} as Record<StoryReactionKind, boolean>;
        for (const kind of storyReactionKinds) {
          checkViewerScope(scope);
          const result = await callReactionRpc(client, "story_reaction_viewer",
            { p_post: scope.story, p_reaction: kind, p_set: null }, bearer, signal);
          await confirm();
          if (result.error) throw unavailable();
          state[kind] = parseViewerState(kind, result.data);
        }
        return state;
      });
    },
    // Idempotent set/clear of one kind. The returned echo must match the
    // requested state; a mismatch or transport error is unconfirmed, and the
    // same toggle can be retried safely because the write is idempotent.
    async set(input: StoryReactionScope, kind: StoryReactionKind, reacted: boolean, outer: AbortSignal): Promise<boolean> {
      if (!enabled) throw unavailable();
      const scope = { ...input };
      checkViewerScope(scope);
      if (!(storyReactionKinds as readonly string[]).includes(kind) || typeof reacted !== "boolean") throw unavailable();
      return withReactionDeadline(outer, async signal => {
        const { bearer, confirm } = await signature(client, scope.owner, signal);
        checkViewerScope(scope);
        const result = await callReactionRpc(client, "story_reaction_viewer",
          { p_post: scope.story, p_reaction: kind, p_set: reacted }, bearer, signal);
        await confirm();
        if (result.error) throw unconfirmed();
        const echoed = parseViewerState(kind, result.data);
        if (echoed !== reacted) throw unconfirmed();
        return echoed;
      });
    },
    // Author-only aggregate counts by kind for the author's own Story. The RPC
    // never returns reactor identities, and this client rejects any payload
    // that carries more than the counts object.
    async authorCounts(input: StoryReactionAuthorScope, outer: AbortSignal): Promise<StoryReactionCounts | null> {
      if (!enabled) return null;
      const scope = { ...input };
      checkAuthorScope(scope);
      return withReactionDeadline(outer, async signal => {
        const { bearer, confirm } = await signature(client, scope.owner, signal);
        checkAuthorScope(scope);
        const result = await callReactionRpc(client, "story_reaction_author_counts",
          { p_post: scope.story }, bearer, signal);
        await confirm();
        if (result.error) throw unavailable();
        return parseAuthorCounts(result.data);
      });
    },
  };
}
