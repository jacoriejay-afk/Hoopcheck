import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("web composer shares disclosure, source and trust policies and requires publication acknowledgment",()=>{
 const page=read("../../../app/feed/page.tsx"),tools=read("../../../components/WebFeedComposerTools.tsx"),panel=read("../../../components/HoopFeedIdentityPanel.tsx");
 assert.match(page,/WebFeedComposerDialog open=/);assert.match(page,/if\(!user\|\|!attendanceCanWrite/);assert.match(page,/originReviewRequired/);assert.match(page,/initialTargets=\{identityPanel.selected\}/);
 assert.ok(page.indexOf("requirePublicationAck(publicationId,result)")<page.indexOf("if(taggedPost)setIdentityPanel"));
 assert.match(tools,/readMentionSuggestions\(supabase/);assert.match(tools,/feedTrustWarnings/);assert.match(tools,/setFeedDisclosure/);assert.match(tools,/setSourceReviewDisclosure/);
 assert.doesNotMatch(tools,/identityTagRequest/);assert.match(panel,/action:"create"/);
});
