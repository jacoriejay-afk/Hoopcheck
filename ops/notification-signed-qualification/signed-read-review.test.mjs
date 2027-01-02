// Offline mock JWT-shaped strings only: never use as hosted credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifySignedRead} from './signed-read-review.mjs';
import {composeFeedD5ScopeReview} from './feed-d5-scope-review.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const mockToken=x=>enc({alg:'HS256'})+'.'+enc(x)+'.mock';
const project='oibsppyngtbfaitlxlvl',origin='https://'+project+'.supabase.co';
const build=(type='dm2_message')=>{
 const actors=['A','B','C'].map((slot,i)=>({slot,owner:id(i+1),session:id(i+4),accessToken:mockToken({sub:id(i+1),session_id:id(i+4),role:'authenticated',aal:'aal2',iss:origin+'/auth/v1',exp:2000000000})}));
 const recipientSlot=type==='feed_post_reply'?'A':'B';
 const notice={owner:actors.find(a=>a.slot===recipientSlot).owner,id:id(10),target:id(11),type,targetType:type.startsWith('feed_post_')?'feed_post':'dm2_conversation'};
 let read=false,calls=0;
 const fetchImpl=async(url,options)=>{
  calls++;const a=actors.find(a=>options.headers.Authorization==='Bearer '+a.accessToken);
  assert.ok(a);assert.equal(url.origin,origin);assert.equal(options.redirect,'error');
  if(url.pathname==='/auth/v1/user')return Response.json({id:a.owner});
  if(a.slot!==recipientSlot)return Response.json([]);
  assert.equal(url.searchParams.get('user_id'),'eq.'+notice.owner);
  if(options.method==='HEAD')return new Response(null,{headers:{'content-range':read?'*/0':'0-0/1'}});
  if(options.method==='PATCH'){assert.equal(url.searchParams.get('id'),'eq.'+notice.id);assert.equal(url.searchParams.get('user_id'),'eq.'+a.owner);assert.equal(url.searchParams.get('read_at'),'is.null');read=true;return Response.json([{id:notice.id}]);}
  return Response.json([{id:notice.id,target_id:notice.target,notification_type:notice.type,target_type:notice.targetType,read_at:read?'2026-12-28T00:00:00Z':null}]);
 };
 return {args:{project,anonKey:mockToken({role:'anon',ref:project}),actors,notice,fetchImpl,now:()=>1800000000000},calls:()=>calls};
};
test('offline signed response mock: recipient, two foreign denials, unread mark and decrement',async()=>{
 const f=build();assert.deepEqual(await qualifySignedRead(f.args),{recipient:true,foreignDenied:2,unreadDecrement:true,markRead:true});assert.equal(f.calls(),10);
});
test('wrong project, service key, wrong session, and private-group category fail closed',async()=>{
 for(const change of [x=>x.project='ucbdceaieyenljcwlhnj',x=>x.anonKey=mockToken({role:'service_role',ref:project}),x=>x.actors[0].session=id(99),x=>x.notice.type='private_group_message']){
  const f=build();change(f.args);await assert.rejects(qualifySignedRead(f.args));assert.equal(f.calls(),0);
 }
});
test('foreign visible row fails before mark-read',async()=>{
 const f=build(),original=f.args.fetchImpl;let wrote=false;
 f.args.fetchImpl=async(url,opt)=>{if(opt.method==='PATCH')wrote=true;if(url.pathname.includes('notifications')&&opt.headers.Authorization==='Bearer '+f.args.actors[2].accessToken)return Response.json([{id:f.args.notice.id}]);return original(url,opt);};
 await assert.rejects(qualifySignedRead(f.args),/foreign notification visible/);assert.equal(wrote,false);
});

test('Feed Check and comment notify B; reply notifies A without relabeling actors',async()=>{
 for(const type of ['feed_post_check','feed_post_comment','feed_post_reply']){
  const f=build(type);
  assert.deepEqual(await qualifySignedRead(f.args),{recipient:true,foreignDenied:2,unreadDecrement:true,markRead:true});
  assert.equal(f.calls(),10);
 }
});
test('opposite Feed recipient fails without signed HTTP and reply foreign B is denied before PATCH',async()=>{
 for(const [type,owner] of [['feed_post_check',0],['feed_post_comment',0],['feed_post_reply',1]]){
  const f=build(type);f.args.notice.owner=f.args.actors[owner].owner;
  await assert.rejects(qualifySignedRead(f.args),/fixture notice scope invalid/);assert.equal(f.calls(),0);
 }
 const f=build('feed_post_reply'),original=f.args.fetchImpl;let wrote=false;
 f.args.fetchImpl=async(url,opt)=>{if(opt.method==='PATCH')wrote=true;if(url.pathname.includes('notifications')&&opt.headers.Authorization==='Bearer '+f.args.actors[1].accessToken)return Response.json([{id:f.args.notice.id}]);return original(url,opt);};
 await assert.rejects(qualifySignedRead(f.args),/foreign notification visible/);assert.equal(wrote,false);
});
test('Feed scope composer admits only matching read-phase recipient direction, remains rollback-only',()=>{
 const actors=['A','B','C'].map((slot,i)=>({slot,owner:id(i+1),session:id(i+4)}));
 const m={project,permit:id(7),expiresAt:'2027-01-15T00:10:00.000Z',actors,post:id(11),checks:[id(12)],
  notices:[{id:id(20),owner:actors[1].owner,type:'feed_post_check',sourceId:id(12)},
   {id:id(21),owner:actors[1].owner,type:'feed_post_comment',sourceId:id(13)},
   {id:id(22),owner:actors[0].owner,type:'feed_post_reply',sourceId:id(14)}],installedPolicyPin:null};
 const sql=composeFeedD5ScopeReview(m,'read');
 assert.match(sql,/ROLLBACK;\s*$/);assert.match(sql,/feed_d5_notice_scope/);
 for(const i of [0,1,2]){
  const bad=structuredClone(m);bad.notices[i].owner=bad.actors[i===2?1:0].owner;
  assert.throws(()=>composeFeedD5ScopeReview(bad,'read'),/Feed\/D5 fixture manifest held/);
 }
});
