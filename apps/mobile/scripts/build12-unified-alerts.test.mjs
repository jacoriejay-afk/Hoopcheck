import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Alerts exposes Activity, HoopChat and contact Requests in one accessible tablist", () => {
  const alerts = read("../app/notifications.tsx");
  assert.match(alerts, /accessibilityRole="tablist"/);
  assert.match(alerts, /id: "activity", label: "Activity"/);
  assert.match(alerts, /id: "chat", label: "HoopChat"/);
  assert.match(alerts, /id: "requests", label: "Requests"/);
  assert.match(alerts, /accessibilityRole="tab"/);
  assert.match(alerts, /accessibilityState=\{\{ selected: section === tab\.id \}\}/);
  assert.match(alerts, /<MessagesScreen embedded mode=\{section === "chat" \? "conversations" : "requests"\} \/>/);
  assert.doesNotMatch(alerts, /Messages & sender threads/);
});

test("embedded HoopChat reuses owner-scoped accepted threads and pending requests", () => {
  const messages = read("../app/messages.tsx");
  assert.match(messages, /embedded = false, mode = "all"/);
  assert.match(messages, /mode === "conversations" && row\.status === "accepted"/);
  assert.match(messages, /mode === "requests" && row\.status === "pending"/);
  assert.match(messages, /visibleThreads\.find\(item => item\.id === selectedId\) \|\| visibleThreads\[0\]/);
  assert.match(messages, /selected\.player_id!==userId \|\| selected\.status!=="pending"/);
  assert.match(messages, /selected\.status!=="accepted"/);
  assert.match(messages, /readChatInbox\(supabase,user\.id,header,signal,inboxPages\.current,blockedIds\)/);
  const inbox=read("../src/native/hoopChatInbox.ts");
  assert.match(inbox,/\.or\(`requester_id\.eq\.\$\{viewer\},player_id\.eq\.\$\{viewer\}`\)/);
  assert.match(inbox,/setHeader\("Authorization",bearer\)\.abortSignal\(signal\)/);
  assert.match(inbox,/latest\.data\.session\?\.user\.id!==viewer/);
  assert.match(messages, /withHoopChatDeadline\(async signal/);
  assert.match(messages, /ContentLoadingPlaceholder variant="inbox" label="Loading conversations/);
  const header = read("../components/OrangeIdentityHeader.tsx"), layout = read("../app/_layout.tsx"),bell=read("../components/AlertBell.tsx");
  assert.match(layout,/name="messages" options=\{\{ title: "HoopChat", headerShown: false/);
  assert.match(header,/<AlertBell ink=\{theme.chrome.ink\} \/>/);
  assert.match(bell,/pathname:"\/notifications",params:\{tab:"activity"\}/);
  assert.doesNotMatch(messages,/>Basketball alerts<\/Button>/);
});

test("Alerts keeps caller-only notification queries and clears private data at sign-out", () => {
  const alerts = read("../app/notifications.tsx");
  assert.match(alerts, /readNotifications\(supabase,scope\.uid,undefined,scope\)/);
  assert.match(alerts,/verifiedAlertSession\(supabase,signal/);
  assert.match(alerts, /markNotificationsRead\(supabase,userId/);
  assert.match(alerts, /hoopChatAuthAction\(event, owner\.current, session\?\.user\.id \?\? null\)/);
  assert.match(alerts, /if \(action === "ignore"\) return/);
  assert.match(alerts, /if \(action === "clear"\)/);
  assert.match(alerts, /owner\.current = null;setTagAlert\(null\);setPushPreference\(null\);setPushMessage\(""\);pushLock\.current=null;setPushBusy\(false\); setRows\(\[\]\)/);
  assert.match(alerts, /onPress=\{\(\) => void onOpen\(item\)\}/);
  assert.match(alerts, /handleNotice\.current=openNotice/);
  assert.match(alerts, /handleNotice\.current\(item,navigate\)/);
  assert.match(alerts, /if \(current !== generation\.current \|\| owner\.current !== userId\) return/);
  assert.doesNotMatch(alerts, /onAuthStateChange\(\(\) =>/);
});

test("Activity avoids heavyweight cards and uses the shared reduced-motion loading state", () => {
  const alerts = read("../app/notifications.tsx");
  assert.match(alerts, /<ContentLoadingPlaceholder variant="inbox" label=\{copy\.checking\}/);
  assert.match(alerts, /borderBottomWidth:\s*1/);
  assert.match(alerts, /fontSize: 16, fontWeight: item\.read_at \? "600" : "800"/);
  assert.doesNotMatch(alerts, /<GlassCard/);
  assert.match(alerts, /noticeMatches\(item, filter\)/);
});

test("Home opens HoopChat directly and Account keeps its existing shortcut", () => {
  const alerts = read("../app/notifications.tsx");
  const home = read("../app/dashboard.tsx");
  assert.match(home,/label:"HoopChat",path:"\/messages"/);
  const account = read("../app/account.tsx");
  assert.match(alerts, /useLocalSearchParams<\{ tab\?: string \}>\(\)/);
  assert.match(alerts, /tab === "chat" \? "chat" : tab === "requests" \? "requests"/);
  assert.match(alerts, /if \(tab === "chat" \|\| tab === "requests" \|\| tab === "activity"\) setSection\(tab\)/);
  assert.match(account,/title="HoopChat"[^\n]*router\.push\("\/messages"\)/);
});

test("notification preloading is scoped to the active unfiltered inbox and one cursor", () => {
  const alerts=read("../app/notifications.tsx");
  const prefetch=alerts.slice(alerts.indexOf("function prefetchOlder"),alerts.indexOf("function prefetchOlder")+680);
  assert.match(alerts,/<FlashList /);
  assert.match(alerts,/keyExtractor=\{noticeKey\}/);
  assert.match(prefetch,/!focused\.current/);
  assert.match(prefetch,/filter!=="all"\|\|query\.trim\(\)/);
  assert.match(prefetch,/generation\.current,uid,cursor\.id/);
  assert.match(prefetch,/if\(autoPage\.current===key\)return;\s*autoPage\.current=key;\s*void loadOlder\(\)/);
});
