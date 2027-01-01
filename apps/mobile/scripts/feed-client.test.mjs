import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { canRefreshPollAfterVote, withFeedMutationDeadline, readFeedPage, readHomeFeedPreview, readProfileFeedPage, readFollowingFeedPage, readExploreFeedPage, readSavedFeedPage, readSharedFeedPost, readReceivedFeedShares, readFeedComments, moderateFeedText, publishFeedPoll, validatedPollOptions, authorizedFeedMedia, toggleFeedCheck, readFeedChecks, repostFeedPost, readPollTotals, readFeedSaved, feedAction, deleteOwnedFeedPost, deleteOwnedFeedComment, sendFeedShare } from '../src/native/feedClient.ts';
const uid = '11111111-1111-4111-8111-111111111111';
const id = n => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
const now = new Date('2026-11-18T12:00:00Z');
const post = n => ({ id: id(n), created_at: `2026-11-17T12:00:${String(59-n).padStart(2,'0')}Z`, author_id: uid, body: 'Fixture', expires_at: null, profiles: [{ display_name: 'Member' }] });
const client = request => createClient('https://fixture.supabase.co', 'fixture-key', { auth: { persistSession:false,autoRefreshToken:false,detectSessionInUrl:false }, global:{fetch:request} });
const signedClient=request=>{const db=client(request);db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:"fixture-viewer"}},error:null});return db;};
test('native polls use only moderated canonical fields and require acknowledged publication', async () => {
  let call;const request=async(url,options)=>{call={url,options};return Response.json({allowed:true});};
  await publishFeedPoll('https://api.test','token',' Question? ',[' Home ',' Away '],request);
  assert.equal(call.url,'https://api.test/api/hoopfeed/moderate');assert.equal(call.options.headers.Authorization,'Bearer token');assert.equal(call.options.cache,'no-store');assert.equal(call.options.redirect,'error');
  assert.deepEqual(Object.fromEntries(call.options.body),{kind:'post',text:'Question?',post_kind:'poll',poll_options:'["Home","Away"]',audience:'community'});
  for(const options of [[],['one'],['one','two','three','four','five'],['Home',' home '],['a',''],['a','b'.repeat(61)],[1,'b']])assert.throws(()=>validatedPollOptions(options));
  await assert.rejects(publishFeedPoll('https://api.test','token','',['a','b'],request));
  await assert.rejects(publishFeedPoll('https://api.test','token','Question',['a','b'],async()=>Response.json({allowed:false,message:'Moderation declined'},{status:400})),/Moderation declined/);
  await assert.rejects(publishFeedPoll('https://api.test','token','Question',['a','b'],async()=>Response.json({allowed:'true'})),/could not be confirmed/);
});
test('feed uses approved unexpired rows, deterministic keyset pages and viewer-only archives', async () => {
  const calls = [];
  const rows = Array.from({length:21}, (_,i) => post(i));
  rows[1].expires_at = '2026-11-18T11:00:00Z';
  const db = signedClient(async (input, options) => {
    const url = new URL(String(input)); calls.push({url,options});
    return Response.json(url.pathname.endsWith('/feed_posts') ? rows : [{post_id:id(0)}]);
  });
  const page = await readFeedPage(db, uid, undefined, true, now);
  assert.equal(page.posts.length,18);
  assert.equal(page.posts[0].profiles.display_name,'Member');
  assert.deepEqual(page.next, {id:id(19),created_at:rows[19].created_at});
  const query=calls[0].url.searchParams;
  assert.equal(query.get('status'),'eq.approved');
  assert.equal(query.get('or'),'(expires_at.is.null,expires_at.gt.2026-11-18T12:00:00.000Z)');
  assert.equal(query.get('order'),'created_at.desc,id.desc');
  assert.equal(query.get('limit'),'21');
  assert.equal(query.get('video_url'),'not.is.null');
  assert.ok(!/email|subscription|salary/.test(query.get('select')));
  assert.equal(calls[1].url.searchParams.get('user_id'),`eq.${uid}`);
  assert.ok(!calls[1].url.searchParams.get('post_id').includes(id(20)));
  calls.length=0;
  await readFeedPage(db,uid,page.next,false,now);
  assert.ok(calls[0].url.searchParams.getAll('or')[1].includes(`id.lt.${id(19)}`));
});
test('Home preview projects text-only first-20 candidates and keeps Feed archive/expiry ordering',async()=>{
  const calls=[];
  const rows=Array.from({length:20},(_,i)=>({...post(i),video_url:i===2?'private/video.mp4':null}));
  rows[1].expires_at='2026-11-18T11:00:00Z';
  const db=signedClient(async(input,options)=>{
    const url=new URL(String(input));calls.push({url,options});
    return Response.json(url.pathname.endsWith('/feed_posts')?rows:[{post_id:id(0)}]);
  });
  const preview=await readHomeFeedPreview(db,uid,now);
  assert.deepEqual(preview,[
    {id:id(2),created_at:rows[2].created_at,body:'Fixture',hasVideo:true,profiles:{display_name:'Member'}},
    {id:id(3),created_at:rows[3].created_at,body:'Fixture',hasVideo:false,profiles:{display_name:'Member'}},
  ]);
  assert.equal(calls.length,2);
  const q=calls[0].url.searchParams;
  assert.equal(q.get('status'),'eq.approved');assert.equal(q.get('or'),'(expires_at.is.null,expires_at.gt.2026-11-18T12:00:00.000Z)');
  assert.equal(q.get('order'),'created_at.desc,id.desc');assert.equal(q.get('limit'),'20');
  assert.equal(q.get('select'),'id,author_id,body,video_url,created_at,expires_at,profiles:profiles!feed_posts_author_id_fkey(display_name)');
  assert.equal(calls[1].url.searchParams.get('user_id'),`eq.${uid}`);
  assert.ok(calls[1].url.searchParams.get('post_id').includes(id(19)));
  assert.ok(!calls[1].url.searchParams.get('post_id').includes(id(20)));
  assert.ok(calls.every(call=>new Headers(call.options.headers).get('authorization')==='Bearer fixture-viewer'));
  assert.ok(!JSON.stringify(preview).includes('private/video.mp4'));
  await assert.rejects(readHomeFeedPreview(signedClient(async(input)=>String(input).includes('archives')?Response.json({message:'denied'},{status:403}):Response.json([post(1)])),uid,now),/Saved feed preferences unavailable/);
});
test('Home preview deadline aborts its scoped request and never starts archive read',async()=>{
  const parent=new AbortController();let calls=0;let started;
  const waiting=new Promise(resolve=>{started=resolve});
  const db=signedClient(async(input,options)=>{
    calls++;started();
    return new Promise((_,reject)=>{
      if(options.signal.aborted)return reject(new DOMException('Aborted','AbortError'));
      options.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});
    });
  });
  const pending=readHomeFeedPreview(db,uid,now,parent.signal);
  await waiting;parent.abort();
  await assert.rejects(pending);
  assert.equal(calls,1);
  const stopped=new AbortController();stopped.abort();
  await assert.rejects(readHomeFeedPreview(db,uid,now,stopped.signal));
  assert.equal(calls,1);
});
test('invalid cursors and identities fail before querying; unavailable archives fail closed', async () => {
  let count=0;const db=signedClient(async()=>{count++;return Response.json([]);});
  for(const cursor of [{id:id(1),created_at:'2026-11-18T00:00:00Z),status.eq.hidden'}, {id:'bad',created_at:now.toISOString()}]) await assert.rejects(readFeedPage(db,uid,cursor));
  await assert.rejects(readFeedPage(db,'other'));
  assert.equal(count,0);
  await assert.rejects(readFeedPage(signedClient(async input=>String(input).includes('archives')?Response.json({message:'denied'},{status:403}):Response.json([post(1)])),uid));
});
test('shared posts and comments preserve exact targets, expiry, own archive and bounded paging',async()=>{
  const calls=[];
  const db=signedClient(async input=>{const u=new URL(String(input));calls.push(u);return Response.json(u.pathname.endsWith('/feed_posts')?post(1):u.pathname.endsWith('/feed_post_comments')?Array.from({length:51},(_,i)=>({...post(i),parent_id:null})):null);});
  assert.equal((await readSharedFeedPost(db,uid,id(1),now)).id,id(1));
  assert.equal(calls[0].searchParams.get('id'),`eq.${id(1)}`);
  assert.equal(calls[1].searchParams.get('user_id'),`eq.${uid}`);
  db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:"fixture-viewer"}},error:null});
  const result=await readFeedComments(db,id(1),50,uid);
  assert.equal(result.comments.length,50);assert.equal(result.more,true);
  assert.equal(calls[2].searchParams.get('post_id'),`eq.${id(1)}`);
  assert.equal(calls[2].searchParams.get('offset'),'50');assert.equal(calls[2].searchParams.get('limit'),'51');
  const expired=signedClient(async()=>Response.json({...post(1),expires_at:now.toISOString()}));
  assert.equal(await readSharedFeedPost(expired,uid,id(1),now),null);
});
test('posts and replies use existing moderation, strict success and allowlisted published comment',async()=>{
  const requests=[];
  const request=async(url,options)=>{requests.push({url,options});return Response.json({allowed:true,comment:{...post(2),post_id:id(1),parent_id:id(0),secret:'discard'}});};
  await moderateFeedText('https://api.test','token','post','  Hello  ',undefined,request);
  assert.equal(requests[0].options.body.get('text'),'Hello');
  assert.equal(requests[0].options.body.get('audience'),'community');
  const comment=await moderateFeedText('https://api.test','token','comment','Reply',id(1),request,id(0));
  assert.equal(comment.parent_id,id(0));assert.equal(comment.secret,undefined);assert.equal(comment.profiles,null);
  assert.equal(requests[1].options.body.get('parent_id'),id(0));
  for(const {url,options} of requests){assert.equal(url,'https://api.test/api/hoopfeed/moderate');assert.equal(options.headers.Authorization,'Bearer token');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');}
  await assert.rejects(moderateFeedText('https://api.test','token','comment','x',id(1),async()=>Response.json({allowed:'true'})));
  await assert.rejects(moderateFeedText('https://api.test','token','post','x'.repeat(2001),undefined,request));
  await assert.rejects(moderateFeedText('http://api.test','token','post','x',undefined,request));
  assert.equal(requests.length,2);
});
test('media accepts only authorized signed URLs from the configured project',async()=>{
  let calls=0;
  const run=url=>authorizedFeedMedia('https://api.test','https://fixture.supabase.co','token',id(1),'protected/path',undefined,async(_,options)=>{
    calls++;assert.deepEqual(JSON.parse(options.body),{post_id:id(1),media_url:'protected/path'});assert.equal(options.cache,'no-store');return Response.json({url});
  });
  assert.equal(await run('https://fixture.supabase.co/storage/v1/object/sign/feed/photo?token=test'),'https://fixture.supabase.co/storage/v1/object/sign/feed/photo?token=test');
  for(const url of ['https://evil.test/storage/v1/object/sign/x','https://fixture.supabase.co/storage/v1/object/public/x','http://fixture.supabase.co/storage/v1/object/sign/x'])await assert.rejects(run(url));
  await assert.rejects(authorizedFeedMedia('https://api.test','https://fixture.supabase.co/path','token',id(1),'ref',undefined,async()=>{calls++;}));
  assert.equal(calls,4);
});
test('checks and bookmarks remain scoped to caller, and counts come from actual RPC',async()=>{
  const calls=[];
  const db=signedClient(async(input,options)=>{const url=new URL(String(input));calls.push({url,options});return options.method==='DELETE'||options.method==='POST'&&!url.pathname.includes('/rpc/')?new Response(null,{status:204}):Response.json(url.pathname.includes('/rpc/')?[{post_id:id(1),checks_count:3,checked_by_me:false}]:[{post_id:id(1)},{post_id:id(2)}]);});
  assert.equal((await toggleFeedCheck(db,uid,id(1),true))[0].checks_count,3);
  assert.equal(calls[0].url.searchParams.get('user_id'),`eq.${uid}`);assert.equal(calls[0].url.searchParams.get('post_id'),`eq.${id(1)}`);
  assert.equal(calls[1].url.pathname,'/rest/v1/rpc/get_hoopfeed_check_totals');
  await toggleFeedCheck(db,uid,id(1),false);
  assert.deepEqual(JSON.parse(calls[2].options.body),{user_id:uid,post_id:id(1)});
  assert.deepEqual(await readFeedSaved(db,uid,[id(1)]),[id(1)]);
  assert.equal(calls[4].url.searchParams.get('user_id'),`eq.${uid}`);
});
test('votes and bookmarks use server permission checks and reject invalid inputs before request',async()=>{
  const calls=[];const request=async(url,options)=>{calls.push(options.body);return Response.json({allowed:true});};
  await feedAction('https://api.test','token','vote',id(1),2,request);
  await feedAction('https://api.test','token','bookmark',id(1),false,request);
  assert.equal(calls[0].get('option_index'),'2');assert.equal(calls[1].get('saved'),'false');
  for(const [kind,value]of[['vote',-1],['vote',6],['bookmark',1]])await assert.rejects(feedAction('https://api.test','token',kind,id(1),value,request));
  assert.equal(calls.length,2);
  await assert.rejects(feedAction('https://api.test','token','vote',id(1),1,async()=>Response.json({allowed:false},{status:403})));
});

test('a post with zero Checks remains usable after a successful empty aggregate RPC',async()=>{
  const calls=[];
  const db=signedClient(async(input,options)=>{
    const url=new URL(String(input));calls.push({url,options});
    return Response.json([]);
  });
  assert.deepEqual(await readFeedChecks(db,[id(1),id(2)],uid),[
    {post_id:id(1),checks_count:0,checked_by_me:false},
    {post_id:id(2),checks_count:0,checked_by_me:false},
  ]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url.pathname,'/rest/v1/rpc/get_hoopfeed_check_totals');
  assert.deepEqual(JSON.parse(calls[0].options.body),{post_ids:[id(1),id(2)]});
  assert.deepEqual(await readFeedChecks(db,[],uid),[]);
  assert.equal(calls.length,1,'An empty feed does not query Checks');
});

test('Check totals preserve real RPC counts and fill only omitted zero-count posts',async()=>{
  const db=signedClient(async()=>Response.json([{post_id:id(2),checks_count:'3',checked_by_me:true}]));
  assert.deepEqual(await readFeedChecks(db,[id(1),id(2)],uid),[
    {post_id:id(1),checks_count:0,checked_by_me:false},
    {post_id:id(2),checks_count:3,checked_by_me:true},
  ]);
});

test('failed or malformed Check totals never become invented zero counts',async()=>{
  const failed=signedClient(async()=>Response.json({message:'Permission denied'},{status:403}));
  await assert.rejects(readFeedChecks(failed,[id(1)],uid),/Checks unavailable/);
  for(const rows of [
    null,
    [{post_id:id(1),checks_count:-1,checked_by_me:false}],
    [{post_id:id(1),checks_count:'not-a-number',checked_by_me:false}],
    [{post_id:id(1),checks_count:2,checked_by_me:'true'}],
    [{post_id:id(2),checks_count:2,checked_by_me:false}],
    [{post_id:id(1),checks_count:1,checked_by_me:true},{post_id:id(1),checks_count:1,checked_by_me:true}],
  ]) {
    const db=signedClient(async()=>Response.json(rows));
    await assert.rejects(readFeedChecks(db,[id(1)],uid));
  }
});

test('a signed-in owner can delete only their own post and receives a confirmed row', async()=>{
  const calls=[];
  const db=signedClient(async(input,options)=>{
    const url=new URL(String(input));calls.push({url,options});
    return Response.json([{id:id(1)}]);
  });
  await deleteOwnedFeedPost(db,uid,id(1));
  assert.equal(calls.length,1);
  assert.equal(calls[0].options.method,'DELETE');
  assert.equal(calls[0].url.pathname,'/rest/v1/feed_posts');
  assert.equal(calls[0].url.searchParams.get('id'),`eq.${id(1)}`);
  assert.equal(calls[0].url.searchParams.get('author_id'),`eq.${uid}`);
  assert.equal(calls[0].url.searchParams.get('select'),'id');
});

test('delete never claims success on RLS denial, zero-row response, wrong identity or invalid ids',async()=>{
  const denied=signedClient(async()=>Response.json({message:'permission denied'},{status:403}));
  await assert.rejects(deleteOwnedFeedPost(denied,uid,id(1)),/could not be deleted/);
  const missing=signedClient(async()=>Response.json([]));
  await assert.rejects(deleteOwnedFeedPost(missing,uid,id(1)),/could not be deleted/);
  const wrong=signedClient(async()=>Response.json([{id:id(2)}]));
  await assert.rejects(deleteOwnedFeedPost(wrong,uid,id(1)),/could not be deleted/);
  let calls=0;
  const noNetwork=signedClient(async()=>{calls++;return Response.json([]);});
  await assert.rejects(deleteOwnedFeedPost(noNetwork,'bad',id(1)));
  await assert.rejects(deleteOwnedFeedPost(noNetwork,uid,'bad'));
  assert.equal(calls,0);
});

test('share delivery sends only the two IDs and requires explicit server acknowledgement',async()=>{
  const calls=[];const request=async(url,options)=>{calls.push({url,options});return Response.json({ok:true});};
  await sendFeedShare('https://api.test','token',id(1),id(2),undefined,request);
  assert.equal(calls[0].url,'https://api.test/api/hoopfeed/share');
  assert.equal(calls[0].options.headers.Authorization,'Bearer token');
  assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.cache,'no-store');
  assert.deepEqual(JSON.parse(calls[0].options.body),{post_id:id(1),recipient_id:id(2)});
  await assert.rejects(sendFeedShare('https://api.test','token',id(1),'bad',undefined,request));assert.equal(calls.length,1);
  await assert.rejects(sendFeedShare('https://api.test','token',id(1),id(2),undefined,async()=>Response.json({ok:false,message:'Not eligible'},{status:403})),/Not eligible/);
  await assert.rejects(sendFeedShare('https://api.test','token',id(1),id(2),undefined,async()=>Response.json({ok:'true'})),/could not be confirmed/);
});

test("optional post location is explicitly entered, bounded, and never attached to comments",async()=>{
  const requests=[];const request=async(url,options)=>{requests.push(options.body);return Response.json({allowed:true});};
  await moderateFeedText("https://api.test","token","post","Hello",undefined,request,undefined,"  Arena  ");
  await publishFeedPoll("https://api.test","token","Question?",["A","B"],request,"  City  ");
  assert.equal(requests[0].get("post_location"),"Arena");assert.equal(requests[1].get("post_location"),"City");
  assert.equal(requests[0].has("share_country"),false);
  await assert.rejects(moderateFeedText("https://api.test","token","comment","Reply",id(1),request,undefined,"City"));
  await assert.rejects(publishFeedPoll("https://api.test","token","Question?",["A","B"],request,"x".repeat(101)));
  assert.equal(requests.length,2);
});

test('saved library uses owner bookmarks and rechecks current post access without storing bodies',async()=>{
 const calls=[];const bookmark=(n)=>({post_id:id(n),created_at:post(n).created_at});
 const db=client(async(input,options)=>{
  const url=new URL(String(input));calls.push({url,options});
  const table=url.pathname.split('/').pop();
  if(table==='feed_post_bookmarks')return Response.json(Array.from({length:21},(_,i)=>bookmark(i)));
  if(table==='feed_posts')return Response.json([post(0),{...post(1),expires_at:now.toISOString()},post(2),{...post(3),author_id:id(99)},post(4)]);
  if(table==='feed_post_archives')return Response.json([{post_id:id(2)}]);
  if(table==='user_blocks')return Response.json([{blocked_id:id(99)}]);
  throw Error('Unexpected request');
 });
 db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:'fixture-owner-token'}},error:null});
 const page=await readSavedFeedPage(db,uid,undefined,now);
 assert.deepEqual(page.posts.map(row=>row.id),[id(0),id(4)]);
 assert.deepEqual(page.next,{id:id(19),created_at:post(19).created_at});
 assert.equal(calls[0].url.searchParams.get('user_id'),'eq.'+uid);
 assert.equal(calls[0].url.searchParams.get('order'),'created_at.desc,post_id.desc');
 assert.equal(calls[0].url.searchParams.get('limit'),'21');
 assert.equal(calls[1].url.searchParams.get('status'),'eq.approved');
 assert.ok(!calls[1].url.searchParams.get('id').includes(id(20)));
 assert.ok(calls.every(call=>call.options.headers.get('Authorization')==='Bearer fixture-owner-token'));
 assert.equal(calls.find(call=>call.url.pathname.endsWith('/feed_post_archives')).url.searchParams.get('user_id'),'eq.'+uid);
 assert.equal(calls.find(call=>call.url.pathname.endsWith('/user_blocks')).url.searchParams.get('blocker_id'),'eq.'+uid);
 calls.length=0;await readSavedFeedPage(db,uid,page.next,now);
 assert.ok(calls[0].url.searchParams.get('or').includes('post_id.lt.'+id(19)));
});
test('saved library fails closed for missing sessions, identity switches and blocked-list errors',async()=>{
 let calls=0;const db=client(async input=>{
  calls++;const table=new URL(String(input)).pathname.split('/').pop();
  if(table==='feed_post_bookmarks')return Response.json([{post_id:id(1),created_at:post(1).created_at}]);
  if(table==='feed_posts')return Response.json([post(1)]);
  if(table==='feed_post_archives')return Response.json([]);
  if(table==='user_blocks')return Response.json({message:'denied'},{status:403});
  throw Error('Unexpected request');
 });
 db.auth.getSession=async()=>({data:{session:null},error:null});
 await assert.rejects(readSavedFeedPage(db,uid,undefined,now));assert.equal(calls,0);
 db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:'fixture-owner-token'}},error:null});
 await assert.rejects(readSavedFeedPage(db,uid,undefined,now),/access could not be verified/);
 const empty=client(async()=>Response.json([]));let reads=0;
 empty.auth.getSession=async()=>({data:{session:{user:{id:++reads===1?uid:id(99)},access_token:'fixture-owner-token'}},error:null});
 await assert.rejects(readSavedFeedPage(empty,uid,undefined,now),/Account changed/);
});

test('moderation deadline settles a stalled network or body even when abort is ignored',async()=>{
 for(const stage of ['fetch','body']){
  let signal,entered=0;
  const result=withFeedMutationDeadline(async current=>{
   signal=current;entered++;
   const response=stage==='fetch'?await new Promise(()=>{}):{json:()=>new Promise(()=>{})};
   return response.json();
  },10);
  await assert.rejects(result,/could not be confirmed.*Refresh before retrying/);
  assert.equal(entered,1);
  assert.equal(signal.aborted,true);
 }
});
test('all moderated mutations use a bounded request and retain exact publication identity',async()=>{
 const publicationId=id(90),calls=[];
 const request=async(url,options)=>{calls.push(options);return Response.json({allowed:false,message:'Retry unchanged draft'},{status:409});};
 const actions=[
  ()=>moderateFeedText('https://api.test','token','post','Post',undefined,request,undefined,'',publicationId),
  ()=>moderateFeedText('https://api.test','token','comment','Reply',id(1),request,id(2),'',publicationId),
  ()=>publishFeedPoll('https://api.test','token','Poll?',['A','B'],request,'',publicationId),
  ()=>feedAction('https://api.test','token','vote',id(1),1,request),
  ()=>feedAction('https://api.test','token','bookmark',id(1),true,request)
 ];
 for(const action of actions)await assert.rejects(action(),/Retry unchanged draft/);
 assert.equal(calls.length,5);
 for(const call of calls){assert.ok(call.signal instanceof AbortSignal);assert.equal(call.signal.aborted,true);assert.equal(call.redirect,'error');assert.equal(call.headers.Authorization,'Bearer token');}
 for(const call of calls.slice(0,3))assert.equal(call.body.get('publication_id'),publicationId);
});

test("comment reader pins bearer and rejects changed session and invalid pages",async()=>{
  let seen=0, currentToken="first-token", switchDuringRead=false;
  let responseRows=[{...post(1),parent_id:null}];
  const db=client(async(input,options)=>{
    seen++; assert.equal(new Headers(options.headers).get("authorization"),"Bearer first-token");
    if(switchDuringRead)currentToken="replacement-token";
    return Response.json(responseRows);
  });
  db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:currentToken}},error:null});
  assert.equal((await readFeedComments(db,id(1),0,uid)).comments.length,1);
  await assert.rejects(readFeedComments(db,id(1),0,id(3)),/Sign in again/);
  assert.equal(seen,1);
  switchDuringRead=true;
  await assert.rejects(readFeedComments(db,id(1),0,uid),/Account changed/);
  switchDuringRead=false;currentToken="first-token";
  responseRows=[{...post(1),parent_id:null},{...post(1),parent_id:null}];
  await assert.rejects(readFeedComments(db,id(1),0,uid),/Invalid comments/);
  responseRows=[{...post(1),parent_id:"bad"}];
  await assert.rejects(readFeedComments(db,id(1),0,uid),/Invalid comments/);
  await assert.rejects(readFeedComments(db,id(1),Number.MAX_SAFE_INTEGER,uid),/Invalid comment request/);
});

test("regular and shared feed reads pin both queries and reject changed sessions",async()=>{
 let token="first-token",calls=0;
 const db=signedClient(async(input,options)=>{
   assert.equal(new Headers(options.headers).get("authorization"),"Bearer first-token");
   calls++;
   if(calls===1){token="replacement-token";return Response.json([post(1)]);}
   return Response.json([]);
 });
 db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:token}},error:null});
 await assert.rejects(readFeedPage(db,uid,undefined,false,now),/Account changed/);
 assert.equal(calls,2);
 await assert.rejects(readSharedFeedPost(db,id(3),id(1),now),/Sign in again/);
 assert.equal(calls,2);
});

test("initial Explore and Saved authentication is bounded and late sessions cannot start reads",async t=>{
 t.mock.timers.enable({apis:["setTimeout"]});
 try {
  for(const mode of ["explore","saved"]){
   let calls=0,resolveSession;
   const db=client(async()=>{calls++;return Response.json([]);});
   db.auth.getSession=()=>new Promise(resolve=>{resolveSession=resolve;});
   const pending=mode==="explore"?readExploreFeedPage(db,uid,"all","","posts",undefined,now):readSavedFeedPage(db,uid,undefined,now);
   const rejection=assert.rejects(pending,/did not finish loading/);
   t.mock.timers.tick(12000);
   await rejection;
   resolveSession({data:{session:{user:{id:uid},access_token:"fixture-token"}},error:null});
   await Promise.resolve();await Promise.resolve();
   assert.equal(calls,0);
  }
 } finally {t.mock.timers.reset();}
});
test("shared post rejects a response for a different post before archive lookup",async()=>{
 let calls=0;
 const db=signedClient(async()=>{calls++;return Response.json(post(2));});
 assert.equal(await readSharedFeedPost(db,uid,id(1),now),null);
 assert.equal(calls,1);
});

test("Checks, bookmarks, polls and deletion pin the initiating caller and reject a replaced session",async()=>{
 const operations=[
   db=>readFeedChecks(db,[id(1)],uid),
   db=>readFeedSaved(db,uid,[id(1)]),
   db=>readPollTotals(db,id(1),uid),
   db=>toggleFeedCheck(db,uid,id(1),true),
   db=>deleteOwnedFeedPost(db,uid,id(1)),
   db=>deleteOwnedFeedComment(db,uid,id(2),id(1)),
 ];
 for(const operation of operations){
   let calls=0,token="fixture-viewer";
   const db=signedClient(async(input,options)=>{
     calls++; assert.equal(new Headers(options.headers).get("Authorization"),"Bearer fixture-viewer");
     token="replacement-viewer";
     const path=new URL(String(input)).pathname;
     if(path.endsWith("/feed_posts")||path.endsWith("/feed_post_comments"))return Response.json([{id:id(1)}]);
     if(options.method==="DELETE")return new Response(null,{status:204});
     return Response.json([]);
   });
   db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:token}},error:null});
   await assert.rejects(operation(db),/Account changed/);
   assert.ok(calls>=1);
   calls=0;
   db.auth.getSession=async()=>({data:{session:{user:{id:id(9)},access_token:"other"}},error:null});
   await assert.rejects(operation(db),/Sign in again/);
   assert.equal(calls,0);
 }
});


test("malformed saved visibility data never reveals unverified posts",async()=>{
 for(const [table,bad] of [["feed_post_bookmarks",null],["feed_posts",null],["feed_posts",[post(1),post(1)]],["feed_post_archives",null],["feed_post_archives",[{post_id:id(9)}]],["user_blocks",null],["user_blocks",[{blocked_id:"invalid"}]]]){
  const db=signedClient(async input=>{
   const name=new URL(String(input)).pathname.split("/").pop();
   const values={feed_post_bookmarks:[{post_id:id(1),created_at:post(1).created_at}],feed_posts:[post(1)],feed_post_archives:[],user_blocks:[]};
   return Response.json(name===table?bad:values[name]);
  });
  await assert.rejects(readSavedFeedPage(db,uid,undefined,now));
 }
});
test("HoopFeed rejects malformed credentials before transport across reads and writes",async()=>{
 for(const token of ["","two tokens","x".repeat(16385)]){
  let calls=0;const request=async()=>{calls++;throw Error("Unexpected request");};
  const db=client(request);db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:token}},error:null});
  for(const op of [()=>readFeedPage(db,uid),()=>readSavedFeedPage(db,uid),()=>readExploreFeedPage(db,uid,"all","","posts"),()=>readFeedComments(db,id(1),0,uid),()=>moderateFeedText("https://api.test",token,"post","Hello",undefined,request),()=>publishFeedPoll("https://api.test",token,"Question",["A","B"],request),()=>feedAction("https://api.test",token,"bookmark",id(1),true,request),()=>authorizedFeedMedia("https://api.test","https://fixture.supabase.co",token,id(1),"ref",undefined,request),()=>sendFeedShare("https://api.test",token,id(1),id(2),undefined,request)])await assert.rejects(op());
  assert.equal(calls,0);
 }
});
test("canceled media and share operations cannot acknowledge late responses",async()=>{
 for(const mode of ["media","share"]){
  const controller=new AbortController();let calls=0;
  const run=()=>mode==="media"?authorizedFeedMedia("https://api.test","https://fixture.supabase.co","token",id(1),"ref",controller.signal,request):sendFeedShare("https://api.test","token",id(1),id(2),controller.signal,request);
  const request=async()=>{calls++;controller.abort();return Response.json({ok:true,url:"https://fixture.supabase.co/storage/v1/object/sign/feed/photo?token=test"});};
  await assert.rejects(run());await assert.rejects(run());assert.equal(calls,1);
 }
});


test("feed media and share settle if fetch or JSON ignores cancellation",async()=>{
 for(const mode of ["media","share"])for(const stage of ["fetch","json"]){
  const controller=new AbortController();let enter,release,calls=0,parsed=0;
  const entered=new Promise(resolve=>{enter=resolve;});
  const stall=()=>{enter();return new Promise(resolve=>{release=resolve;});};
  const request=async()=>{calls++;return stage==="fetch"?stall():{ok:true,json:()=>{parsed++;return stall();}};};
  const pending=mode==="media"?authorizedFeedMedia("https://api.test","https://fixture.supabase.co","token",id(1),"ref",controller.signal,request):sendFeedShare("https://api.test","token",id(1),id(2),controller.signal,request);
  const rejected=assert.rejects(pending,/could not be (verified|confirmed)/);
  await entered;controller.abort();await rejected;
  release(stage==="fetch"?{ok:true,json:()=>{parsed++;return Promise.resolve({});}}:{});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);assert.equal(parsed,stage==="json"?1:0);
 }
});

test('post-vote totals can refresh after same-session token rotation, not a new login',()=>{
 const session='33333333-3333-4333-8333-333333333333';
 const jwt=(sid,nonce)=>'e30.'+Buffer.from(JSON.stringify({session_id:sid,nonce})).toString('base64url')+'.fixture';
 const first=jwt(session,1), rotated=jwt(session,2);
 assert.equal(canRefreshPollAfterVote(uid,first,{user:{id:uid},access_token:rotated}),true);
 assert.equal(canRefreshPollAfterVote(uid,first,{user:{id:uid},access_token:jwt('44444444-4444-4444-8444-444444444444',2)}),false);
 assert.equal(canRefreshPollAfterVote(uid,first,{user:{id:id(1)},access_token:rotated}),false);
 assert.equal(canRefreshPollAfterVote(uid,first,{user:{id:uid},access_token:'unprovable'}),false);
 assert.equal(canRefreshPollAfterVote(uid,first,null),false);
 assert.equal(canRefreshPollAfterVote(uid,first,{user:{id:uid},access_token:first}),true);
});

test('native repost and quote require a distinct permanent-post acknowledgement', async () => {
  for (const text of ['', ' Great finish ']) {
    const result = await repostFeedPost('https://api.test', 'token', id(1), text, async (url, options) => {
      assert.equal(url, 'https://api.test/api/hoopfeed/moderate');
      assert.equal(options.headers.Authorization, 'Bearer token');
      assert.deepEqual(Object.fromEntries(options.body), text ? {kind:'quote', post_id:id(1), text:text.trim()} : {kind:'share', post_id:id(1)});
      return Response.json({allowed:true,post_id:id(2),expires_at:null});
    });
    assert.equal(result,id(2));
  }
  for (const receipt of [{allowed:false}, {allowed:true}, {allowed:true,post_id:id(1),expires_at:null}, {allowed:true,post_id:id(2),expires_at:'2026-12-10'}]) {
    await assert.rejects(repostFeedPost('https://api.test','token',id(1),'quote',async()=>Response.json(receipt)));
  }
});

test('feed reads tolerate same-session token rotation, reject replacement sessions and foreign accounts', async () => {
  const sid = '55555555-5555-4555-8555-555555555555', otherSid = '66666666-6666-4666-8666-666666666666', otherUser = '99999999-9999-4999-8999-999999999999';
  const jwt = (session_id, serial) => 'e30.' + Buffer.from(JSON.stringify({ session_id, serial })).toString('base64url') + '.fixture';
  const first = jwt(sid, 0);
  const rotatingClient = (next, nextUser = uid) => {
    let reads = 0;
    const db = client(async input => {
      const url = new URL(String(input));
      return Response.json(url.pathname.endsWith('/feed_post_archives') ? [] : [post(1)]);
    });
    db.auth.getSession = async () => {
      reads++;
      return reads === 1
        ? { data: { session: { user: { id: uid }, access_token: first } }, error: null }
        : { data: { session: { user: { id: nextUser }, access_token: next } }, error: null };
    };
    return db;
  };
  const page = await readFeedPage(rotatingClient(jwt(sid, 1)), uid, undefined, false, now);
  assert.equal(page.posts.length, 1);
  await assert.rejects(readFeedPage(rotatingClient(jwt(otherSid, 1)), uid, undefined, false, now), /Account changed/);
  await assert.rejects(readFeedPage(rotatingClient(jwt(sid, 1), otherUser), uid, undefined, false, now), /Account changed/);
});

test('received feed shares are recipient-only reference rows and reject mismatched owners', async()=>{
  const calls=[];
  const valid={id:id(4),post_id:id(1),recipient_id:uid,created_at:now.toISOString()};
  const db=signedClient(async(input,options)=>{calls.push({url:new URL(String(input)),options});return Response.json([valid,{...valid,id:id(5)}]);});
  assert.deepEqual(await readReceivedFeedShares(db,uid),[{postId:id(1),createdAt:now.toISOString()}]);
  assert.equal(calls[0].url.pathname,'/rest/v1/hoopfeed_post_shares');
  assert.equal(calls[0].url.searchParams.get('recipient_id'),'eq.'+uid);
  assert.equal(calls[0].url.searchParams.get('select'),'id,post_id,recipient_id,created_at');
  assert.equal(calls[0].url.searchParams.get('limit'),'100');
  await assert.rejects(readReceivedFeedShares(signedClient(async()=>Response.json([{...valid,recipient_id:id(8)}])),uid));
  await assert.rejects(readReceivedFeedShares(signedClient(async()=>Response.json([valid,valid])),uid));
  await assert.rejects(readReceivedFeedShares(signedClient(async()=>Response.json([{...valid,post_id:'invalid'}])),uid));
  const changed=signedClient(async()=>Response.json([valid]));let reads=0;
  changed.auth.getSession=async()=>({data:{session:{user:{id:reads++===0?uid:id(9)},access_token:'fixture-viewer'}},error:null});
  await assert.rejects(readReceivedFeedShares(changed,uid));
});

test("owner comment deletion pins comment, post, owner and session and demands an exact receipt", async()=>{
 const comment=id(5), post=id(6);
 for(const response of [[{id:comment}],[],[{id:id(9)}],[{id:comment},{id:comment}]]){
  let calls=0;
  const db=signedClient(async(input,options)=>{
   calls++;
   const url=new URL(String(input));
   assert.ok(url.pathname.endsWith("/feed_post_comments"));
   assert.equal(options.method,"DELETE");
   assert.equal(url.searchParams.get("id"),"eq."+comment);
   assert.equal(url.searchParams.get("post_id"),"eq."+post);
   assert.equal(url.searchParams.get("author_id"),"eq."+uid);
   assert.equal(new Headers(options.headers).get("Authorization"),"Bearer fixture-viewer");
   return Response.json(response);
  });
  if(response.length===1&&response[0].id===comment)await deleteOwnedFeedComment(db,uid,post,comment);
  else await assert.rejects(deleteOwnedFeedComment(db,uid,post,comment),/could not be deleted/);
  assert.equal(calls,1);
  await assert.rejects(deleteOwnedFeedComment(db,uid,post,"invalid"),/Invalid/);
  assert.equal(calls,1);
 }
});

test('following uses the signed viewer graph, approved person posts and owner archives', async () => {
  const followed=id(98);
  const calls=[];
  const db=signedClient(async (input, options)=>{
    const u=new URL(String(input));calls.push(u);
    assert.equal(new Headers(options.headers).get('Authorization'),'Bearer fixture-viewer');
    if (u.pathname.endsWith('/follow_relationships')) {
      assert.equal(u.searchParams.get('follower_id'),`eq.${uid}`);
      assert.equal(u.searchParams.get('target_type'),'in.(player,fan)');
      return Response.json([{follower_id:uid,target_id:followed,target_type:'fan'}]);
    }
    if (u.pathname.endsWith('/feed_posts')) {
      assert.equal(u.searchParams.get('status'),'eq.approved');
      assert.equal(u.searchParams.get('post_kind'),'neq.story');
      assert.equal(u.searchParams.get('author_id'),`in.(${uid},${followed})`);
      return Response.json([{...post(0),author_id:followed},{...post(1)}]);
    }
    assert.equal(u.searchParams.get('user_id'),`eq.${uid}`);
    return Response.json([{post_id:id(1)}]);
  });
  const {posts,next}=await readFollowingFeedPage(db,uid,undefined,now);
  assert.deepEqual(posts.map(row=>row.author_id),[followed]);
  assert.equal(next,null);
  assert.equal(calls.length,3);
});
test('canonical account follows are included only with the reviewed client flag', async () => {
  const followed=id(98);
  const db=signedClient(async (input,options)=>{
    const u=new URL(String(input));
    assert.equal(new Headers(options.headers).get('Authorization'),'Bearer fixture-viewer');
    if(u.pathname.endsWith('/follow_relationships')){
      assert.equal(u.searchParams.get('target_type'),'in.(player,fan,account)');
      return Response.json([{follower_id:uid,target_id:followed,target_type:'account'},{follower_id:uid,target_id:followed,target_type:'fan'}]);
    }
    if(u.pathname.endsWith('/feed_posts')){
      assert.equal(u.searchParams.get('author_id'),`in.(${uid},${followed})`);
      assert.equal(u.searchParams.get('status'),'eq.approved');
      return Response.json([{...post(0),author_id:followed}]);
    }
    return Response.json([]);
  });
  assert.deepEqual((await readFollowingFeedPage(db,uid,undefined,now,undefined,true)).posts.map(p=>p.author_id),[followed]);
  const dark=signedClient(async()=>Response.json([{follower_id:uid,target_id:followed,target_type:'account'}]));
  await assert.rejects(readFollowingFeedPage(dark,uid,undefined,now,undefined,false),/Following unavailable/);
});
test('following lookup errors never fall back to unrelated posts', async () => {
  for (const body of [
    [{follower_id:id(99),target_id:id(98),target_type:'fan'}],
    [{follower_id:uid,target_id:id(98),target_type:'team'}],
    null,
  ]) {
    const paths=[];
    const db=signedClient(async input=>{paths.push(new URL(String(input)).pathname);return Response.json(body);});
    await assert.rejects(readFollowingFeedPage(db,uid,undefined,now),/Following unavailable/);
    assert.deepEqual(paths,['/rest/v1/follow_relationships']);
  }
  const db=signedClient(async input=>new URL(String(input)).pathname.endsWith('/follow_relationships')
    ? Response.json([]):Response.json([{...post(0),author_id:id(98)}]));
  await assert.rejects(readFollowingFeedPage(db,uid,undefined,now),/Following unavailable/);
});
test('following batches preserve the server microsecond timestamp before applying the next cursor', async () => {
  const graph=Array.from({length:82},(_,i)=>({follower_id:uid,target_id:id(i+200),target_type:'player'}));
  const base=Array.from({length:21},(_,i)=>({...post(i),created_at:`2026-11-18T11:59:59.${String(900+i).padStart(6,'0')}Z`}));
  const second={...post(100),author_id:graph.at(-1).target_id,created_at:'2026-11-18T11:59:59.000950Z'};
  const postsCalls=[];
  const db=signedClient(async input=>{
    const u=new URL(String(input));
    if(u.pathname.endsWith('/follow_relationships'))return Response.json(graph);
    if(u.pathname.endsWith('/feed_post_archives'))return Response.json([]);
    postsCalls.push(u);
    return Response.json(u.searchParams.get('author_id').includes(uid)?base:[second]);
  });
  const page=await readFollowingFeedPage(db,uid,undefined,now);
  assert.equal(postsCalls.length,2);
  assert.equal(page.posts[0].id,second.id);
  assert.equal(page.posts.length,20);
  assert.deepEqual(page.next,{id:base[2].id,created_at:base[2].created_at});
});

test("profile posts are approved, permanent, exact-author and viewer-archive scoped",async()=>{
 const calls=[],profile=id(30),rows=Array.from({length:7},(_,i)=>({...post(i),author_id:profile,post_kind:"post"}));
 const db=signedClient(async input=>{
   const u=new URL(String(input));calls.push(u);
   if(u.pathname.endsWith("/rpc/get_public_player_profile"))return Response.json([{id:profile}]);
   if(u.pathname.endsWith("/user_blocks"))return Response.json([]);
   if(u.pathname.endsWith("/feed_posts"))return Response.json(rows);
   if(u.pathname.endsWith("/feed_post_archives"))return Response.json([{post_id:rows[0].id,user_id:uid}]);
   throw Error("unexpected query");
 });
 const page=await readProfileFeedPage(db,uid,profile);
 assert.deepEqual(page.posts.map(p=>p.id),rows.slice(1,6).map(p=>p.id));
 assert.deepEqual(page.next,{id:rows[5].id,created_at:rows[5].created_at});
 const query=calls.find(u=>u.pathname.endsWith("/feed_posts")).searchParams;
 assert.equal(query.get("author_id"),"eq."+profile);
 assert.equal(query.get("status"),"eq.approved");
 assert.equal(query.get("expires_at"),"is.null");
 assert.equal(query.get("post_kind"),"neq.story");
 assert.equal(query.get("limit"),"7");
 assert.equal(calls.filter(u=>u.pathname.endsWith("/rpc/get_public_player_profile")).length,2);
 assert.equal(calls.find(u=>u.pathname.endsWith("/feed_post_archives")).searchParams.get("user_id"),"eq."+uid);
 await readProfileFeedPage(db,uid,profile,page.next);
 assert.match(calls.filter(u=>u.pathname.endsWith("/feed_posts"))[1].searchParams.getAll("or")[1],/id.lt/);
});
test("profile posts fail closed for hidden profile, block, wrong author, story or foreign archive",async()=>{
 const profile=id(30);
 for(const bad of ["hidden","block","author","story","expiry","archive"]) {
  const db=signedClient(async input=>{
   const u=new URL(String(input));
   if(u.pathname.endsWith("/rpc/get_public_player_profile"))return Response.json(bad==="hidden"?[]:[{id:profile}]);
   if(u.pathname.endsWith("/user_blocks"))return Response.json(bad==="block"?[{blocked_id:profile}]:[]);
   if(u.pathname.endsWith("/feed_posts"))return Response.json([{...post(1),author_id:bad==="author"?uid:profile,post_kind:bad==="story"?"story":"post",expires_at:bad==="expiry"?now.toISOString():null}]);
   return Response.json(bad==="archive"?[{user_id:profile,post_id:id(1)}]:[]);
  });
  await assert.rejects(readProfileFeedPage(db,uid,profile),/Profile/);
 }
});

test("superseded Feed page cancels transport and never continues archive reads even if fetch ignores abort",async()=>{
  const parent=new AbortController();let release,started,calls=0,seen;
  const entered=new Promise(resolve=>{started=resolve;});
  const db=signedClient(async(input,options)=>{calls++;seen=options.signal;started();return new Promise(resolve=>{release=resolve;});});
  const pending=readFeedPage(db,uid,undefined,false,now,parent.signal);
  await entered;parent.abort();assert.equal(seen.aborted,true);
  release(Response.json([post(1)]));await assert.rejects(pending);assert.equal(calls,1);
});
test("all Feed read modes accept cancellation before any transport begins",async()=>{
 const parent=new AbortController();parent.abort();let calls=0;const db=signedClient(async()=>{calls++;return Response.json([]);});
 for(const read of [()=>readFeedPage(db,uid,undefined,false,now,parent.signal),()=>readFollowingFeedPage(db,uid,undefined,now,parent.signal),()=>readExploreFeedPage(db,uid,"all","","posts",undefined,now,parent.signal),()=>readSavedFeedPage(db,uid,undefined,now,parent.signal),()=>readFeedSaved(db,uid,[id(1)],parent.signal)]) await assert.rejects(read());
 assert.equal(calls,0);
});

test("superseded shared post never starts archive read after an uncooperative fetch",async()=>{
 const parent=new AbortController();let release,started,calls=0,seen;
 const entered=new Promise(resolve=>{started=resolve;});
 const db=signedClient(async(input,options)=>{calls++;seen=options.signal;started();return new Promise(resolve=>{release=resolve;});});
 const pending=readSharedFeedPost(db,uid,id(1),now,parent.signal);
 await entered;parent.abort();assert.equal(seen.aborted,true);
 release(Response.json([post(1)]));await assert.rejects(pending);assert.equal(calls,1);
});
