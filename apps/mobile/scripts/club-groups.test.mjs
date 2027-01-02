import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { readClubGroups, readJoinedClubGroups, readClubGroupAccess, readClubGroupPosts, readClubGroupPage, readGroupComments, readClubCommentPage, clubGroupAction, signedGroupImage } from '../src/native/clubGroups.ts';
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const client=request=>createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:request}});
test('club directory preserves canonical groups, bounded sanitized search and stable lookahead pages',async()=>{
 let call;const db=client(async input=>{call=new URL(String(input));return Response.json(Array.from({length:25},(_,n)=>({team_id:id(n),group_name:`Club ${n}`})));});
 const result=await readClubGroups(db,'Club%(),_',2);assert.equal(result.groups.length,24);assert.equal(result.more,true);
 assert.equal(call.searchParams.get('select'),'team_id,group_name');assert.equal(call.searchParams.get('order'),'group_name.asc,team_id.asc');assert.equal(call.searchParams.get('offset'),'48');assert.equal(call.searchParams.get('limit'),'25');assert.equal(call.searchParams.get('group_name'),'ilike.%Club%');
 await assert.rejects(readClubGroups(db,'Club',-1));
});
test('summary membership cannot replace caller-owned row and moderator RPC must be a boolean',async()=>{
 const calls=[];const db=client(async(input,options)=>{const url=new URL(String(input));calls.push({url,options});const table=url.pathname.split('/').pop();return Response.json(table==='get_team_fan_group_summary'?[{group_name:'Club Group',member_count:'3',is_member:true}]:table==='is_team_fan_group_moderator'?false:table==='team_fan_group_members'?null:{name:'Women Club',basketball_type:'womens'});});
 const access=await readClubGroupAccess(db,id(1),id(30));assert.equal(access.member,false);assert.equal(access.moderator,false);assert.equal(access.memberCount,3);assert.equal(access.teamPath,`/womens/${id(1)}`);
 const owned=calls.find(c=>c.url.pathname.endsWith('/team_fan_group_members')).url.searchParams;assert.equal(owned.get('user_id'),`eq.${id(30)}`);assert.equal(owned.get('team_id'),`eq.${id(1)}`);
 assert.ok(calls.filter(c=>c.url.pathname.includes('/rpc/')).every(c=>JSON.parse(c.options.body).p_team_id===id(1)));
 const invalid=client(async input=>String(input).endsWith('/is_team_fan_group_moderator')?Response.json('true'):Response.json([]));await assert.rejects(readClubGroupAccess(invalid,id(1),id(30)));
});
test('private posts keep group/status filters, pinned ordering, public authors and permanent history',async()=>{
 let call;const rows=Array.from({length:25},(_,n)=>({id:id(n+100),team_id:id(1),author_id:id(30),body:'Post',image_url:null,is_pinned:false,created_at:'2026-11-18T12:00:00Z',profiles:[{display_name:'Member'}]}));
 const db=client(async input=>{call=new URL(String(input));return Response.json(rows);});const result=await readClubGroupPosts(db,id(1),1);
 assert.equal(result.posts.length,24);assert.equal(result.more,true);assert.equal(result.posts[0].profiles.display_name,'Member');
 assert.equal(call.searchParams.get('team_id'),`eq.${id(1)}`);assert.equal(call.searchParams.get('status'),'eq.published');assert.equal(call.searchParams.get('order'),'is_pinned.desc,created_at.desc,id.desc');assert.equal(call.searchParams.get('offset'),'24');assert.equal(call.searchParams.get('limit'),'25');assert.equal(call.searchParams.has('expires_at'),false);assert.ok(!/email|avatar|subscription/.test(call.searchParams.get('select')));
 await assert.rejects(readClubGroupPosts(client(async()=>Response.json([{...rows[0],team_id:id(2)}])),id(1)));
});
test('shared club comments retain normal history and pagination when the parent is older',async()=>{
 const post=n=>({id:id(n),team_id:id(1),author_id:id(30),body:'Post',profiles:null});
 const calls=[];const db=client(async input=>{
  const url=new URL(String(input)),query=url.searchParams;calls.push(query);
  if(query.has('id'))return Response.json([post(300)]);
  return Response.json(Array.from({length:25},(_,n)=>post(100+Number(query.get('offset'))+n)));
 });
 const first=await readClubGroupPage(db,id(1),0,id(300));
 assert.equal(first.posts[0].id,id(300));assert.equal(first.posts.length,25);assert.equal(first.more,true);
 assert.equal(calls[0].has('id'),false);assert.equal(calls[1].get('id'),`eq.${id(300)}`);
 const next=await readClubGroupPage(db,id(1),1,id(300));
 assert.equal(next.posts[0].id,id(124));assert.equal(next.more,true);assert.equal(calls.length,3);
});
test('shared post lookup failure or a parent already in history does not block browsing',async()=>{
 const row={id:id(100),team_id:id(1),author_id:id(30),body:'Post',profiles:null};
 let calls=0;const db=client(async input=>{calls++;return new URL(String(input)).searchParams.has('id')?Response.json({message:'unavailable'},{status:403}):Response.json([row]);});
 assert.deepEqual((await readClubGroupPage(db,id(1),0,id(100))).posts,[row]);assert.equal(calls,1);
 assert.deepEqual((await readClubGroupPage(db,id(1),0,id(300))).posts,[row]);assert.equal(calls,3);
});
test('comments retain exact authorized post and bounded deterministic paging',async()=>{
 let url;const db=client(async input=>{url=new URL(String(input));return Response.json([{id:id(9),post_id:id(100),body:'Reply',author_id:id(30),created_at:'2026-11-18T12:00:00Z',profiles:[{display_name:'Member'}]}]);});
 const result=await readGroupComments(db,id(100),2);assert.equal(result.comments[0].profiles.display_name,'Member');assert.equal(url.searchParams.get('post_id'),`eq.${id(100)}`);assert.equal(url.searchParams.get('offset'),'100');assert.equal(url.searchParams.get('limit'),'51');assert.equal(url.searchParams.get('order'),'created_at.asc,id.asc');
});
test('a shared comment appears alongside paginated comments without hiding the thread',async()=>{
 const row=n=>({id:id(n),post_id:id(100),body:`Comment ${n}`,author_id:id(30),created_at:'2026-11-18T12:00:00Z',profiles:null});
 const calls=[];const db=client(async(input,options)=>{
  const url=new URL(String(input));calls.push(url);
  if(url.pathname.includes('/rpc/')){assert.deepEqual(JSON.parse(options.body),{p_post:id(100),p_comment:id(300)});return Response.json([row(300)]);}
  return Response.json(Array.from({length:51},(_,n)=>row(101+Number(url.searchParams.get('offset'))+n)));
 });
 const first=await readClubCommentPage(db,id(100),0,id(300));
 assert.equal(first.comments[0].id,id(300));assert.equal(first.comments.length,51);assert.equal(first.more,true);
 const next=await readClubCommentPage(db,id(100),1,id(300));
 assert.equal(next.comments[0].id,id(151));assert.equal(calls.length,3);
});
test('a failed or mismatched shared comment lookup leaves the normal thread intact',async()=>{
 const row={id:id(101),post_id:id(100),body:'Comment',author_id:id(30),created_at:'',profiles:null};
 let rpc=0;const db=client(async input=>{
  if(new URL(String(input)).pathname.includes('/rpc/')){rpc++;return Response.json([{...row,id:id(300),post_id:id(999)}]);}
  return Response.json([row]);
 });
 assert.deepEqual((await readClubCommentPage(db,id(100),0,id(101))).comments,[row]);assert.equal(rpc,0);
 assert.deepEqual((await readClubCommentPage(db,id(100),0,id(300))).comments,[row]);assert.equal(rpc,1);
});
test('all group mutations retain server authorization/moderation and fail closed',async()=>{
 const calls=[];const fetcher=async(url,options)=>{calls.push({url,options});return Response.json({ok:true});};
 for(const [action,values]of[['join',{}],['leave',{}],['create_post',{text:' Hello '}],['comment',{text:'Reply',postId:id(100)}],['report_post',{text:'Spam report',postId:id(100)}],['pin_post',{postId:id(100)}],['remove_post',{postId:id(100)}]])await clubGroupAction('https://api.test','token',id(1),action,values,fetcher);
 for(const call of calls){assert.equal(call.url,'https://api.test/api/fan-groups');assert.equal(call.options.headers.Authorization,'Bearer token');assert.equal(call.options.cache,'no-store');assert.equal(call.options.redirect,'error');assert.equal(call.options.body.get('team_id'),id(1));}
 assert.equal(calls[2].options.body.get('body'),'Hello');assert.equal(calls[4].options.body.get('reason'),'Spam report');
 await assert.rejects(clubGroupAction('https://api.test','token',id(1),'grant_owner',{},fetcher));await assert.rejects(clubGroupAction('https://api.test','token',id(1),'comment',{text:'x'.repeat(1001),postId:id(100)},fetcher));assert.equal(calls.length,7);
 await assert.rejects(clubGroupAction('https://api.test','token',id(1),'join',{},async()=>Response.json({ok:'true'})));
 await assert.rejects(clubGroupAction('https://api.test','token',id(1),'create_post',{text:'Hello'},async()=>Response.json({ok:false,message:'Moderation rejected'},{status:400})),/Moderation/);
});
test('group images use owned group paths, storage RLS and exact signed URL targets',async()=>{
 const reference=`${id(1)}/${id(30)}/fixture.jpg`;let count=0;
 const db=client(async(input,options)=>{count++;const url=new URL(String(input));assert.equal(url.pathname,`/storage/v1/object/sign/fan-group-images/${reference}`);assert.equal(JSON.parse(options.body).expiresIn,600);return Response.json({signedURL:`/object/sign/fan-group-images/${reference}?token=fixture`});});
 const url=await signedGroupImage(db,'https://fixture.supabase.co',id(1),reference);assert.equal(url,`https://fixture.supabase.co/storage/v1/object/sign/fan-group-images/${reference}?token=fixture`);
 for(const path of [`${id(2)}/${id(30)}/fixture.jpg`,`${id(1)}/../file.jpg`,'https://evil.test/image.jpg'])await assert.rejects(signedGroupImage(db,'https://fixture.supabase.co',id(1),path));assert.equal(count,1);
 const wrong=client(async()=>Response.json({signedURL:'/object/sign/fan-group-images/other/file.jpg?token=fixture'}));await assert.rejects(signedGroupImage(wrong,'https://fixture.supabase.co',id(1),reference));
});
test('permission read failures cannot silently reuse group membership',async()=>{
 const db=client(async()=>Response.json({message:'denied'},{status:403}));await assert.rejects(readClubGroupAccess(db,id(1),id(30)));await assert.rejects(readClubGroupPosts(db,id(1)));await assert.rejects(readGroupComments(db,id(100)));
});

test('group mutations reject redirected and changed-origin responses before reading or confirming the result',async()=>{
 for(const mode of ['redirected','mismatch']){
  let reads=0,calls=0;
  await assert.rejects(clubGroupAction('https://api.test','token',id(1),'join',{},async(url,init)=>{
   calls++;assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
   return {ok:true,status:200,url:mode==='mismatch'?url+'?unexpected=1':url,redirected:mode==='redirected',json:async()=>{reads++;return {ok:true}}};
  }),/could not be confirmed/);
  assert.equal(calls,1);assert.equal(reads,0);
 }
 for(const token of ['bad token','x'.repeat(16385)])await assert.rejects(clubGroupAction('https://api.test',token,id(1),'join',{},async()=>{throw Error('must not dispatch')}),/Invalid group API request/);
});

test('joined group search applies own membership and name filters before stable pagination',async()=>{
 const owner=id(500),calls=[];
 const rows=Array.from({length:25},(_,n)=>({team_id:id(n+100),group_name:'Match '+String(n).padStart(2,'0'),team_fan_group_members:[{user_id:owner}]}));
 const db=client(async input=>{calls.push(new URL(String(input)));return Response.json(rows);});
 const result=await readJoinedClubGroups(db,owner,'Match%(),_',2);
 assert.equal(calls.length,1);
 const url=calls[0];assert.ok(url.pathname.endsWith('/team_fan_groups'));
 assert.equal(url.searchParams.get('select'),'team_id,group_name,team_fan_group_members!inner(user_id)');
 assert.equal(url.searchParams.get('team_fan_group_members.user_id'),'eq.'+owner);
 assert.equal(url.searchParams.get('group_name'),'ilike.%Match%');
 assert.equal(url.searchParams.get('order'),'group_name.asc,team_id.asc');
 assert.equal(url.searchParams.get('offset'),'48');assert.equal(url.searchParams.get('limit'),'25');
 assert.equal(result.groups.length,24);assert.equal(result.more,true);
 assert.deepEqual(result.groups[0],{team_id:rows[0].team_id,group_name:rows[0].group_name});
 const one=await readJoinedClubGroups(client(async()=>Response.json(rows.slice(0,1))),owner,'Match');
 assert.equal(one.more,false);assert.equal(one.groups.length,1);
 const empty=await readJoinedClubGroups(client(async()=>Response.json([])),owner,'No match');
 assert.deepEqual(empty,{groups:[],more:false});
});
test('joined group directory fails closed for missing, other-account or duplicate membership receipts',async()=>{
 const owner=id(500),row={team_id:id(1),group_name:'Fixture',team_fan_group_members:[{user_id:owner}]};
 for(const rows of [[{...row,team_fan_group_members:[]}],[{...row,team_fan_group_members:[{user_id:id(2)}]}],[row,row],[{...row,team_fan_group_members:null}]]){
  await assert.rejects(readJoinedClubGroups(client(async()=>Response.json(rows)),owner,'Fixture'),/Invalid joined group directory/);
 }
 await assert.rejects(readJoinedClubGroups(client(async()=>Response.json({message:'denied'},{status:403})),owner,'Fixture'));
 await assert.rejects(readJoinedClubGroups(client(async()=>{throw Error('must not query')}),owner,'Fixture',-1));
});

test('division filters apply before paging, including own joined memberships',async()=>{
 const owner=id(500),calls=[];
 const row={team_id:id(1),group_name:'Women Club',teams:{basketball_type:'womens'}};
 const db=client(async input=>{const url=new URL(String(input));calls.push(url);return Response.json(url.searchParams.get('select').includes('team_fan_group_members')?[{...row,team_fan_group_members:[{user_id:owner}]}]:[row]);});
 assert.deepEqual(await readClubGroups(db,'Women',1,'womens'),{groups:[{team_id:id(1),group_name:'Women Club'}],more:false});
 assert.deepEqual(await readJoinedClubGroups(db,owner,'Women',1,'womens'),{groups:[{team_id:id(1),group_name:'Women Club'}],more:false});
 for(const url of calls){assert.match(url.searchParams.get('select'),/teams!inner\(basketball_type\)/);assert.equal(url.searchParams.get('teams.basketball_type'),'eq.womens');assert.equal(url.searchParams.get('offset'),'24');}
 assert.equal(calls[1].searchParams.get('team_fan_group_members.user_id'),'eq.'+owner);
 await assert.rejects(readClubGroups(client(async()=>Response.json([{...row,teams:{basketball_type:'mens'}}])),'Women',0,'womens'),/Invalid group directory/);
});
test('women team profile fallback opens only the matching verified mirror',async()=>{
 const dbFor=team=>client(async input=>{const table=new URL(String(input)).pathname.split('/').pop();return Response.json(table==='get_team_fan_group_summary'?[{group_name:'Club Group',member_count:0}]:table==='is_team_fan_group_moderator'?false:table==='team_fan_group_members'?null:team);});
 const team={name:'Women Club',basketball_type:'womens',source:'womens_teams_mirror'};
 assert.equal((await readClubGroupAccess(dbFor(team),id(1),id(30),true)).teamPath,'/womens/'+id(1));
 for(const bad of [{...team,basketball_type:'mens'},{...team,source:'manual'},null])await assert.rejects(readClubGroupAccess(dbFor(bad),id(1),id(30),true),/women’s club group could not be verified/);
});
