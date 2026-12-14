import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {communityDialogKeys,communityDialogLanguages,communityDialogText} from "../lib/mobile-copy/community-dialog-copy.ts";
const names=["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"];
assert.deepEqual(new Set(communityDialogLanguages),new Set(names));
assert.equal(communityDialogKeys.length,32);
for(const locale of names){
 for(const key of communityDialogKeys)assert.ok(communityDialogText(locale,key).trim(),`${locale}:${key}`);
 const name="HoopCheck $& Δ {name}";
 for(const key of ["privateLeave","privateChange"]){
  const output=communityDialogText(locale,key,name);
  assert.equal(output.split(name).length,2);
  if(["ar","he"].includes(locale))assert.ok(output.includes("\u2068"+name+"\u2069"));
 }
}
assert.equal(communityDialogText("en","originalMessage"),"Jump to original message");
const group=readFileSync(new URL("../apps/mobile/components/HoopGroupsChannels.tsx",import.meta.url),"utf8");
assert.match(group,/report\(item,"Spam or unwanted messages"\)/);
assert.match(group,/report\(item,"Harassment or hateful content"\)/);
assert.match(group,/ct\("blockChoice"\)/);
assert.match(group,/accessibilityLabel=\{ct\("originalMessage"\)\}/);
assert.match(group,/return <View style=\{\{direction,gap:9\}\}>/);
const permissions=readFileSync(new URL("../apps/mobile/components/GroupAccessPanel.tsx",import.meta.url),"utf8");
assert.match(permissions,/ct\("removeQuestion"\),\{action:"remove_member",target:selected.user_id\}/);
assert.match(permissions,/ct\("banQuestion"\),\{action:"ban_member",target:selected.user_id\}/);
const moderation=readFileSync(new URL("../apps/mobile/components/GroupModerationPanel.tsx",import.meta.url),"utf8");
assert.match(moderation,/groupModeration\(origin,token,spaceId,action\)/);
assert.match(moderation,/post.body/);
console.log("PASS 19 community-dialog languages, RTL name isolation, translated accessibility, unchanged moderation reasons and target guards");
