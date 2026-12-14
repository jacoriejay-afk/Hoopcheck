import assert from "node:assert/strict";
import {test} from "node:test";
import {inboxView,transcriptLayout} from "../src/native/hoopChatPresentation.ts";
import {messagingCopy} from "../../../lib/mobile-copy/messaging-copy.ts";
import {nativeLanguageCopy} from "../src/native/languageCopy.ts";
test("a request and an unread accepted message are different inbox states",()=>{
  assert.equal(inboxView("pending","all"),true);
  assert.equal(inboxView("pending","requests"),true);
  assert.equal(inboxView("accepted","requests",2),false);
  assert.equal(inboxView("accepted","unread"),false);
  assert.equal(inboxView("accepted","unread",2),true);
  assert.equal(inboxView("pending","unread",2),false);
  assert.equal(inboxView("rejected","all"),false);
});
test("messages group by sender and day without inventing an unread cursor",()=>{
  const history=[
    {sender_id:"peer",created_at:"2026-12-12T17:01:00Z"},
    {sender_id:"peer",created_at:"2026-12-12T17:03:00Z"},
    {sender_id:"me",created_at:"2026-12-12T17:04:00Z"},
    {sender_id:"peer",created_at:"2026-12-13T17:05:00Z"},
  ];
  const result=transcriptLayout(history,"me",1,"en");
  assert.deepEqual(result.map(row=>row.groupStart),[true,false,true,true]);
  assert.deepEqual(result.map(row=>row.unreadStart),[false,false,false,true]);
  assert.equal(result.filter(row=>row.dayLabel).length,2);
  assert.equal(transcriptLayout(history,"me",100,"en").some(row=>row.unreadStart),false);
  assert.equal(transcriptLayout(history,"me",6,"en").some(row=>row.unreadStart),false);
});
test("new labels cover the existing application locales, including RTL",()=>{
  assert.equal(Object.keys(nativeLanguageCopy).length,19);
  const english=messagingCopy("en");
  for(const language of Object.keys(nativeLanguageCopy)){
    assert.deepEqual(Object.keys(messagingCopy(language)),Object.keys(english));
    assert.ok(Object.values(messagingCopy(language)).every(value=>value.trim()));
    if(language!=="en")assert.notEqual(messagingCopy(language).back,english.back);
  }
  assert.match(messagingCopy("ar").unread,/\p{Script=Arabic}/u);
  assert.match(messagingCopy("he").unread,/\p{Script=Hebrew}/u);
});
