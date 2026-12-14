import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Courtside routes share one private messenger",()=>{
 const inbox=read("components/HoopChatInbox.tsx");
 const page=read("app/messages/page.tsx");
 const notifications=read("app/notifications/page.tsx");
 assert.match(inbox,/from "\.\/HoopChatCourtside"/);
 assert.match(page,/HoopChatCourtside/);
 assert.match(notifications,/<Link href="\/messages">\{settingsAlertText\(language,"openChat"\)\}<\/Link>/);
 assert.match(read("app/dashboard/HomeCourtSpace.tsx"),/href:"\/messages"/);
 assert.match(read("components/RoleQuickLinks.tsx"),/href:"\/messages"/);
 assert.match(read("app/connections/page.tsx"),/href="\/messages"/);
 assert.doesNotMatch(read("next.config.ts"), /source:\s*"\/messages"/);
});
test("Messages retain consent and role restrictions from existing HoopChat",()=>{
 const ui=read("components/HoopChatCourtside.tsx");
 const delivery=read("apps/mobile/src/native/hoopChatSend.ts");
 const requestSql=read("supabase/migrations/20261008105244_enable_player_hoopchat_realtime.sql");
 assert.match(ui,/selected\.status!=="accepted"/);
 assert.match(ui,/selected\.player_id!==userId/);
 assert.match(ui,/\.eq\("status","pending"\)/);
 assert.match(ui,/\.eq\("player_id",userId\)/);
 assert.match(ui,/supabase\.auth\.getUser\(\)/);
 assert.match(ui,/\.from\("player_contact_messages"\)/);
 assert.match(ui,/prepareConversationMessage\(pendingMessages\.current,thread,userId,submittedDraft/);
 assert.match(delivery,/sender_id: viewer/);
 assert.match(delivery,/\.insert\(message\)\s*\.setHeader\("Authorization", bearer\)/);
 assert.match(requestSql,/accepted participants can view messages/);
 assert.match(requestSql,/accepted participants can send messages/);
 assert.doesNotMatch(ui,/SUPABASE_SERVICE_ROLE_KEY|service_role|dangerouslySetInnerHTML/);
});
test("Cross-account session changes invalidate pending queries and subscriptions",()=>{
 const ui=read("components/HoopChatCourtside.tsx");
 assert.match(ui,/accountGeneration\.current\+=1/);
 assert.match(ui,/loadSequence\.current\+=1/);
 assert.match(ui,/supabase\.auth\.onAuthStateChange/);
 assert.match(ui,/subscription\.unsubscribe\(\)/);
 assert.match(ui,/revision===accountGeneration\.current/);
 assert.match(ui,/supabase\.removeChannel\(channel\)/);
 assert.match(ui,/postgres_changes/);
 assert.match(ui,/window\.clearInterval\(timer\)/);
});
test("Unread and personalization are device-scoped without storing message body",()=>{
 const ui=read("components/HoopChatCourtside.tsx");
 const core=read("lib/hoopchat-courtside.ts");
 assert.match(ui,/localStorage\.setItem\(key,value\)/);
 assert.match(ui,/hc-courtside-appearance-v1/);
 assert.match(ui,/hc-courtside-threads-v1/);
 assert.match(core,/export function unreadCount/);
 assert.match(core,/sender_id!==me/);
 assert.match(core,/export function parseAppearance/);
 assert.match(core,/export function parseThreadPreferences/);
 assert.match(core,/Break the ice/);
 assert.match(core,/Film room/);
 assert.match(ui,/STARTERS\.map/);
 assert.match(ui,/Nothing sends automatically|nothing sends automatically/);
 assert.doesNotMatch(ui,/setItem\([^\n]*\.body/);
});
test("Courtside layout is resilient at narrow screen sizes and honors both themes",()=>{
 const css=read("components/HoopChatCourtside.css");
 assert.match(css,/@media\(max-width:700px\)/);
 assert.match(css,/max\(12px,env\(safe-area-inset-bottom,0px\)\)/);
 assert.match(css,/prefers-reduced-motion:no-preference/);
 assert.match(css,/\.hc-courtside--classic/);
 assert.match(css,/\.hc-courtside--compact/);
 assert.match(css,/\.hc-courtside--large/);
 assert.match(css,/hc-card-surface/);
 assert.match(css,/:focus-visible/);
});

test("Messages tab does not wait on unrelated notification requests",()=>{
 const alerts=read("app/notifications/page.tsx");
 assert.doesNotMatch(alerts,/if\([^\n]*\bloading\b[^\n]*\)\s*return\s*<main/);
 const tabs=alerts.indexOf('<nav className="hc-notifications-main-tabs" aria-label={emptyCopy.activity}>');
 const loading=alerts.indexOf('section==="alerts"&&loading&&<HoopLoading');
 assert.ok(tabs>=0&&loading>tabs,"Inbox tabs stay available while alerts load");
 assert.match(alerts,/section==="messages"&&<>[^\n]*<HoopChatInbox\s*\/>/);
});
test("Realtime channel does not reconnect on every inbox refresh",()=>{
 const ui=read("components/HoopChatCourtside.tsx");
 assert.match(ui,/const selectedRequest=requests\.find\(r=>r\.id===selectedId\)/);
 assert.match(ui,/const selectedStatus=selectedRequest\?\.status/);
 assert.match(ui,/const historyScope=userId&&selectedId&&selectedStatus==="accepted"\?userId\+":"\+selectedId:""/);
 assert.match(ui,/\},\[load,loadHistory,historyScope,selectedId,selectedStatus,selectedPeer,userId\]\)/);
 const start=ui.indexOf('const queue=createChatRefreshCoordinator(active,');
 const end=ui.indexOf('\n  const latest=useMemo',start);
 assert.ok(start>=0&&end>start);
 const subscription=ui.slice(start,end);
 assert.match(subscription,/mutationGeneration\.current===rev\|\|inboxRequest\.current!==null/);
 assert.match(subscription,/subscribe\(status=>\{if\(status==="SUBSCRIBED"/);
 assert.match(subscription,/window\.addEventListener\("online",queue\.request\)/);
 assert.match(subscription,/queue\.dispose\(\)/);
 assert.match(subscription,/privateChatTypingTopic\(selectedId\)/);
 assert.match(subscription,/supabase\.channel\(topic,\{config:\{private:true\}\}\)/);
 assert.match(subscription,/createPeerTypingIndicator\(selectedPeer,setPeerTyping\)/);
 assert.doesNotMatch(subscription,/\},\[[^\]]*(requests|messages|serverUnread|syncing)[^\]]*\]\)/);
 assert.doesNotMatch(ui,/\},\[load,requests,selectedId,userId\]\)/);
 assert.match(ui,/loadSequence\.current/);
});
test("History follows latest only while reader is at the bottom",()=>{
 const ui=read("components/HoopChatCourtside.tsx");
 assert.match(ui,/historyRef=useRef/);
 assert.match(ui,/followingLatest=useRef/);
 assert.match(ui,/onScroll=\{onHistoryScroll\}/);
 assert.match(ui,/current\.scrollTop=current\.scrollHeight/);
 assert.match(ui,/latestMessageId/);
});
test("Phone chat no longer forces oversized empty conversation blocks",()=>{
 const css=read("components/HoopChatCourtside.css");
 assert.match(css,/\.hc-courtside-shell\{min-height:0/);
 assert.match(css,/\.hc-courtside-stage\{min-width:0;min-height:320px/);
 assert.match(css,/@media\(max-width:700px\)[\s\S]*\.hc-courtside-stage\{min-height:0\}/);
 assert.doesNotMatch(css,/\.hc-courtside-shell\{min-height:610px/);
 assert.match(css,/max-height:42dvh/);
});

test("Alert search and category counts stay within the loaded caller-owned list",async()=>{
 const compiled=ts.transpileModule(read("lib/alerts/list.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {ALERT_LIST_LIMIT,matchesAlertFilter:filter,matchesAlertSearch:search}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"));
 const warning={title:"Pay warning",body:"Club review in Portugal",target_type:"team",notification_type:"pay_warning",read_at:null};
 assert.equal(ALERT_LIST_LIMIT,100);
 assert.equal(search(warning,"PORTUGAL pay"),true);
 assert.equal(search(warning,"  "),true);
 assert.equal(search(warning,"missing"),false);
 assert.equal(filter(warning,"trust"),true);
 assert.equal(filter(warning,"reviews"),true);
 assert.equal(filter(warning,"clubs"),false);
 assert.equal(filter(warning,"unread"),true);
 assert.equal(search({...warning,title:"Payment",body:""}, "pay warning"),true);
 assert.equal(filter({...warning,target_type:"feed_post",notification_type:"update"},"clubs"),false);
 assert.equal(filter({...warning,read_at:"2026-11-25"},"unread"),false);
 assert.equal(filter({...warning,target_type:"game",notification_type:"game_reminder"},"games"),true);
 const page=read("app/notifications/page.tsx");
 const helper=read("apps/mobile/src/native/notifications.ts");
 assert.match(page,/readNotifications\(supabase,scope\.uid,undefined,scope\)/);
 assert.match(helper,/\.eq\("user_id", userId\)[\s\S]*?\.limit\(NOTIFICATION_PAGE_SIZE\)/);
 assert.match(helper,/setHeader\("Authorization",scope\.bearer\)\.abortSignal\(scope\.signal\)/);
 assert.ok(page.includes("searched.filter(n=>matchesAlertFilter(n,key))"));
 assert.match(page,/hasMore\?` · \$\{emptyCopy\.searchOlder\}`:""/);
 assert.match(read("lib/alerts/localized-copy.ts"),/"searchOlder": "Load older alerts or clear your filters\."/);
 assert.match(page,/loadingOlder\?emptyCopy\.loadingOlder:emptyCopy\.loadOlder/);
 assert.ok(page.includes("readNotifications(supabase,uid,cursor,scope)"));
 assert.match(page,/appendNotificationPage\(items,older as Notice\[\]\)/);
 assert.match(page,/setHasMore\(page\.hasMore\)/);
 assert.match(page,/if\(rev!==generation\.current\|\|owner\.current!==uid\)return/);
 assert.match(page,/disabled=\{loadingOlder\|\|marking\|\|loading\}/);
 assert.doesNotMatch(page,/older alerts are not included/);
 assert.match(page,/aria-label=\{totalUnread===null\?`\$\{loadedAlertLabel\(language\)\} · \$\{emptyCopy\.unread\}`:emptyCopy\.unread\}/);
});

test("Courtside guards duplicate mutations and preserves edits made during send",()=>{
 const ui=read("components/HoopChatCourtside.tsx");
 assert.match(ui,/const mutationGeneration=useRef<number\|null>\(null\)/);
 assert.match(ui,/async function respond[\s\S]*?if\(mutationGeneration\.current===rev\)return;\s*mutationGeneration\.current=rev;\s*setSending\(true\)/);
 assert.match(ui,/async function send[\s\S]*?submittedDraft=currentDraft;\s*if\(structuredReplies&&replyTarget\?\.scope===historyScope&&!replyId\)\{[^}]*return;\}\s*if\(mutationGeneration\.current===rev\)return;\s*mutationGeneration\.current=rev/);
 assert.match(ui,/setDrafts\(prev=>prev\[thread\]===submittedDraft\?\{\.\.\.prev,\[thread\]:""\}:prev\)/);
 assert.equal((ui.match(/if\(user\?\.id!==userId\|\|rev!==accountGeneration\.current\)throw new Error/g)||[]).length,2);
 const mutation=name=>{
  const start=ui.indexOf("async function "+name+"(");
  assert.ok(start>=0,name);
  const end=ui.indexOf("\n  async function ",start+1);
  return ui.slice(start,end<0?ui.indexOf("\n  function applyStarter",start):end);
 };
 for(const name of ["respond","send","checkDelivery","forwardTo"]){
  const body=mutation(name);
  assert.match(body,/if\(mutationGeneration\.current===rev\)return;\s*mutationGeneration\.current=rev/,name);
  assert.ok(body.indexOf("mutationGeneration.current=rev")<body.indexOf("await "),name+" acquires before awaiting");
  assert.match(body,/finally\{if\(mutationGeneration\.current===rev\)mutationGeneration\.current=null;if\(rev===accountGeneration\.current\)setSending\(false\);\}/,name);
 }
 const recovery=mutation("checkDelivery");
 assert.match(recovery,/user\?\.id!==userId\|\|session\?\.user\.id!==userId\|\|signal\.aborted\|\|rev!==accountGeneration\.current/);
 assert.match(recovery,/blocked\.error\|\|blocked\.data\|\|signal\.aborted\|\|rev!==accountGeneration\.current/);
 assert.match(recovery,/webChatOutbox\.status\(supabase,userId,thread,header,signal,structuredReplies\)/);
 assert.doesNotMatch(recovery,/\.send\(|\.insert\(/);
 assert.match(ui,/async function forwardTo[\s\S]*?if\(mutationGeneration\.current===rev\)return;\s*mutationGeneration\.current=rev;setSending\(true\)/);
 const forward=ui.slice(ui.indexOf("async function forwardTo"),ui.indexOf("async function respond"));
 assert.match(forward,/readForwardDraft\(supabase,userId,source,forwardSelection\.messageId,destination,signal\)/);
 assert.doesNotMatch(forward,/sendConversationMessage|\.insert\(/);
});

test("Seen markers advance only from confirmed peer history with chronological timestamps",async()=>{
 const code=ts.transpileModule(read("lib/hoopchat-courtside.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {advanceSeenMarker,unreadCount}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
 const row=(request_id,sender_id,created_at)=>({id:"id",request_id,sender_id,created_at,body:"message"});
 const prior="2026-11-27T12:00:00Z",later="2026-11-27T08:01:00-04:00";
 assert.equal(advanceSeenMarker([],"a","me",prior),prior);
 assert.equal(advanceSeenMarker([row("b","peer",later),row("a","me",later)],"a","me",prior),prior);
 assert.equal(advanceSeenMarker([row("a","peer",later)],"a","me",prior),later);
 assert.equal(unreadCount({id:"a",status:"accepted"},[row("a","peer",later)],"me",prior),1);
 const ui=read("components/HoopChatCourtside.tsx");
 assert.match(ui,/advanceSeenMarker\(selectedHistory.rows/);
 assert.match(ui,/!followingLatest.current/);
 assert.match(ui,/prefsOwner!==userId/);
 assert.match(ui,/unread items in loaded inbox/);
});


test("Manual history requests displace background refresh without stale cleanup or duplicate pagination",async()=>{
 const code=ts.transpileModule(read("lib/hoopchat-courtside.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {beginHistoryRequest:begin,finishHistoryRequest:finish,cancelHistoryRequest:cancel}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
 const slot={current:null};
 const background=begin(slot,true);
 assert.ok(background);assert.equal(begin(slot,true),null);
 let ownerOnAbort=null;
 background.controller.signal.addEventListener("abort",()=>{ownerOnAbort=slot.current;});
 const older=begin(slot,false);
 assert.ok(older);assert.equal(ownerOnAbort,older);assert.equal(background.controller.signal.aborted,true);
 assert.equal(finish(slot,background),false);assert.equal(slot.current,older);
 assert.equal(begin(slot,true),null);assert.equal(begin(slot,false),null);
 assert.equal(older.controller.signal.aborted,false);assert.equal(finish(slot,older),true);assert.equal(slot.current,null);
 const next=begin(slot,true);cancel(slot);assert.equal(next.controller.signal.aborted,true);assert.equal(slot.current,null);
 const retry=begin(slot,false);assert.ok(retry);assert.equal(finish(slot,next),false);assert.equal(slot.current,retry);
 cancel(slot);assert.equal(retry.controller.signal.aborted,true);assert.equal(slot.current,null);
 const ui=read("components/HoopChatCourtside.tsx");
 assert.match(ui,/beginHistoryRequest\(historyRequest,refresh\)/);
 assert.match(ui,/historyRequest.current===request&&revision===accountGeneration.current&&activeHistoryScope.current===scope/);
 assert.match(ui,/undefined,request.controller\)/);
 assert.match(ui,/finishHistoryRequest\(historyRequest,request\)&&revision===accountGeneration.current/);
 assert.match(ui,/cancelHistoryRequest\(historyRequest\)/);
});
