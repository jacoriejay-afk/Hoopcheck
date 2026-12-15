import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// Only a validated, currently authorized moderator may hide approved videos.
const action = read("app/api/admin/reel-moderation/route.ts");
for (const marker of [
  'getUser(token)', 'is_current_user_admin_or_moderator',
  'hide_approved_reel_for_moderation', 'p_moderator_id: user.id',
  'p_support_ticket_id: ticketId', 'reason.trim().length < 25',
  'SUPABASE_SERVICE_ROLE_KEY'
]) assert.ok(action.includes(marker), "Missing Reel moderation control: " + marker);
assert.ok(!action.includes("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"));
assert.ok(!action.includes('.from("feed_posts").update('), "Post status must be transactional");

const migration = read("supabase/migrations/20261122235000_phase5_reel_moderation.sql");
for (const marker of [
  "create table if not exists public.reel_moderation_actions",
  "enable row level security",
  "security invoker",
  "set search_path = ''",
  "revoke all on public.reel_moderation_actions from public, anon, authenticated",
  "grant execute on function public.hide_approved_reel_for_moderation",
  "to service_role",
  "where f.id = p_reel_id and f.status = 'approved' and f.video_url is not null",
  "insert into public.reel_moderation_actions"
]) assert.ok(migration.includes(marker), "Missing SQL safeguard: " + marker);
assert.ok(!/security definer|grant execute.*authenticated/i.test(migration), "Privilege elevation not allowed");
assert.ok(!/alter table public\.profiles/i.test(migration), "Profile boundaries cannot change");

const queue = read("app/admin/safety-center/page.tsx");
for (const marker of [
  'is_current_user_admin_or_moderator', '.eq("category", "security")',
  'admin_update_support_ticket', '/api/admin/reel-moderation',
  'confirmed[ticket.id]', 'Scam', 'Private ticket'
]) assert.ok(queue.includes(marker), "Missing queue gate: " + marker);
assert.ok(!/\.insert\(\{[^}]*published|\.from\("scam_alert/i.test(queue), "No public scam accusations");

const viewer = read("app/reels/ReelsViewer.tsx");
for (const marker of ['reportReel=', 'user_blocks', 'hideCreator', 'blockCreator']) {
  assert.ok(viewer.includes(marker), "Reels must retain report, hide and block: " + marker);
}
assert.match(viewer, /supabase\.from\("user_blocks"\)\.insert\(/, "Web Reels blocking must use production INSERT-only RLS");
assert.doesNotMatch(viewer, /supabase\.from\("user_blocks"\)\.upsert\(/, "Do not require a forbidden UPDATE privilege");
assert.ok(viewer.includes('error.code !== "23505"') &&
  /\.eq\("blocker_id", viewerId\)\.eq\("blocked_id", authorId\)\.setHeader\("Authorization",\s*bearer\)\.maybeSingle\(\)/.test(viewer),
  "Duplicate Reel blocks must be verified through owner-scoped SELECT before success");
assert.match(viewer, /<ScopedReelsViewer\s+key=\{\(userId\s*\?\?\s*"signed-out"\)\s*\+\s*":"\s*\+\s*\(requested\s*\?\?\s*"catalog"\)\}\s+owner=\{userId\}\s+requested=\{requested\}/,
  "Reels must remount for any owner or requested post change; a deep link never carries prior playback state");
assert.match(viewer, /const posts=catalog\.posts\.filter\(post=>!hiddenPosts\.has\(post\.id\)&&!muted\.has\(post\.authorId\)\);[\s\S]*?setReels\(\[\.\.\.linkedReelOrder\(posts,requested\)\]\)/,
  "A deep link may reorder only verified and locally visible catalog rows");
// Eligibility and complete block/archival verification now belong to the
// owner-authenticated signed catalog endpoint, not a raw browser video query.
const signedCatalog=read("app/api/hoopreels/catalog/route.ts");
assert.match(viewer,/fetch\(requested \? "\/api\/hoopreels\/catalog\?post="\+encodeURIComponent\(requested\) : "\/api\/hoopreels\/catalog",\{headers:\{Authorization:bearer/,
  "Both exact and browse Reel requests must use the authenticated catalog endpoint");
assert.match(viewer,/parseNativeReelCatalog\(data,now,requested\)/,
  "Reject unrelated signed posts on an exact Reel link");
assert.match(viewer,/if\(await verifiedBearer\(id\)!==bearer\|\|!active\(\)\)return;/);
assert.match(viewer,/if \(await verifiedBearer\(viewerId\) !== bearer\) return;/);
assert.match(signedCatalog,/\.is\("expires_at", null\)\s*\.or\("post_kind.is.null,post_kind.neq.story"\)/);
assert.match(signedCatalog,/\.eq\("blocker_id", account.user.id\)\.limit\(501\)/);
assert.match(signedCatalog,/blocks\.data\.length > 500/);
assert.match(signedCatalog,/!blocked\.has\(post.author_id\) && !archived\.has\(post.id\)/);
assert.match(signedCatalog,/\(await readVisiblePosts\(\)\)\.filter/);
const gate = read("app/reels/page.tsx");
assert.ok(gate.includes('NEXT_PUBLIC_HOOPCHECK_REELS_ENABLED !== "true"'), "Do not bypass public Reels release gate");
assert.match(gate,/const selection=reelRouteSelection\(Array\.isArray\(post\)\?post:post===undefined\?\[\]:\[post\]\)/,
  "Verify the explicit Reel target before passing it into navigation or playback");
assert.match(gate,/if\(selection\.kind==="invalid"\) redirect\("\/feed"\);\s*const requested=selection\.kind==="post"\?selection\.id:null;/,
  "Invalid explicit targets must leave before entering the catalog or viewer");
assert.match(gate,/if \(process\.env\.NEXT_PUBLIC_HOOPCHECK_REELS_ENABLED !== "true"\) \{[\s\S]*?href=\{requested\?"\/feed#post-"\+requested:"\/feed"\}[\s\S]*?\n  \}\s*return <ReelsViewer requested=\{requested\} \/>/,
  "Held viewer may offer validated HoopFeed recovery, never mount a player until release is enabled");

const games = read("app/live-games/page.tsx");
for (const marker of [
  "getGameAvailability", "countryFocus", "leagueFocus",
  "discoveryShortcuts", "fixtureScheduleState", "formatViewerLocalTime", "scheduleRefreshMs"
]) assert.ok(games.includes(marker), "Missing schedule integrity: " + marker);
assert.doesNotMatch(games,/home_score|away_score|presenceCounts|last_score_at/,"Schedule-only cards must not request scores or presence");
const gameRooms=read("app/fan-live/page.tsx");
assert.match(gameRooms,/chatEnabled&&presenceCount!==null\?/,"Room presence comes from real observations for eligible viewers");
assert.ok(read("app/admin/directory/page.tsx").includes("/admin/safety-center"));
console.log("Phase 5 safety, privacy, Reels and Live Games invariants passed.");
