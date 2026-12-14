import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const list=read("../components/chat/ConversationList.tsx");
const dm=read("../app/messages.tsx");
const pg=read("../components/chat/PrivateGroupChat.tsx");
const groups=read("../components/HoopGroupsChannels.tsx");
test("native single-owner chat lists use FlashList v2 observed bounds and avoid recycled private state",()=>{
 assert.match(list,/return <FlashList/);
 assert.match(list,/maxItemsInRecyclePool=\{0\}/);
 assert.match(list,/startRenderingFromBottom:startAtLatest/);
 assert.match(list,/autoscrollToBottomThreshold/);
 assert.match(list,/target!=="Cell"/);
 assert.doesNotMatch(list,/estimatedItemSize|inverted/);
 assert.equal((dm.match(/<ScrollView/g)||[]).length,1);
 assert.match(dm,/hoopchat-attachment-menu"><ScrollView style=\{\{maxHeight:toolsMaxHeight/);
 assert.match(dm,/testID="hoopchat-transcript-scroll"/);
 assert.doesNotMatch(pg,/<ScrollView/);
 assert.doesNotMatch(groups,/<ScrollView/);
});
test("DM transcript keeps day/read markers and stable IDs, avoids media work on measurement, and keeps composer outside rows",()=>{
 assert.match(dm,/rows=\{transcript\} rowKey=\{row=>row.item.id\}/);
 assert.match(dm,/historyBusy[\s\S]*?rows\[currentPage.rows.length-1\]/);
 assert.match(dm,/dayLabel\?<Text/);
 assert.match(dm,/unreadStart\?<Text/);
 assert.match(dm,/measuring\?null:<MessageImageAttachment/);
 assert.match(dm,/!measuring&&hoopChatVoiceEnabled/);
 assert.match(dm,/hoopchat-pinned-composer/);
});
test("groups preserve verified IDs, source pagination and original-message jumps; private actions are not measurement descendants",()=>{
 assert.match(groups,/jumpToVisiblePost[\s\S]*?scrollToKey\("post:"\+id,!reduced\)/);
 assert.match(groups,/filtered.filter\(space=>parseGroupInvite\(space.slug\)\)/);
 assert.match(groups,/selected&&member&&channel&&\(!offline\|\|\(!privateAccessEnabled&&Boolean\(outbox\)\)\)/);
 assert.match(pg,/rows=\{thread\?\.messages\?\?\[\]\} rowKey=\{row=>row.id\}/);
 assert.match(pg,/Platform.OS!=="web"&&group/);
 assert.match(pg,/thread\?\.messages.find\(post=>post.id===reportMessage&&post.sender_id!==owner\)/);
 assert.match(list,/webY.current\+height-previous.height/);
});
