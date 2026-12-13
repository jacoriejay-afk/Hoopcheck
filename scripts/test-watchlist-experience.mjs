import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const read = (p) => readFileSync(new URL(".." + p, import.meta.url), "utf8");
const load = async (p) => import("data:text/javascript;base64," + Buffer.from(ts.transpileModule(read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64"));
const list = await load("/lib/watchlist-list.ts");
const route = read("/app/api/watchlist/route.ts");
const page = read("/app/watchlist/page.tsx");
const scope = read("/lib/verified-scope.ts");

test("target type maps to its directory table and page path", () => {
  assert.equal(list.isWatchlistTargetType("team"), true);
  assert.equal(list.isWatchlistTargetType("coach"), true);
  assert.equal(list.isWatchlistTargetType("league"), true);
  assert.equal(list.isWatchlistTargetType("player"), false);
  assert.equal(list.isWatchlistTargetType(""), false);
  assert.equal(list.watchlistTargetTable("team"), "teams");
  assert.equal(list.watchlistTargetTable("coach"), "coaches");
  assert.equal(list.watchlistTargetTable("league"), "leagues");
  assert.equal(list.watchlistTargetPath("team", "t-1"), "/teams/t-1");
  assert.equal(list.watchlistTargetPath("coach", "c-1"), "/coaches/c-1");
  assert.equal(list.watchlistTargetPath("league", "l-1"), "/leagues/l-1");
});

test("row parser keeps valid rows and rejects the rest", () => {
  const row = list.parseWatchlistListRow({ id: "w-1", target_type: "team", target_id: "t-1", notify: true, follow: true, created_at: "2026-01-01T00:00:00.000Z", alert_reviews: true });
  assert.equal(row?.id, "w-1");
  assert.equal(row?.targetType, "team");
  assert.equal(row?.alerts.alert_reviews, true);
  assert.equal(row?.alerts.alert_ratings, false);
  assert.equal(row?.notify, true);
  assert.equal(list.parseWatchlistListRow({ id: "w-2", target_type: "player", target_id: "p-1" }), null);
  assert.equal(list.parseWatchlistListRow({ target_type: "team", target_id: "t-1" }), null);
  assert.equal(list.parseWatchlistListRow(null), null);
  assert.equal(list.isWatchlistAlertKey("alert_trust_score"), true);
  assert.equal(list.isWatchlistAlertKey("notify"), false);
});

test("watchlist route is pinned to the caller and uses no service role", () => {
  assert.ok(route.includes(`from("user_watchlists")`));
  assert.ok(route.includes("auth.getUser"));
  assert.ok(route.includes(`.eq("user_id", auth.userId)`));
  assert.ok(route.includes(`.order("created_at"`));
  assert.ok(route.includes("watchlistTargetTable"));
  assert.equal(route.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.equal(route.includes("service_role"), false);
  assert.ok(route.includes("Sign in required."));
  assert.ok(route.includes("Watchlist service is not configured."));
});

test("watchlist page lists entries, reuses WatchButton and removes", () => {
  assert.ok(page.includes("/api/watchlist"));
  assert.ok(page.includes("WatchButton"));
  assert.ok(page.includes("targetType={entry.targetType}"));
  assert.ok(page.includes("targetId={entry.targetId}"));
  assert.ok(page.includes("targetName={entry.targetName"));
  assert.ok(page.includes("watchlistTargetPath"));
  assert.ok(page.includes("Remove"));
  assert.ok(page.includes("Your watchlist is empty"));
  assert.equal(page.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
});

test("verified scope confirms the account before trusting a token", () => {
  assert.ok(scope.includes("auth.getSession"));
  assert.ok(scope.includes("auth.getUser"));
  assert.ok(scope.includes("Account verification failed"));
  assert.ok(scope.includes(`"Bearer "`));
});

test("private list and removal require fresh session and no cache",()=>{assert.match(page,/VerifiedAccountBoundary/);assert.match(page,/await assertCurrentScope\(scope\)/);assert.match(page,/result\?\.deleted!==true/);assert.match(route,/Cache-Control":"private, no-store"/);assert.match(scope,/assertCurrentScope/);});

test("native follow route validates target, owner and preserves preferences",()=>{
 const post=route.slice(route.indexOf("export async function POST"),route.indexOf("export async function PATCH"));
 assert.match(post,/userClient\(request\)/);assert.match(post,/isWatchlistTargetType\(targetType\)/);assert.match(post,/eq\("active",true\)/);
 assert.match(post,/update\(\{follow:true\}\)/);assert.match(post,/eq\("user_id", auth.userId\)/);assert.match(post,/user_id:auth.userId/);
 assert.match(post,/!entry\.follow/);
});

test("women's team watchlist links resolve to the verified canonical side",()=>{
 assert.equal(list.watchlistTargetPath("team","t-1","womens"),"/womens/t-1");
 assert.match(route,/from\("womens_teams"\).*eq\("active",true\)/);
 assert.match(route,/targetSide:side/);
 assert.match(page,/watchlistTargetPath\(entry.targetType, entry.targetId,entry.targetSide\)/);
});

test("watchlist preserves actual mute state without inventing unsupported fields",()=>{
 const base={id:"w-1",target_type:"team",target_id:"t-1"};
 assert.equal(list.parseWatchlistListRow({...base,muted:true})?.muted,true);
 assert.equal(list.parseWatchlistListRow({...base,muted:false})?.muted,false);
 assert.equal(list.parseWatchlistListRow(base)?.muted,undefined);
 assert.match(route,/key==="muted"/);
});

test("owned watchlist receipts reject foreign identity and unsupported schema shape",()=>{
 const owner="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222";
 const row={id,user_id:owner,target_type:"team",target_id:id,created_at:"2026-12-11T00:00:00Z",notify:false,follow:true,alert_reviews:false,alert_ratings:false,alert_updates:false};
 assert.deepEqual(list.parseOwnedWatchlistListRow(row,owner,"base",false).supportedAlerts,["alert_reviews","alert_ratings","alert_updates"]);
 assert.equal(list.parseOwnedWatchlistListRow(row,id,"base",false),null);
 assert.equal(list.parseOwnedWatchlistListRow(row,owner,"advanced",true),null);
 assert.equal(list.parseOwnedWatchlistListRow({...row,notify:null},owner,"base",false),null);
 const full={...row,alert_trust_score:false,alert_roster_spots:true,alert_pay_warning:false,muted:true};
 assert.equal(list.parseOwnedWatchlistListRow(full,owner,"advanced",false).supportedAlerts.includes("alert_roster_spots"),false);
 assert.equal(list.parseOwnedWatchlistListRow(full,owner,"advanced",true).alerts.alert_roster_spots,true);
});
test("preference changes preserve unrelated options and recompute only baseline notify",()=>{
 const old={follow:true,notify:false,alert_reviews:false,alert_ratings:false,alert_updates:false,alert_trust_score:false,alert_roster_spots:false,alert_pay_warning:true,muted:true};
 const allowed=list.watchlistSupportedAlerts("advanced","team",true);
 const patch=list.watchlistPreferencePatch(old,"alert_reviews",true,allowed,true);
 assert.deepEqual(patch,{alert_reviews:true,notify:true});
 assert.deepEqual(list.watchlistPreferencePatch(old,"muted",false,allowed,true),{muted:false});
 assert.equal(list.watchlistPreferencePatch(old,"alert_pay_warning",false,list.watchlistSupportedAlerts("base","team",false),false),null);
 assert.equal(list.watchlistPreferencePatch({...old,follow:false},"alert_reviews",true,allowed,true),null);
 assert.equal(list.confirmedOwnedWatchlistMutation(old,{...old,...patch},patch,"advanced"),true);
 assert.equal(list.confirmedOwnedWatchlistMutation(old,{...old,...patch,muted:false},patch,"advanced"),false);
 assert.match(route,/result.error\?\.code!=="42703"/);
 assert.match(route,/query=query.eq\(field,previous\[field\]\)/);
});

 test("follow mutation uses only the validated owned entry identifier",()=>{
  const post=route.slice(route.indexOf("export async function POST"),route.indexOf("export async function PATCH"));
  assert.match(post,/const existingEntry=parseOwnedWatchlistListRow\(existing\.data,auth\.userId,schema,advancedEnabled\(\)\)/);
  assert.match(post,/existingEntry\.targetType!==targetType\|\|existingEntry\.targetId!==targetId/);
  assert.match(post,/\.eq\("id",existingEntry\.id\)/);
  assert.doesNotMatch(post,/existing\.data\.id/);
 });
