import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {orderGroupsForRole,recommendedGroupIds} from "../../../lib/hoopgroups/discovery.ts";
const source=readFileSync(new URL("../components/HoopGroupsChannels.tsx",import.meta.url),"utf8");
test("report and block require membership, current message and verified fixed bearer",()=>{
  const auth=source.slice(source.indexOf("async function safetyToken()"),source.indexOf("async function report("));
  assert.match(auth,/await requireOnline\(\)/);
  assert.match(auth,/readWithDeadline\(\(\)=>supabase\.auth\.getSession\(\)\)/);
  assert.match(auth,/session\.data\.session\?\.user\.id!==userId/);
  assert.match(auth,/supabase\.auth\.getUser\(token\)/);
  assert.match(auth,/verified\.data\.user\?\.id!==userId/);
  for(const [start,end] of [["async function report(","async function block("],["async function block(","function actions("]]){
    const action=source.slice(source.indexOf(start),source.indexOf(end));
    assert.match(action,/!member/);
    assert.match(action,/!posts\.some\(post=>post\.id===item\.id\)/);
    assert.match(action,/const token=await safetyToken\(\)/);
    assert.match(action,/\.setHeader\("Authorization", "Bearer "\+token\)/);
    assert.match(action,/catch\(failure\)/);
    assert.match(action,/if\(mutationLocked.current\)return/);
    assert.match(action,/finally\{mutationLocked.current=false;setBusy\(false\);\}/);
  }
});

test("channel refresh is bounded, foreground scoped, session verified and preserves newer drafts",()=>{
  assert.match(source,/if\(!alive\|\|running\|\|!\(AppState\.currentState==="active"\|\|AppState\.currentState===null\)\)return/);
  assert.match(source,/if\(!alive\|\|controller\.signal\.aborted\|\|current!==token\)throw Error/);
  assert.match(source,/setInterval\(\(\)=>void loadPosts\(\),25000\)/);
  assert.match(source,/clearInterval\(refreshTimer\);appState\.remove\(\);activeController\?\.abort\(\)/);
  assert.match(source,/setDraftState\(current => current\?\.channelId === channel\.id && current\.value === draft \? null : current\)/);
  assert.match(source,/accessibilityLabel=\{ct\("refreshMessages"\)\}/);
  assert.match(source,/!postLoading&&!postError&&postSnapshot\?\.channelId===channel\.id/);
  assert.match(source,/\.order\("created_at",\{ascending:false\}\)\.order\("id",\{ascending:false\}\)\.limit\(100\)/);
});

test("refresh verifies membership and does not restore a stale blocked member snapshot",()=>{
  assert.match(source,/const membership=await read\(\(\)=>supabase\.from\("hoop_group_members"\)\.select\("space_id"\)\s*\.eq\("space_id",channel!\.space_id\)\.eq\("user_id",userId\)/);
  assert.match(source,/if\(membership\.data\?\.space_id!==channel!\.space_id\)\{\s*stopRealtime\(\);setJoined\(current=>current\.filter\(id=>id!==channel!\.space_id\)\);setPostSnapshot\(null\);setUnreadSnapshot\(null\);setDraftState\(null\);setReplySnapshot\(null\);pendingSend\.current=null;[\s\S]*?return;/);
  assert.match(source,/if\(state==="active"\)\{if\(running\)resumePending=true;else void loadPosts\(\);\}/);
  assert.match(source,/if\(resumePending\)\{resumePending=false;void loadPosts\(\);\}/);
  assert.match(source,/async function block\(item:Post\)[\s\S]*?setPostRefresh\(value=>value\+1\)/);
});

test("group catalog and linked discussions cannot cross replacement of a verified token",()=>{
 const auth=source.slice(source.indexOf("async function safetyToken()"),source.indexOf("useFocusEffect",source.indexOf("async function safetyToken()")));
 assert.match(auth,/latest\.data\.session\.access_token!==token/);
 const start=source.indexOf("const shouldOpenDiscussion=Boolean((groupAlertsEnabled||fromChat||");
 assert.ok(start>=0,"linked discussions resolve only from authorized hints");
 const link=source.slice(start,source.indexOf("setSpaces(spaces)",start));
 assert.match(link,/\(groupAlertsEnabled\|\|fromChat\|\|\(commentActionsEnabled&&commentHint&&commentParent\)\)&&discussionHint/);
 assert.match(link,/shouldOpenDiscussion&&discussionHint\?resolveGroupChannelLink\(supabase,userId,discussionHint,header,controller\.signal\)[\s\S]*?const current=await safetyToken\(\);[\s\S]*?current!==token[\s\S]*?setChannelId\(linked\.channel\.id\)/);
});

test("native HoopGroups uses shared role discovery for plural community categories",()=>{
  assert.match(source,/import \{ orderGroupsForRole, recommendedGroupIds \} from "\.\.\/\.\.\/\.\.\/lib\/hoopgroups\/discovery"/);
  assert.match(source,/orderGroupsForRole\(spaces,role\)/);
  const groups=["agents","coaches","fans","players","global"].map(category=>({id:category,category,name:category,owner_id:null}));
  for(const [role,category] of [["player","players"],["coach","coaches"],["fan","fans"],["agent","agents"],["scout","agents"]]){
    assert.equal(orderGroupsForRole(groups,role)[0].category,category);
  }
  assert.deepEqual(orderGroupsForRole(groups,"unknown"),[...groups].sort((a,b)=>a.name.localeCompare(b.name)));
  assert.equal(groups[0].category,"agents");
});

test("native role recommendations exclude owned and joined groups and preserve server directory mode",()=>{
  const groups=[
    {id:"a",category:"players",name:"Eligible",owner_id:"other"},
    {id:"b",category:"players",name:"Mine",owner_id:"viewer"},
    {id:"c",category:"players",name:"Joined",owner_id:"other"},
    {id:"d",category:"coaches",name:"Wrong role",owner_id:"other"},
  ];
  assert.deepEqual([...recommendedGroupIds(groups,"player","viewer",["c"])],["a"]);
  assert.equal(recommendedGroupIds(groups,"unknown","viewer",[]).size,0);
  assert.match(source,/recommendedGroupIds\(spaces,role,userId,joined\)/);
  assert.match(source,/filter==="recommended" && !recommendations\.has\(space\.id\)/);
  assert.match(source,/current\.mode=mode==="discover"\?"all":mode/);
  assert.match(source,/mode:"discover"\|"recommended"\|"joined"\|"mine"=filter/);
});

test("Metro watches the narrow shared discovery directory",()=>{
 const metro=readFileSync(new URL("../metro.config.js",import.meta.url),"utf8");
 assert.match(metro,/path\.resolve\(__dirname, "\.\.\/\.\.\/lib\/hoopgroups"\)/);
});

test("foreground channel reads settle even when the upstream request ignores cancellation",()=>{
 assert.match(source,/awaitAbortable\(task,controller\.signal,"Channel read canceled"\)/);
 assert.match(source,/const token=await read\(\(\)=>safetyToken\(\)\)/);
 assert.match(source,/const current=await read\(\(\)=>safetyToken\(\)\)/);
 assert.match(source,/refreshAfterCancel=controller\.signal\.aborted&&resumePending/);
});
