import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Members can discover, create and join user-owned communities without opening team fan groups",()=>{
  const page=read("app/hoopgroups/page.tsx");
  const manager=read("components/HoopGroupsManage.tsx");
  assert.match(page,/HoopGroupsManage/);
  assert.match(page,/discoverFilter/);
  assert.match(page,/discoverQuery/);
  assert.match(page,/async function join\(\)/);
  assert.match(page,/async function leave\(\)/);
  assert.match(page,/onCreated=\{async created/);
  assert.match(manager,/\.from\("hoop_group_spaces"\)/);
  assert.match(manager,/\.insert\(\{slug,name:cleanName/);
  assert.match(manager,/\.eq\("owner_id",initialUser\)/);
  assert.match(manager,/\.from\("hoop_group_channels"\)/);
  assert.match(manager,/channels\.length>=12/);
  assert.match(page,/NEXT_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED/);
  assert.doesNotMatch(page,/href="\/team-hub\/groups"/, "Independent communities must not display official Fan Groups");
  assert.match(page,/DISCUSSION TOPICS/);
});
test("Group and channel ownership requires database row policies and column-specific grants",()=>{
  const v1=read("supabase/candidates/hoopgroups_channels_v1_review_only.sql");
  const sql=read("supabase/candidates/hoopgroups_owner_spaces_v2_review_only.sql");
  assert.match(v1,/hoop_group_posts_insert_pending/);
  assert.match(sql,/hoop_group_spaces_create_owned/);
  assert.match(sql,/hoop_group_spaces_edit_owned/);
  assert.match(sql,/hoop_group_channels_create_owned/);
  assert.match(sql,/hoop_group_channels_rename_owned/);
  assert.match(sql,/owner_id = \(select auth\.uid\(\)\)/);
  assert.match(sql,/count\(\*\).*public\.hoop_group_spaces/s);
  assert.match(sql,/count\(\*\).*public\.hoop_group_channels/s);
  assert.match(sql,/grant update\(name,description,accent_color,icon_key\)/);
  assert.match(sql,/grant update\(name\) on public\.hoop_group_channels/);
  assert.doesNotMatch(sql,/grant update\([^)]*(?:owner_id|space_id|slug)/);
  assert.match(sql,/create trigger hoop_group_spaces_defaults_insert/);
  assert.match(sql,/security invoker set search_path = ''/);
  assert.doesNotMatch(sql,/\b(?:alter|update|delete from|drop|truncate|insert into)\s+(?:table\s+)?(?:public\.)?team_fan_groups\b/i);
});
test("Chat preferences are account and server scoped, not shared across identities",()=>{
  const prefs=read("components/HoopGroupsChatSettings.tsx");
  const page=read("app/hoopgroups/page.tsx");
  const css=read("app/hoopgroups/hoopgroups.css");
  assert.match(prefs,/"hc-hoopgroups-chat-v1:"\+userId\+":"\+spaceId/);
  assert.match(prefs,/localStorage\.setItem/);
  for(const key of ["density","style","scale"]) assert.match(prefs,new RegExp(key));
  assert.match(page,/chatPrefs\.density/);
  assert.match(page,/chatPrefs\.style/);
  assert.match(page,/chatPrefs\.scale/);
  assert.match(css,/\.hc-hoopgroups-chat\.is-compact/);
  assert.match(css,/\.hc-hoopgroups-chat\.is-plain/);
  assert.match(css,/\.hc-hoopgroups-chat\.is-large/);
  assert.match(page,/window\.setInterval/);
});
test("Invites require login and preserve the selected server slug",()=>{
  const page=read("app/hoopgroups/page.tsx");
  assert.match(page,/Copy invite/);
  assert.match(page,/get\("group"\)/);
  assert.match(page,/encodeURIComponent\(returnTo\)/);
});

test("Community owner moderation never exposes service keys or grants client UPDATE",()=>{
  const page=read("app/hoopgroups/page.tsx");
  const owner=read("components/HoopGroupsOwnerModeration.tsx");
  const route=read("app/api/hoopgroups/moderate/route.ts");
  const sql=read("supabase/candidates/hoopgroups_owner_spaces_v2_review_only.sql");
  assert.match(page,/HoopGroupsOwnerModeration/);
  const verification=read("lib/verified-scope.ts");
  const transport=read("apps/mobile/src/native/groupModeration.ts");
  assert.match(owner,/await bound\(\(\)=>verified\(\)\)/);
  assert.match(owner,/scope\.owner!==userId/);
  assert.match(owner,/await bound\(\(\)=>assertCurrentScope\(scope\)\)/);
  assert.match(verification,/supabase\.auth\.getSession/);
  assert.match(verification,/supabase\.auth\.getUser\(token\)/);
  assert.match(transport,/Authorization:"Bearer "\+token/);
  assert.match(transport,/url\.searchParams\.set\("spaceId",spaceId\)/);
  assert.match(transport,/response\.redirected\|\|response\.url!==expected/);
  assert.match(route,/authenticateModerationRequest/);
  assert.match(route,/HOOPGROUPS_CHANNELS_SERVER_ENABLED/);
  assert.match(route,/ownerChannels\(db,auth\.user\.id,spaceId\)/);
  assert.match(route,/spaceId\?owned\.eq\("id",spaceId\):owned/);
  assert.match(route,/data\[0\]\?\.id!==id\|\|data\[0\]\?\.moderation_status!==status/);
  assert.match(route,/channels\.some\(channel=>channel\.id===post\.channel_id\)/);
  assert.match(route,/p_actor_id:auth\.user\.id/);
  assert.match(route,/moderate_hoop_group_post/);
  assert.match(sql,/join public\.hoop_group_spaces s on s\.id=c\.space_id/);
  assert.match(sql,/s\.owner_id=p_actor_id/);
  assert.match(sql,/revoke all on function public\.moderate_hoop_group_post/);
  assert.match(sql,/grant execute on function public\.moderate_hoop_group_post\(uuid,uuid,text\) to service_role/);
  assert.doesNotMatch(owner,/SUPABASE_SERVICE_ROLE_KEY|service_role/);
  assert.doesNotMatch(page,/SUPABASE_SERVICE_ROLE_KEY/);
});

test("role-based discovery matches real group categories and excludes already joined or owned groups", async()=>{
  const code=ts.transpileModule(read("lib/hoopgroups/discovery.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const {groupCategoryForRole,orderGroupsForRole,recommendedGroupIds}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
  for(const [role,category] of [["player","players"],["fan","fans"],["coach","coaches"],["agent","agents"],["scout","agents"],["manager",null],["",null]]) assert.equal(groupCategoryForRole(role),category);
  const group=(id,category,owner_id=null)=>({id,category,owner_id,name:id});
  const groups=[group("a","global"),group("z","fans"),group("c","fans","viewer"),group("b","fans"),group("d","coaches")];
  assert.deepEqual(orderGroupsForRole(groups,"fan").map(g=>g.id),["b","c","z","a","d"]);
  assert.deepEqual(groups.map(g=>g.id),["a","z","c","b","d"],"sort must not mutate viewer results");
  assert.deepEqual([...recommendedGroupIds(groups,"fan","viewer",["b"])],["z"]);
  assert.deepEqual([...recommendedGroupIds(groups,"fan","",[])],[]);
  assert.deepEqual([...recommendedGroupIds(groups,"manager","viewer",[])],[]);
  assert.deepEqual([...recommendedGroupIds([],"fan","viewer",[])],[]);
  const page=read("app/hoopgroups/page.tsx");
  assert.match(page,/ready && userId && backendReady/);
  assert.match(page,/recommendedGroupIds\(spaces, accountRole, userId, memberships\)/);
  assert.match(page,/discoverFilter==="recommended" && !recommendations.has\(space.id\)/);
  assert.match(page,/setDiscoverQuery\(""\); setDiscoverFilter\("all"\)/);
  assert.match(page,/not popularity rankings/);
});

test("Individual group routes keep discovery separate and never fall back to another group",()=>{
 const page=read("app/hoopgroups/page.tsx");
 assert.match(read("app/hoopgroups/[slug]/page.tsx"),/export \{ default \} from "\.\.\/page"/);
 assert.ok(page.includes('const showDirectory=!isGroupPage&&!selected'));
 assert.ok(page.includes('requestedSlug!==null&&item.slug===requestedSlug'));
 assert.doesNotMatch(page,/visibleSpaces\[0\]/);
 assert.match(page,/href=\{groupPath\(space.slug\)\}/);
 assert.match(page,/selected&&<div className="hc-hoopgroups-shell hc-group-page-shell"/);
 assert.match(page,/groupChannelScope\(userId,channel\?\.id,joined&&backendReady&&ready\)/);
 assert.match(page,/Group unavailable/);
});


test("Group catalog uses one verified bearer and checks it before publishing results",()=>{
 const page=read("app/hoopgroups/page.tsx");
 const load=page.slice(page.indexOf("const load = useCallback"),page.indexOf("}, [sessionRevision,requestedSlug,isGroupPage])"));
 assert.match(load,/const header = await withHoopChatDeadline\(signal=>verifiedHeader\(user.id,signal\)\)/);
 for(const table of ["profiles","hoop_group_spaces","hoop_group_channels","hoop_group_members"]){
  const line=load.split("\n").find(value=>value.includes('.from("'+table+'")'));
  assert.ok(line?.includes('.setHeader("Authorization",header).abortSignal(signal)'),table+" must use the initial bearer");
 }
 assert.ok(load.includes('if(await verifiedHeader(user.id,signal)!==header)throw Error("Account changed.");'));
 assert.ok(load.includes('if(await withHoopChatDeadline(signal=>verifiedHeader(user.id,signal))!==header||generation!==loadGeneration.current)throw Error("Account changed.");'));
 assert.ok(load.indexOf("setBackendReady(true)")>load.lastIndexOf('throw Error("Account changed.")'));
});

test("group directory preserves private creation and invitation inbox and distinguishes outages from disabled rollout",()=>{
 const page=read("app/hoopgroups/page.tsx");
 assert.match(page,/privateAccessEnabled&&\(showDirectory\|\|selected\|\|invitationHint\)&&<HoopGroupsAccessPanel/);
 assert.match(page,/ready && !enabled \?/);
 assert.match(page,/Could not connect to HoopGroups/);
 assert.match(page,/onClick=\{retryCatalog\}>Retry communities/);
 assert.match(page,/onChanged=\{retryCatalog\}/);
});

test("web group owner mutations pin verified session, abort on route changes and validate receipts",()=>{
 const manager=read("components/HoopGroupsManage.tsx");
 assert.match(manager,/request\.current\?\.abort\(\)/);
 assert.match(manager,/if\(busy \|\| request\.current \|\| !userId\) return/);
 assert.match(manager,/supabase\.auth\.getUser\(token\)/);
 assert.match(manager,/latest\.data\.session\?\.access_token!==token/);
 assert.equal((manager.match(/\.setHeader\("Authorization",header\)\.abortSignal\(signal\)/g)||[]).length,4);
 assert.match(manager,/data\.owner_id!==initialUser\|\|data\.slug!==slug/);
 assert.match(manager,/data\.id!==selected\.id\|\|data\.owner_id!==initialUser/);
 assert.match(manager,/data\.space_id!==selected\.id\|\|data\.slug!==slug/);
 assert.match(manager,/data\.id!==channel\.id/);
});
