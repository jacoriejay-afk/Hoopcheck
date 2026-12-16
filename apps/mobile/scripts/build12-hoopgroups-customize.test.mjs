import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("owner customization uses only the existing permitted database fields and choices",()=>{
  const groups=read("../components/HoopGroupsChannels.tsx");
  for(const value of ["orange","blue","purple","green","pink","gold"]){
    assert.ok(groups.includes(value+':"')||groups.includes(value+': "'),"Allowed existing accent: "+value);
  }
  for(const value of ["basketball","flame","globe","star","trophy","users"])assert.match(groups,new RegExp(value+':"'));
  assert.match(groups,/\.update\(\{name,description,accent_color:editColor,icon_key:editIcon\}\)/);
  assert.match(groups,/\.eq\("id",id\)\.eq\("owner_id",userId\)/);
  assert.match(groups,/data\.owner_id!==userId/);
  assert.match(groups,/if\(!selected \|\| !managing \|\| !userId \|\| selected\.owner_id!==userId/);
  assert.match(groups,/selected\?\.owner_id===userId\?<Pressable/);
  assert.match(groups,/const managing=editing&&editingGroupId===selected\?\.id/);
  assert.match(groups,/name\.length<3 \|\| name\.length>80 \|\| description\.length>300/);
  assert.match(groups,/setSpaces\(current=>current\.map\(space=>space\.id===id\?data as Space:space\)\)/);
});

test("new owner appearance controls do not bypass the independent HoopGroups rollout",()=>{
  const route=read("../app/hoopgroups.tsx");
  const groups=read("../components/HoopGroupsChannels.tsx");
  assert.match(route,/EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true"/);
  assert.match(route, /enabled \? <HoopGroupsChannels inviteSlug=\{inviteSlug\} invitationHint=\{groupAlertId\(invitation\)\} discussionHint=\{chatDiscussionHint \?\? groupAlertId\(channel\)\} commentParent=\{groupAlertId\(params\.parent\)\} commentHint=\{groupAlertId\(params\.comment\)\} fromChat=\{Boolean\(chatDiscussionHint\)\}\s+header=\{/);
  const send=read("../src/native/hoopGroupsSend.ts");
  assert.match(groups,/submitGroupSend\(supabase, message, "Bearer " \+ token, abort.signal\)/);
  assert.match(send,/moderation_status:"pending"/);
  assert.match(groups,/hoop_group_reports/);
  assert.match(groups,/hoop_group_blocks/);
  assert.doesNotMatch(route,/Browse official Team Fan Groups/);
});

test("group visuals come from approved fixed choices, not unmoderated image URLs",()=>{
  const groups=read("../components/HoopGroupsChannels.tsx");
  assert.match(groups,/emblem\(space\.icon_key\)/);
  assert.match(groups,/accent\(selected\?\.accent_color\|\|"orange"\)/);
  assert.match(groups,/accessibilityRole="radio"/);
  assert.match(groups,/managing\?"Close group settings":"Manage group appearance"/);
  assert.doesNotMatch(groups,/upload.*banner|banner_url|cover_url/i);
});

test("group read and mutation requests pin the verified caller token and serialize writes",()=>{
 const groups=read("../components/HoopGroupsChannels.tsx");
 const catalog=groups.slice(groups.indexOf("async function load()"),groups.indexOf("void load();"));
 assert.match(catalog,/const token=await safetyToken\(\)/);assert.equal((catalog.match(/setHeader\("Authorization",header\)/g)||[]).length,3);
 assert.match(catalog,/current!==token/);assert.match(catalog,/controller.signal.aborted/);
 for(const name of ["join","createGroup","saveGroup","leaveGroup","createChannel","send","report","block"]){
  const start=groups.indexOf("async function "+name+"(");const end=groups.indexOf("\n  }",start);const body=groups.slice(start,end);
  if (name === "send") {
   assert.match(body, /mutationLocked.current\) return;[\s\S]*?mutationLocked.current = true/);
   assert.match(body, /await outbox.save\(message\);[\s\S]*?deliverQueued\(message/);
   assert.match(body, /submitGroupSend\(supabase, message, "Bearer " \+ token, abort.signal\)/);
   assert.match(body, /finally \{[\s\S]*?mutationLocked.current = false/);
   const delivery = groups.slice(groups.indexOf("const deliverQueued"), groups.indexOf("  useFocusEffect", groups.indexOf("const deliverQueued")));
   assert.match(delivery, /const token = await safetyToken\(\);[\s\S]*?\.setHeader\("Authorization", bearer\)\.abortSignal\(signal\)/);
   assert.match(delivery, /membership.data\?\.space_id !== spaceId[\s\S]*?submitGroupSend\(supabase, message, bearer, signal\)/);
   const helper = read("../src/native/hoopGroupsSend.ts");
   assert.equal((helper.match(/setHeader\("Authorization",bearer\)\.abortSignal\(signal\)/g) || []).length, 2);
   continue;
  }
  assert.match(body,/if\(mutationLocked.current\)return/);
  if(name==="join"||name==="leaveGroup"){
    assert.match(body,/setGroupMembership\(supabase,userId,/);
    const helper=read("../src/native/groupMembership.ts");
    assert.match(helper,/client\.auth\.getUser\(token\)/);
    assert.match(helper,/latest\.data\.session\.access_token!==token/);
    assert.match(helper,/setHeader\("Authorization",header\)\.abortSignal\(signal\)/);
    assert.match(helper,/await verify\(\);[\s\S]*?return \{spaceId,joined:join\}/);
  }else if(["createGroup","saveGroup","createChannel"].includes(name)){
    assert.match(body,/runGroupWrite\(\(token,signal\)=>supabase\.from/);
    assert.match(body,/setHeader\("Authorization",\s*"Bearer "\+token\)/);
    assert.match(body,/\.abortSignal\(signal\)\.single\(\)/);
    assert.match(groups,/confirmGroupMutation\(safetyToken,write,controller\)/);
  }else{
    assert.match(body,/const token=await safetyToken\(\)/);assert.match(body,/setHeader\("Authorization",\s*"Bearer "\+token\)/);
  }
  assert.match(body,/finally\{[^}]{0,320}mutationLocked\.current=false/);
 }
 assert.doesNotMatch(groups,/service_role/);
});

test("native group pages use a distinct route and fail closed instead of opening the first group",()=>{
 const groups=read("../components/HoopGroupsChannels.tsx");
 assert.match(read("../app/hoopgroups/[slug].tsx"),/export \{ default \} from "\.\.\/hoopgroups"/);
 assert.ok(groups.includes('const showDirectory=!inviteSlug&&!discussionHint&&!selected'));
 assert.ok(groups.includes('spaces.find(item=>item.slug===inviteSlug)'));
 assert.doesNotMatch(groups,/filtered\[0\]/);
 assert.match(groups,/router\.push\(\{pathname:"\/hoopgroups\/\[slug\]",params:\{slug:space\.slug\}\}\)/);
 assert.match(groups,/Group unavailable/);
 assert.match(groups,/const member=Boolean\(selected&&joined\.includes\(selected\.id\)\)/);
});

test("page boundaries remount scoped group state and preserve private invitation discovery",()=>{
 const groups=read("../components/HoopGroupsChannels.tsx");
 assert.ok(groups.includes('key={JSON.stringify([userId,privateAccessEnabled&&(offline||!verifiedId),inviteSlug,discussionHint,invitationHint,fromChat,commentParent,commentHint])}'));
 assert.match(groups,/privateAccessEnabled&&!offline&&userId&&\(showDirectory\|\|selected\|\|invitationHint\)\?<GroupAccessPanel/);
 assert.match(groups,/Retry communities/);
});
