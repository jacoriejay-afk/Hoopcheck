import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

for(const [kind,table] of [["agents","agent_showcases"],["creators","creator_profiles"]]){
  const source=read("app/api/network/"+kind+"/route.ts");
  assert.match(source,new RegExp('\\.from\\("'+table+'"\\)'),kind+" uses only owner-opted showcases");
  assert.match(source,/\.eq\("is_published",true\)/);
  assert.match(source,/\.eq\("profiles\.moderation_status","normal"\)/);
  assert.doesNotMatch(source,/\.from\("profiles"\)/,kind+" must not pull private profile rows directly");
  assert.match(source,/SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(source,/Cache-Control/);
}
const agents=read("app/api/network/agents/route.ts");
assert.match(agents,/profiles!agent_showcases_profile_id_fkey!inner\(/,"agent showcase must join public owner profile, not reviewer");
assert.doesNotMatch(agents,/profiles!inner\(/,"public agent showcase join must be unambiguous");
assert.match(agents,/\.in\("profiles\.account_type",\["agent","scout"\]\)/);
// Verified identity is still the source fact, but a locked account must not
// reveal verification/agency metadata even when the showcase is opted in.
assert.match(agents,/identity_checked:\(!accountView\|\|accountView\.content_allowed\)&&p\.identity_verification_status==="verified"/);
const agentViewRecheck=agents.indexOf("if(recheckAccountView)accountView=await recheckAccountView();");
assert.ok(agentViewRecheck>=0&&agentViewRecheck<agents.indexOf("const people="),"recheck signed account visibility before serializing agent showcase details");
assert.match(agents,/country:accountView&&!accountView\.content_allowed\?null:row\.country/);
assert.match(agents,/display_name:row\.public_name/);
const creators=read("app/api/network/creators/route.ts");
assert.match(creators,/display_name:row\.public_name/);
assert.match(creators,/avatar_url:null/);
assert.doesNotMatch(creators,/profile_visibility/);

for(const path of ["app/api/network/creator-studio/route.ts","app/api/network/agent-studio/route.ts"]){
  const source=read(path);
  assert.match(source,/auth\.auth\.getUser\(token\)/,path+" revalidates bearer token");
  assert.match(source,/\.eq\("profile_id",user\.id\)/,path+" only reads its own row");
  assert.match(source,/profile_id:user\.id/,path+" writes owner id, not supplied id");
  assert.match(source,/typeof is_published!=="boolean"/,path+" validates publish opt-in");
  assert.match(source,/moderation_status/,path+" enforces live moderation");
  assert.match(source,/https:/,path+" validates HTTPS websites");
}
assert.match(read("app/api/network/agent-studio/route.ts"),/\["agent","scout"\]\.includes\(profile\.account_type\)/);

for(const path of ["app/agents/page.tsx","app/agents/[id]/page.tsx",
 "app/creators/page.tsx","app/creators/[id]/page.tsx","app/creator-studio/page.tsx","app/agent-studio/page.tsx"]){
  const component=read(path);
  assert.match(component,/\/api\/network\//,path+" uses scoped API");
  assert.doesNotMatch(component,/\.from\("profiles"\)|\.from\("creator_profiles"\)|\.from\("agent_showcases"\)/,
    path+" does not read or write protected tables directly");
}
const ddl=read("supabase/migrations/20261122230000_nextgen_creator_profiles.sql");
for(const table of ["creator_profiles","agent_showcases"]){
  assert.match(ddl,new RegExp('alter table public\\.'+table+' enable row level security'));
  assert.match(ddl,new RegExp('revoke all on public\\.'+table+' from anon, authenticated'));
  assert.match(ddl,new RegExp('grant select, insert, update, delete on public\\.'+table+' to service_role'));
}
assert.doesNotMatch(ddl,/alter table public\.profiles|grant select on public\.profiles|security definer/i);
for(const path of ["lib/directory/web-feature-catalog.ts","components/SiteHeader.tsx"]){
  assert.match(read(path),/\/agents/);
  assert.match(read(path),/\/creators/);
}

const agentReview=read("app/api/network/agent-reviews/route.ts");
assert.equal((agentReview.match(/profiles!agent_showcases_profile_id_fkey!inner\(/g)||[]).length,2,"review list and review update must each join the agent owner FK");
assert.doesNotMatch(agentReview,/profiles!inner\(/,"moderation agent lookup must be unambiguous");
assert.match(agentReview,/auth\.auth\.getUser\(token\)/);
assert.match(agentReview,/scoped\.rpc\("get_current_user_admin_role"\)/);
assert.match(agentReview,/user\.id===profile_id/);
assert.match(agentReview,/review_note\.trim\(\)\.length<30/);
assert.match(agentReview,/\.eq\("updated_at",expected_updated_at\)/);
assert.match(agentReview,/reviewed_by:user\.id/);
const agentEditor=read("app/api/network/agent-studio/route.ts");
assert.match(agentEditor,/publicIdentityChanged/);
assert.match(agentEditor,/review_status:"unreviewed"/);
assert.match(read("app/support/page.tsx"),/agentVerification/);
assert.match(read("app/admin/directory/page.tsx"),/admin\/agent-reviews/);
assert.match(read("app/agent-studio/page.tsx"),/Request a confidential professional review/);
// A publish checkbox edits a draft; it cannot claim a public link is live.
for (const [studio, collection, row, response] of [
  ["creator-studio", "creators", "creator", "result"],
  ["agent-studio", "agents", "showcase", "data"],
]) {
  const editor=read(`app/${studio}/page.tsx`);
  assert.ok(editor.includes(`setPubliclyVisible(payload.${row}?.is_published===true&&payload.profile.moderation_status==="normal")`),
    studio+": a server-loaded draft or moderated showcase must not get a public link");
  assert.match(editor,/setSaving\(true\);setPubliclyVisible\(false\)/);
  assert.ok(editor.includes(`setPubliclyVisible(${response}.publicly_visible===true)`),studio+": wait for confirmed visibility after save");
  assert.ok(editor.includes(`userId&&publiclyVisible&&<Link className="hc-network-ghost" href={"/${collection}/"`),
    studio+": public links require confirmed server visibility");
}

assert.match(agents,/professionally_reviewed:\(!accountView\|\|accountView\.content_allowed\)&&row\.review_status==="approved"&&Boolean\(row\.reviewed_at\)/);

console.log("NEXTGEN Phase 1: privacy, roles, opt-in and routing invariants passed.");
