import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const source=readFileSync(new URL("../components/HoopGroupsChannels.tsx",import.meta.url),"utf8");
test("combined group outbox keeps private access fail closed",()=>{
 assert.match(source,/key=\{JSON\.stringify\(\[userId,privateAccessEnabled&&\(offline\|\|!verifiedId\),inviteSlug,discussionHint,invitationHint,fromChat,commentParent,commentHint\]\)\}/);
 assert.match(source,/const queueScope = member && roleCanPost && channel && userId && \(!privateAccessEnabled\|\|!offline\)/);
 assert.match(source,/queued\.owner===userId && outboxReady===queueScope/);
 assert.match(source,/message\.owner!==userId/);
 const replay=source.slice(source.indexOf("const deliverQueued"),source.indexOf("  useFocusEffect",source.indexOf("const deliverQueued")));
 assert.match(replay,/membership\.data\?\.space_id !== spaceId[\s\S]*?readGroupChannelAccess\(supabase,spaceId,message\.channel,bearer,signal\)[\s\S]*?!access\.channelVisible[\s\S]*?await safetyToken\(\)!==token[\s\S]*?submitGroupSend/);
 assert.match(source,/if\(state!=="active"\)\{controller\.abort\(\);delivery\.current\?\.abort\(\);setQueued\(null\);setOutboxReady\(null\);\}/);
 assert.match(source,/activeOutbox\.current\?\.abort\(\);delivery\.current\?\.abort\(\);setQueued\(null\);setOutboxReady\(null\)/);
 assert.match(source,/!privateAccessEnabled&&Boolean\(outbox\)/);
});
