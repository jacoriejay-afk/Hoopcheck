import assert from "node:assert/strict";
import {test} from "node:test";
import * as presentation from "../../../lib/hoopchat/dm-presentation.ts";

const owner="00000000-0000-4000-8000-000000000010",peer="00000000-0000-4000-8000-000000000020",thread="00000000-0000-4000-8000-000000000030";
let seq=0;
const msg=(sender,iso,body="hi")=>({id:"00000000-0000-4000-8000-"+String(++seq).padStart(12,"0"),conversation_id:thread,sender_id:sender,body,created_at:iso,reply_to_id:null,check_count:0,checked_by_me:false});
const now=new Date(2026,11,19,12,0,0);
const localIso=(y,mo,d,h,mi,s=0)=>new Date(y,mo,d,h,mi,s).toISOString();

test("grouping: same sender under 5 minutes stays in one group, 5 minutes splits",()=>{
 seq=0;
 const a=msg(owner,localIso(2026,11,19,10,0)),b=msg(owner,localIso(2026,11,19,10,4,59)),c=msg(owner,localIso(2026,11,19,10,9,59));
 const blocks=presentation.groupMessages([a,b,c],owner,now);
 const groups=blocks.filter(block=>block.type==="group");
 assert.equal(groups.length,2);
 assert.deepEqual(groups[0].messages.map(m=>m.id),[a.id,b.id]);
 assert.equal(groups[0].lastId,b.id);
});

test("grouping: sender change and day change split groups; day labels use the fixed clock",()=>{
 seq=0;
 const a=msg(owner,localIso(2026,11,18,23,59)),b=msg(peer,localIso(2026,11,19,0,1)),c=msg(peer,localIso(2026,11,19,0,2));
 const blocks=presentation.groupMessages([a,b,c],owner,now);
 assert.deepEqual(blocks.map(block=>block.type),["day","group","day","group"]);
 assert.equal(blocks[0].label,"Yesterday");
 assert.equal(blocks[2].label,"Today");
 assert.equal(blocks[3].messages.length,2);
});

test("unread divider lands on the first unread peer message and ignores my own",()=>{
 seq=0;
 const a=msg(peer,localIso(2026,11,19,9,0)),b=msg(owner,localIso(2026,11,19,9,1)),c=msg(peer,localIso(2026,11,19,9,2));
 assert.equal(presentation.unreadDividerIndex([a,b,c],{created_at:a.created_at,id:a.id},owner),2);
 assert.equal(presentation.unreadDividerIndex([a,b,c],{created_at:c.created_at,id:c.id},owner),-1);
 assert.equal(presentation.unreadDividerIndex([a,b,c],null,owner),0);
});

test("preview labels: own last message gets the You prefix and delivery word",()=>{
 const base={id:thread,peer:{id:peer,display_name:"Pro Hooper",avatar_url:null,account_type:null,role_class:"player",verified:false,team_label:null,is_club:false},last_message_preview:"See you at practice",last_message_at:"2026-12-19T09:00:00.000Z",last_message_sender_id:peer,unread_count:0,can_send:true,status:"accepted",pinned:false,pin_rank:null,muted:false,archived:false};
 assert.equal(presentation.previewLabel(base,owner),"See you at practice");
 assert.equal(presentation.previewLabel({...base,last_message_sender_id:owner},owner,"read"),"You: See you at practice · Read");
 assert.equal(presentation.previewLabel({...base,last_message_preview:null},owner),"No messages yet");
});

test("delivery: unconfirmed is sent, confirmed is delivered, read needs receipts and coverage",()=>{
 seq=0;
 const mine=msg(owner,localIso(2026,11,19,9,0));
 assert.equal(presentation.deliveryState(mine,null,{confirmed:false}),"sent");
 assert.equal(presentation.deliveryState(mine,null,{confirmed:true}),"delivered");
 assert.equal(presentation.deliveryState(mine,{created_at:mine.created_at,id:mine.id},{confirmed:true,receiptsAllowed:true}),"read");
 // Receipts off: the caller passes no read-through, so 'read' is unreachable.
 assert.equal(presentation.deliveryState(mine,null,{confirmed:true,receiptsAllowed:false}),"delivered");
 assert.equal(presentation.deliveryState(null,null,{confirmed:true}),null);
});

test("inbox merge never reshuffles existing rows and appends new rows at section boundaries",()=>{
 const mk=(id,pinned)=>({id,peer:{id:peer,display_name:"Pro Hooper",avatar_url:null,account_type:null,role_class:"player",verified:false,team_label:null,is_club:false},last_message_preview:"x",last_message_at:"2026-12-19T09:00:00.000Z",last_message_sender_id:peer,unread_count:0,can_send:true,status:"accepted",pinned,pin_rank:pinned?1:null,muted:false,archived:false});
 const t1=mk("00000000-0000-4000-8000-0000000000a1",true),t2=mk("00000000-0000-4000-8000-0000000000a2",false),t3=mk("00000000-0000-4000-8000-0000000000a3",false);
 const updated={...t2,last_message_preview:"updated"};
 const freshPinned=mk("00000000-0000-4000-8000-0000000000a4",true),freshPlain=mk("00000000-0000-4000-8000-0000000000a5",false);
 const merged=presentation.mergeInboxStable([t1,t2,t3],[freshPlain,updated,freshPinned]);
 assert.deepEqual(merged.map(row=>row.id),[t1.id,freshPinned.id,t2.id,t3.id,freshPlain.id]);
 assert.equal(merged[2].last_message_preview,"updated");
 assert.deepEqual(presentation.applyOnNextVisit([t3,t1]).map(row=>row.id),[t3.id,t1.id]);
});


test("chronological conversation: latest is the bottom, not offset zero",()=>{
 assert.equal(presentation.readingEarlierMessages(1000,400,600),false);
 assert.equal(presentation.readingEarlierMessages(1000,400,0),true);
 assert.equal(presentation.readingEarlierMessages(1000,400,359),true);
 assert.equal(presentation.readingEarlierMessages(1000,400,360),false);
 assert.equal(presentation.readingEarlierMessages(300,400,0),false);
});
