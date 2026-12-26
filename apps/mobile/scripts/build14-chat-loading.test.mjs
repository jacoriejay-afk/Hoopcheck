import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
test("HoopChat starts with inbox and requires explicit, mode-scoped thread selection", () => {
  const chat = read("../app/messages.tsx");
  assert.match(chat, /const \[openedId, setOpenedId\] = useState\(""\)/);
  assert.match(chat, /selected\.id === openedId && openedMode === mode/);
  assert.match(chat, /!opened&&\(visibleThreads\.length>0\|\|serverInboxEnabled\|\|effectiveFilter==="groups"\)/);
  assert.match(chat, /if\(linkKey&&consumedLink\.current!==linkKey\)/);
  assert.match(chat, /const linked=result\.rows\.find\(row=>row\.id===threadHint&&row\.status==="accepted"\)/);
  assert.match(chat, /opened&&selected/);
  assert.match(chat, /accessibilityLabel=\{words.back\}/);
  assert.doesNotMatch(chat, /<ScrollView horizontal/);
  assert.match(chat, /selected\.status!=="accepted" \|\| !opened/);
  assert.match(chat, /selected\.status!=="pending" \|\| !opened/);
  assert.match(chat, /actionGeneration!==generation\.current \|\| !focused\.current/);
  assert.match(chat, /setUserId\(""\); setSelectedId\(""\); setOpenedId\(""\)/);
  assert.match(chat, /const draftThread = opened && selected\?\.status === "accepted" \? selected\.id : ""/);
  assert.match(chat, /useNativeDraft\(\x60contact:chat:\$\{draftThread\}\x60, draftThread \? userId : undefined\)/);
  assert.match(chat, /onBlocked=\{\(\)=>\{historyRequest\.current\+\+;setOpenedId\(""\);setDraft\(""\)/);
  const drafts = read("../src/native/drafts.tsx");
  assert.match(drafts, /onAuthStateChange\(\(_event, session\) => store\.switchUser\(session\?\.user\.id \?\? null\)\)/);
  assert.match(drafts, /store\.switchUser\(null\)/);
  const store = read("../src/native/draftStore.ts");
  assert.match(store, /generation\+\+;owner=next;values=new Map\(\);touched=new Set\(\);hydrating=false;notify\(\)/);
  assert.match(store, /userId&&userId===owner\?values\.get\(key\)\|\|"":""/);
});
test("Home sections have bounded waits and preserve caller identity checks", () => {
  const home = read("../components/HomeCourtside.tsx");
  assert.match(home, /readHome\(\(\) => supabase\.auth\.getSession\(\), 5000\)/);
  assert.match(home, /async function loadSection/); assert.match(home, /loadSection\("teams"/); assert.match(home, /loadSection\("games"/); assert.match(home, /loadSection\("posts"/);
  assert.match(home, /readHome\(signal => readBasketballSide/);
  assert.match(home, /readHome\(signal=>readHomeFeedPreview\(supabase,verifiedOwner,new Date\(\),signal\),7000\)/);
  assert.match(home, /scopedReadDeadline\(task,controller.signal,ms\)/);
  assert.match(home, /if \(!screenActive\) return/);
  assert.match(home, /if \(after\.error \|\| after\.data\.session\?\.user\.id !== uid \|\| after\.data\.session\?\.access_token !== token\) \{\s*setSnapshot\(null\);\s*controller\.abort\(\);\s*throw Error\("Home could not be verified"\)/);
  assert.match(home, /snapshot\?\.scope===scope/);
  assert.match(home, /current\?\.scope === scope \? current : empty/); assert.match(home, /after\.data\.session\?\.access_token !== token/); assert.match(home, /if \(controller\.signal\.aborted\) throw Error/);
});
test("Logo loading uses a named crest fallback without a spinner", () => {
  const art = read("../components/EntityArtwork.tsx");
  assert.match(art, /!loaded \? <View pointerEvents="none"/);
  assert.match(art, /opacity: loaded \? 1 : 0/);
  assert.match(art, /if \(failed\) return <DirectoryCrest/);
  assert.doesNotMatch(art, /ActivityIndicator/);
  assert.match(art, /value\.protocol === "https:"/);
});

test("HoopGroups uses a compact community directory while preserving owner settings and launch gate", () => {
  const groups = read("../components/HoopGroupsChannels.tsx");
  const screen = read("../app/hoopgroups.tsx");
  assert.match(groups, /accessibilityLabel=\{showDirectory\?"Community directory":undefined\}/);
  assert.doesNotMatch(groups, /width:160/);
  assert.match(groups, /borderColor:accent\(space\.accent_color\)/);
  assert.match(groups, /managing && selected\?\.owner_id===userId/);
  assert.match(groups, /onPress=\{\(\)=>router\.push\(\{pathname:"\/hoopgroups\/\[slug\]",params:\{slug:space\.slug\}\}\)\}/);
  assert.match(groups, /if\(invited\)\{setQuery\(""\);setFilter\("discover"\);setSpaceId\(invited\.id\);\}/);
  assert.match(groups, /setSpaceId\(linked\.space\.id\);setChannelId\(linked\.channel\.id\)/);
  assert.match(groups, /const managing=editing&&editingGroupId===selected\?\.id/);
  assert.match(groups, /const own = post\.author_id === userId;/);
  assert.match(groups, /const approved = post\.moderation_status === "approved";/);
  assert.match(groups, /\{approved && !own\?<Pressable accessibilityRole="button" accessibilityLabel=\{ct\("safety"\)\} onPress=\{\(\)=>actions\(post\)\}/);
  assert.match(groups, /function actions\(item:Post\) \{\s*Alert\.alert\(ct\("safety"\),ct\("chooseAction"\)/);
  assert.match(groups, /onPress:\(\)=>void report\(item,/);
  assert.match(groups, /onPress:\(\)=>void blockAccount\(item\)/);
  assert.match(screen, /EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true"/);
  assert.match(screen, /not enabled in this release yet/);
});


test("HoopGroups resets local state across account changes and scopes private channel content", () => {
  const groups = read("../components/HoopGroupsChannels.tsx");
  assert.match(groups, /<ScopedHoopGroups key=\{JSON\.stringify\(\[userId,privateAccessEnabled&&\(offline\|\|!verifiedId\),inviteSlug,discussionHint,invitationHint,fromChat,commentParent,commentHint\]\)\}/);
  assert.match(groups, /const posts=!offline&&member&&channel&&postSnapshot\?\.channelId===channel\.id\?postSnapshot\.posts:EMPTY_CHANNEL_POSTS/);
  assert.match(groups, /if\(!alive\|\|controller\.signal\.aborted\)return;/);assert.match(groups, /readGroupChannelBatch\([\s\S]*?\.setHeader\("Authorization","Bearer "\+token\)\.abortSignal\(controller\.signal\);[\s\S]*?if\(result\.error\)throw Error/);
  assert.match(groups, /if\(controller\.signal\.aborted\)throw Error\("Channel read canceled"\)/);
  assert.match(groups, /const draftOwner=member&&channel&&roleCanPost\?userId:undefined/);
  assert.match(groups, /useNativeDraft\("hoopgroups:draft:"\+\(channel\?\.id\?\?""\),draftOwner\)/);
  assert.match(groups, /if\(!alive\|\|controller\.signal\.aborted\|\|current!==token\)throw Error\("Session changed\. Refresh the channel\."\);[\s\S]*?if\(alive\)setPostSnapshot\(\{channelId:channel!\.id,activity:null,posts:/);assert.match(groups, /filter\(post=>!blocked\.has\(post\.author_id\)\)/);
  assert.match(groups, /return !signal\.aborted&&await safetyToken\(\)===token\?value:null;/);
  assert.match(groups, /setPostSnapshot\(previous=>previous\?\.channelId===channel!\.id\?\{\.\.\.previous,activity:value\}:previous\)/);
  assert.match(groups, /return\(\)=>\{alive=false;activityRefresh\.dispose\(\)/);
  assert.match(groups, /const managing=editing&&editingGroupId===selected\?\.id/);
  assert.match(groups, /if\(!selected \|\| !managing \|\| !userId/);
  const join = groups.slice(groups.indexOf("async function join()"), groups.indexOf("async function createGroup()"));
  assert.match(join, /setGroupMembership\(supabase,userId,/);
  const membership = read("../src/native/groupMembership.ts");
  assert.match(membership, /client\.auth\.getUser\(token\)/);
  assert.match(membership, /latest\.data\.session\?\.user\.id!==uid/);
  assert.match(membership, /setHeader\("Authorization",header\)\.abortSignal\(signal\)/);
  assert.match(groups, /supabase\.auth\.getUser\(token\)/);
  assert.match(groups, /verified\.data\.user\?\.id!==userId/);
});

test("HoopChat locks mutations before awaits and preserves unsent draft text", () => {
  const chat = read("../app/messages.tsx");
  assert.match(chat, /const mutationLocked = useRef\(false\)/);
  assert.match(chat, /async function respond[\s\S]*?mutationLocked\.current\) return;\s*mutationLocked\.current=true;\s*const actionGeneration/);
  assert.match(chat, /async function send\(\)[\s\S]*?mutationLocked\.current\) return;\s*mutationLocked\.current=true;\s*const submittedDraft=draft/);
  assert.match(chat, /prepareConversationMessage\(pendingMessages\.current,selected\.id,userId,submittedDraft,randomUUID,replyId\)/);
  assert.match(chat, /await sendConversationMessage\(supabase,message,signal,header\)/);
  assert.match(chat, /setDraft\(current=>current===submittedDraft\?"":current\)/);
  assert.match(chat, /if\(!mutationLocked\.current\)void load\(\)/);
  assert.match(chat, /editable=\{!sending\}/);
  assert.match(chat,/disabled=\{sending\|\|offline\|\|!draft\.trim\(\)\}/);
  const mutation = name => {
    const start=chat.indexOf("async function "+name+"(");
    assert.ok(start>=0,name);
    const end=chat.indexOf("\n  async function ",start+1);
    return chat.slice(start,end<0?chat.indexOf("\n  return <SafeAreaView",start):end);
  };
  for(const name of ["respond","send","checkDelivery","forwardTo"]){
    const body=mutation(name);
    assert.match(body,/mutationLocked\.current\) return;|mutationLocked\.current\)return;|mutationLocked\.current\|\|!userId\)return;/,name);
    assert.ok(body.indexOf("mutationLocked.current=true")<body.indexOf("await "),name+" acquires before awaiting");
    assert.match(body,/finally\{mutationLocked\.current=false;setSending\(false\);\}/,name);
  }
  const recovery=mutation("checkDelivery");
  assert.match(recovery,/verifyChatPeer\(userId,peerId\(selected\),signal\)/);
  assert.match(recovery,/nativeChatOutbox\.status\(supabase,userId,selected\.id,header,signal,structuredReplies\)/);
  assert.match(recovery,/rev===generation\.current&&focused\.current/);
  assert.doesNotMatch(recovery,/\.send\(|\.insert\(/);
});
