import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createClient} from '@supabase/supabase-js';
import {createProfileVisibilityIntent,resolveProfileEditDraft,parseProfileDraft,profileCover,readOwnProfile,saveOwnProfile,saveOwnCover,readOwnAppearance,saveOwnAppearance,parseProfileAppearance,validProfileSocialUrl} from '../src/native/profileEditor.ts';
const uid='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const row={id:uid,account_type:'player',first_name:'Locked',last_name:'Identity',username:'fixture',years_pro:4,display_name:'Member',bio:'Bio',hometown:'Town',nationality:'US',favorite_teams:'Club',favorite_leagues:'League',interests:'Interest',experience_summary:'Experience',position:'PG',height:'193 cm',current_country:'France',current_team:'Fixture',free_agent:false,current_country_public:false,profile_visibility:'players_only'};
const db=request=>{const client=createClient('https://fixture.supabase.co','fixture-key',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:request}});client.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:'fixture-owner-token'}},error:null});return client;};
test('own profile reads exact ID and excludes membership, billing and permission columns',async()=>{
 let url;const profile=await readOwnProfile(db(async input=>{url=new URL(String(input));return Response.json(row);}),uid);
 assert.equal(profile.first_name,'Locked');assert.equal(profile.years_pro,'4');assert.equal(url.pathname,'/rest/v1/rpc/get_own_profile');assert.equal(url.search,'');
 await assert.rejects(readOwnProfile(db(async()=>Response.json({...row,id:other})),uid));
 await assert.rejects(readOwnProfile(db(async()=>Response.json({...row,account_type:'owner'})),uid));
});
test('player updates are bounded, own-scoped and cannot modify verified identity or membership',async()=>{
 let body;const client=db(async(input,options)=>{if(options.method==='PATCH'){assert.equal(new URL(String(input)).searchParams.get('id'),`eq.${uid}`);}else{assert.equal(new URL(String(input)).pathname,'/rest/v1/rpc/get_own_profile');}if(options.method==='PATCH'){body=JSON.parse(options.body);return Response.json({id:uid});}return Response.json(body?{...row,...body}:row);});
 await saveOwnProfile(client,uid,{...row,first_name:'Forged',years_pro:99,player_verified:true,admin_role:'owner',account_type:'coach',display_name:' x '.repeat(100),bio:'b'.repeat(1000),free_agent:true,current_team:'Should clear',experience_summary:'Do not change'});
 assert.ok(body.display_name.length<=80);assert.equal(body.display_name,body.display_name.trim());assert.equal(body.bio.length,500);assert.equal(body.current_team,null);assert.equal(body.free_agent,true);assert.equal(body.position,'PG');
 for(const key of ['first_name','years_pro','player_verified','admin_role','account_type','experience_summary','id'])assert.equal(key in body,false);
});
test('current server role controls the field allowlist and private profile roles cannot publish',async()=>{
 for(const role of ['fan','agent','scout','coach']){
  let body;const client=db(async(_,options)=>options.method==='PATCH'?(body=JSON.parse(options.body),Response.json({id:uid})):Response.json({...row,account_type:role,...body}));
  const profile=await readOwnProfile(client,uid);
  const intent=createProfileVisibilityIntent(profile,'public');
  assert.equal(Boolean(intent),role==='coach');
  // Even a forged explicit intent never publishes a role that must remain private.
  await saveOwnProfile(client,uid,{...row,profile_visibility:'public'},intent??{ownerId:uid,from:'players_only',to:'public'});
  assert.equal('position' in body,false);assert.equal('free_agent' in body,false);
  assert.equal('profile_visibility' in body,role==='coach');assert.equal('experience_summary' in body,role==='coach');
 }
});
test('a changed playing position is confirmed by the durable owner profile',async()=>{
  for(const persisted of ['SF','PG']){
    let wrote=false;
    const client=db(async(_,options)=>{if(options.method==='PATCH'){wrote=true;assert.equal(JSON.parse(options.body).position,'SF');return Response.json({id:uid});}return Response.json({...row,position:wrote?persisted:'PG'});});
    const request=saveOwnProfile(client,uid,{...row,position:'SF'});
    if(persisted==='SF')assert.equal((await request).position,'SF');
    else await assert.rejects(request,/playing position could not be confirmed/);
  }
});
test('a changed team is confirmed from the owner profile before the editor reports it saved',async()=>{
 for(const persists of [true,false]){
  let patch;
  const client=db(async(_,options)=>{
   if(options.method==='PATCH'){patch=JSON.parse(options.body);return Response.json({id:uid});}
   return Response.json(persists&&patch?{...row,...patch}:row);
  });
  const request=saveOwnProfile(client,uid,{...row,current_team:'Directory Basketball'});
  if(persists)assert.equal((await request).current_team,'Directory Basketball');
  else await assert.rejects(request,/current team could not be confirmed/);
 }
});
test('read/write failures and missing mutation acknowledgment do not claim a saved profile',async()=>{
 await assert.rejects(saveOwnProfile(db(async()=>Response.json({message:'denied'},{status:403})),uid,row));
 await assert.rejects(saveOwnProfile(db(async(_,options)=>Response.json(options.method==='PATCH'?null:row)),uid,row),/could not be confirmed/);
 assert.equal(parseProfileDraft({...row,free_agent:'true'}),null);assert.equal(profileCover('forged'),'court');assert.equal(profileCover('rose'),'rose');
});
test('appearance updates freeze the verified JWT and only send the cover metadata key',async()=>{
 let active=uid;let seen;
 const client={auth:{getSession:async()=>({data:{session:{access_token:'old-owner-token',user:{id:uid}}},error:null}),getUser:async token=>{assert.equal(token,'old-owner-token');active=other;return{data:{user:{id:uid}},error:null};},updateUser:async()=>{throw Error('Mutable auth write must not run');}}};
 await saveOwnCover(client,uid,'rose','https://fixture.supabase.co','public-key',async(url,options)=>{seen={url,options};assert.equal(active,other);return Response.json({id:uid,user_metadata:{hoopcheck_profile_cover:'rose'}});});
 assert.equal(seen.url,'https://fixture.supabase.co/auth/v1/user');assert.equal(seen.options.headers.Authorization,'Bearer old-owner-token');assert.equal(seen.options.headers.apikey,'public-key');assert.equal(seen.options.redirect,'error');assert.deepEqual(JSON.parse(seen.options.body),{data:{hoopcheck_profile_cover:'rose'}});
 let writes=0;client.auth.getSession=async()=>({data:{session:{access_token:'new-token',user:{id:other}}},error:null});
 await assert.rejects(saveOwnCover(client,uid,'rose','https://fixture.supabase.co','public-key',async()=>{writes++;return Response.json({});}));assert.equal(writes,0);
});
test('profile save pins the owner token and aborts when the account changes after read',async()=>{
 let reads=0,writes=0;
 const client=db(async(_,options)=>{if(options.method==='PATCH'){writes++;assert.equal(options.headers.get('Authorization'),'Bearer fixture-owner-token');return Response.json({id:uid});}return Response.json(row);});
 await saveOwnProfile(client,uid,row);assert.equal(writes,1);
 client.auth.getSession=async()=>({data:{session:{user:{id:++reads>2?other:uid},access_token:'fixture-owner-token'}},error:null});
 await assert.rejects(saveOwnProfile(client,uid,row),/account changed|could not be verified/);assert.equal(writes,1);
});

test('international names and bios survive profile reads, drafts and writes without broken surrogate pairs',async()=>{
 const name='Əli 李 أحمد O’Connor 𐐷';
 const boundary='a'.repeat(79)+'🏀';
 const bio='é'.repeat(499)+'🏀';
 const parsed=parseProfileDraft({...row,display_name:boundary,bio,hometown:'São Paulo',nationality:'Azərbaycan'});
 assert.equal(parsed.display_name,'a'.repeat(79));
 assert.equal(parsed.bio,'é'.repeat(499));
 assert.equal(parsed.hometown,'São Paulo');
 assert.equal(parsed.nationality,'Azərbaycan');
 assert.equal(parseProfileDraft({...row,display_name:'a'.repeat(78)+'🏀'}).display_name,'a'.repeat(78)+'🏀');
 assert.equal(parseProfileDraft({...row,display_name:name}).display_name,name);
 const profile=await readOwnProfile(db(async()=>Response.json({...row,display_name:name,first_name:'a'.repeat(99)+'𐐷',bio})),uid);
 assert.equal(profile.display_name,name);
 assert.equal(profile.first_name,'a'.repeat(99));
 assert.equal(profile.bio,'é'.repeat(499));
 let body;
 const client=db(async(_,options)=>options.method==='PATCH'?(body=JSON.parse(options.body),Response.json({id:uid})):Response.json(row));
 await saveOwnProfile(client,uid,{...row,display_name:boundary,bio});
 assert.equal(body.display_name,'a'.repeat(79));
 assert.equal(body.bio,'é'.repeat(499));
 await saveOwnProfile(client,uid,{...row,display_name:name,bio:'مرحبا 🏀'});
 assert.equal(body.display_name,name);
 assert.equal(body.bio,'مرحبا 🏀');
});

test('appearance matches web palette and safely filters invalid links',()=>{
 const value=parseProfileAppearance({hoopcheck_profile_cover:'neon',hoopcheck_profile_layout:'showcase',hoopcheck_social_links:{instagram:'https://instagram.com/hooper',tiktok:'https://tiktok.com.evil.test/a',youtube:'https://youtu.be/abc',website:'javascript:alert(1)'}});
 assert.equal(value.cover,'neon');assert.equal(value.layout,'showcase');assert.deepEqual(value.links,{instagram:'https://instagram.com/hooper',tiktok:'',youtube:'https://youtu.be/abc',website:''});
 assert.equal(validProfileSocialUrl('https://user:pass@instagram.com/a','instagram'),false);
 assert.equal(parseProfileAppearance({hoopcheck_profile_layout:'forged'}).layout,'standard');
});
test('full appearance save pins owner, limits metadata, confirms response and rejects invalid links',async()=>{
 const appearance={cover:'ice',layout:'compact',links:{instagram:'https://instagram.com/hooper',tiktok:'',youtube:'',website:'https://example.com'}};
 const metadata={hoopcheck_profile_cover:'ice',hoopcheck_profile_layout:'compact',hoopcheck_social_links:appearance.links};
 let writes=0;
 const client={auth:{getSession:async()=>({data:{session:{access_token:'owner-token',user:{id:uid}}},error:null}),getUser:async()=>({data:{user:{id:uid,user_metadata:metadata}},error:null})}};
 assert.deepEqual(await readOwnAppearance(client,uid),appearance);
 await assert.rejects(readOwnAppearance(client,other));
 const request=async(url,options)=>{writes++;assert.equal(options.headers.Authorization,'Bearer owner-token');assert.deepEqual(JSON.parse(options.body),{data:metadata});return Response.json({id:uid,user_metadata:metadata});};
 assert.deepEqual(await saveOwnAppearance(client,uid,appearance,'https://fixture.supabase.co','key',request),appearance);
 await assert.rejects(saveOwnAppearance(client,uid,{...appearance,links:{...appearance.links,instagram:'https://evil.test'}},'https://fixture.supabase.co','key',request),/valid HTTPS/);
 assert.equal(writes,1);
 await assert.rejects(saveOwnAppearance(client,uid,appearance,'https://fixture.supabase.co','key',async()=>Response.json({id:other,user_metadata:metadata})),/could not be confirmed/);
});

test('legacy private and unknown visibility are never overwritten by unrelated edits or old text drafts',async()=>{
 for(const stored of ['private',null]){
  let patch;
  const client=db(async(_,options)=>options.method==='PATCH'?(patch=JSON.parse(options.body),Response.json({id:uid})):Response.json({...row,profile_visibility:stored}));
  const profile=await readOwnProfile(client,uid);
  assert.equal(profile.profile_visibility,'private');
  for(const oldDraftMode of ['players_only','public']){
   const draft=resolveProfileEditDraft({...row,bio:'Unrelated edit',profile_visibility:oldDraftMode},profile);
   assert.equal(draft.bio,'Unrelated edit');
   assert.equal(draft.profile_visibility,'private');
   await saveOwnProfile(client,uid,{...draft,profile_visibility:oldDraftMode});
   assert.equal('profile_visibility' in patch,false);
  }
 }
});
test('explicit public and players-only visibility choices require current owner baseline and persisted readback',async()=>{
 for(const target of ['public','players_only']){
  let patch;
  const client=db(async(input,options)=>{
   if(options.method==='PATCH'){
    const query=new URL(String(input)).searchParams;
    assert.equal(query.get('id'),`eq.${uid}`);assert.equal(query.get('profile_visibility'),'eq.private');assert.equal(query.get('account_type'),'eq.player');
    patch=JSON.parse(options.body);return Response.json({id:uid});
   }
   return Response.json({...row,profile_visibility:'private',...patch});
  });
  const profile=await readOwnProfile(client,uid);
  const intent=createProfileVisibilityIntent(profile,target);
  const draft=resolveProfileEditDraft({...row,bio:'Changed',profile_visibility:'players_only'},profile,intent);
  assert.equal(draft.profile_visibility,target);
  const saved=await saveOwnProfile(client,uid,draft,intent);
  assert.equal(patch.profile_visibility,target);assert.equal(saved.profile_visibility,target);
 }
});
test('foreign-owner or stale baseline visibility intents are rejected before any write',async()=>{
 let writes=0;
 const client=db(async(_,options)=>{if(options.method==='PATCH'){writes++;return Response.json({id:uid});}return Response.json({...row,profile_visibility:'private'});});
 const profile=await readOwnProfile(client,uid);
 for(const intent of [{ownerId:other,from:'private',to:'public'},{ownerId:uid,from:'players_only',to:'public'}]){
  assert.equal(resolveProfileEditDraft({...row,profile_visibility:'public'},profile,intent).profile_visibility,'private');
  await assert.rejects(saveOwnProfile(client,uid,{...row,profile_visibility:'public'},intent),/visibility changed/);
 }
 assert.equal(writes,0);
});
test('an explicit visibility save refuses a replacement auth session, a concurrent visibility change, and unconfirmed readback',async()=>{
 const intent={ownerId:uid,from:'private',to:'public'};
 let reads=0,writes=0;
 const changed=db(async(_,options)=>{if(options.method==='PATCH'){writes++;return Response.json({id:uid});}return Response.json({...row,profile_visibility:'private'});});
 changed.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:++reads>1?'replacement-token':'initial-token'}},error:null});
 await assert.rejects(saveOwnProfile(changed,uid,{...row,profile_visibility:'public'},intent),/account changed/);
 assert.equal(writes,0);
 const raced=db(async(_,options)=>options.method==='PATCH'?Response.json(null):Response.json({...row,profile_visibility:'private'}));
 await assert.rejects(saveOwnProfile(raced,uid,{...row,profile_visibility:'public'},intent),/could not be confirmed/);
 const unconfirmed=db(async(_,options)=>options.method==='PATCH'?Response.json({id:uid}):Response.json({...row,profile_visibility:'private'}));
 await assert.rejects(saveOwnProfile(unconfirmed,uid,{...row,profile_visibility:'public'},intent),/visibility could not be confirmed/);
});
