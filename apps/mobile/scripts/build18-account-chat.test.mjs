import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read = p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("Chat avoids showing empty and error states together and hides inbox actions inside a thread",()=>{
 const chat=read("../app/messages.tsx");
 assert.match(chat,/!opened&&!loading&&!offline&&!error&&!visibleThreads.length/);
 assert.match(chat,/!opened \? <View style=\{\{flexDirection:"row",flexWrap:"wrap",gap:8/);
 assert.match(chat,/!opened&&serverInboxEnabled&&\(requests.length>0\|\|serverPage>1/);
 assert.match(chat,/!opened&&!serverInboxEnabled&&\(requests.length>0\|\|inboxMore\)/);
 assert.match(chat,/accessibilityLabel="Back to conversations"/);
 assert.match(chat,/ConversationSafety/);
});
test("Account retains one Settings entry, membership and security actions",()=>{
 const account=read("../app/account.tsx");
 assert.equal((account.match(/router.push\("\/settings"\)/g)||[]).length,1);
 assert.match(account,/testID="account-open-settings"/);
 assert.match(account,/Membership and restore purchases/);
 assert.match(account,/Two-factor authentication/);
 assert.match(account,/Privacy Request Center/);
});
