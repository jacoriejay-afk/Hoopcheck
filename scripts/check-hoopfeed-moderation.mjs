import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compileFunction } from 'node:vm';
import { NextResponse } from 'next/server.js';
import ts from 'typescript';

const route = readFileSync(new URL('../app/api/hoopfeed/moderate/route.ts', import.meta.url), 'utf8');
const loadRoute = compileFunction(ts.transpileModule(route, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, ['require', 'exports', 'fetch', 'process']);

// Use the actual bounded screening implementation, never permissive stubs.
const screeningModules = new Map();
for (const name of ['content-origin','post-screening','trust-screening','visual-review','video-source-review','profile-pins','photo-story-ack']) {
  const source = readFileSync(new URL('../lib/hoopfeed/' + name + '.ts', import.meta.url), 'utf8');
  const exports = {};
  const fn = compileFunction(ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText, ['exports','fetch']);
  fn(exports, async () => { throw Error('Unexpected screening provider request in local fixture'); });
  screeningModules.set('../../../../lib/hoopfeed/' + name, exports);
}


// Load the real historical GIF token recognizer, so the moderation fixtures
// exercise the same admission rule as the production route.
const replyGifExports = {};
const replyGifSource = readFileSync(new URL('../apps/mobile/src/native/replyGifs.ts', import.meta.url), 'utf8');
compileFunction(ts.transpileModule(replyGifSource, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, ['exports'])(replyGifExports);
screeningModules.set('../../../../apps/mobile/src/native/replyGifs', replyGifExports);

function fixture(secondResult, failure = null, options = {}) {
  const events = [];
  const rows = [];
  const attemptedPaths = [];
  const removedPaths = [];
  let sessionChecks=0;
  const afterTasks=[];
  let activityWrites=0;
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: 'fixture-player', email_confirmed_at:options.unverified?null:'2026-11-27T00:00:00Z' } } }) },
    rpc:async(name)=>{if(name==='confirm_community_photo_story_policy')return {data:!!options.policyReady,error:null};assert.equal(name,'confirm_active_account_session');sessionChecks++;return {data:!options.inactive&&!(options.revokeAfterModeration&&sessionChecks>1),error:options.sessionError?{message:'fixture'}:null};},
    from(table) {
      if (table === 'feed_posts') {
        return {
          select: (fields) => {
            assert.ok(fields.split(',').includes('created_at'));
            const query = {
              eq: (key, value) => { assert.ok((key === 'author_id' && value === 'fixture-player') || (key === 'status' && value === 'approved')); return query; },
              is: (key, value) => { assert.equal(key, 'expires_at'); assert.equal(value, null); return query; },
              gte: (key, value) => { assert.equal(key, 'created_at'); assert.ok(Number.isFinite(Date.parse(value))); return query; },
              order: (key, opts) => { assert.equal(key, 'created_at'); assert.equal(opts.ascending, false); return query; },
              limit: async (n) => { assert.equal(n, 25); return {data: options.recentError ? null : [], error: options.recentError ? {message:'fixture'} : null}; },
            };
            return query;
          },
          insert: async (row) => { rows.push(row); events.push(['insert', table, row.image_urls.length]); return { error: failure === 'insert' ? { message: 'fixture insert failed' } : null }; },
        };
      }
      const records = { profiles: { account_type: 'player',moderation_status:options.suspended?'suspended':'active' }, membership_entitlements: { plan: 'premium', status: 'active' } };
      return {
        select: () => ({ eq: () => table === 'admin_roles' ? { data: [] } : { maybeSingle: async () => ({ data: records[table] }) } }),
        insert: async (row) => { rows.push(row); events.push(['insert', table, row.image_urls.length]); return { error: failure === 'insert' ? { message: 'fixture insert failed' } : null }; },
        upsert: async () => {activityWrites++;if(options.activityThrows)throw Error('fixture accounting failure');return {error:null};},
      };
    },
    storage: { from: () => ({
      upload: async (path, bytes) => {
        const photo = bytes.toString();
        attemptedPaths.push(path);
        events.push(['upload', photo]);
        if (options.slowFirstUpload && photo === 'first photo') {
          await new Promise(resolve => setTimeout(resolve, 10));
          events.push(['settled', photo]);
        }
        return { error: failure === 'second-upload' && photo === 'second photo' ? { message: 'fixture upload failed' } : null };
      },
      remove: async (paths) => { removedPaths.push(...paths); events.push(['remove', paths.length]); return { error: null }; },
      getPublicUrl: (path) => ({ data: { publicUrl: 'https://fixture.invalid/' + path } }),
    }) },
  };
  const routeExports = {};
  loadRoute((id) => {
    if (screeningModules.has(id)) return screeningModules.get(id);
    if (id === 'next/server') return { NextResponse, after: task=>{assert.equal(typeof task,'function');if(options.schedulerThrows)throw Error('fixture scheduler failure');afterTasks.push(task);} };
    if (id === '@supabase/supabase-js') return { createClient: () => db };
    if (id.endsWith('/membership-tier')) return { getHoopCheckEntitlements: () => ({ canWriteHoopFeed: true }) };
    if (id.endsWith('/auth/mfa-core')) return {assuranceForVerifiedUser:()=>({required:!!options.mfa})};
    throw new Error(`Unexpected route dependency ${id}`);
  }, routeExports, async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/moderations');
    const input = JSON.parse(options.body).input;
    const photo = input.find(({ type }) => type === 'image_url').image_url.url;
    const content = Buffer.from(photo.split(',')[1], 'base64').toString();
    events.push(['moderate', content]);
    return Response.json({ results: [content === 'second photo' ? secondResult : { flagged: false }] });
  }, { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture', OPENAI_API_KEY: 'fixture', ...(options.story ? { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'fixture-public', HOOPCHECK_PHOTO_STORIES_ENABLED:options.enabled?'true':'false',HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED:options.communityEnabled?'true':'false' } : {}) } });

  const form = new FormData();
  form.set('text', 'Training recap');
  form.set('image', new Blob(['first photo'], { type: 'image/png' }), 'first.png');
  if (!options.story || options.extraPhoto) form.append('images', new Blob(['second photo'], { type: 'image/png' }), 'second.png');
  if (options.story) { form.set('post_kind','story');form.set('audience',options.audience??'followers');for(const [field,value] of Object.entries(options.fields??{}))form.set(field,value); }
  const request = new Request('http://localhost/api/hoopfeed/moderate', {
    method: 'POST', headers: { Authorization: 'Bearer fixture-session' }, body: form,
  });
  return { submit: () => routeExports.POST(request), events, rows, attemptedPaths, removedPaths, afterTasks, activityWrites:()=>activityWrites };
}

test('a rejected second photo prevents all uploads and publication', async () => {
  const { submit, events } = fixture({ flagged: true });
  const response = await submit();
  assert.equal(response.status, 400);
  assert.equal((await response.json()).allowed, false);
  assert.deepEqual(events, [['moderate', 'first photo'], ['moderate', 'second photo']]);
});

test('an invalid second moderation decision prevents all writes', async () => {
  const { submit, events } = fixture({});
  const response = await submit();
  assert.equal(response.status, 502);
  assert.equal((await response.json()).allowed, false);
  assert.deepEqual(events, [['moderate', 'first photo'], ['moderate', 'second photo']]);
});

test('approved photos upload only after every decision succeeds', async () => {
  const { submit, events } = fixture({ flagged: false });
  const response = await submit();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).allowed, true);
  assert.deepEqual(events, [
    ['moderate', 'first photo'], ['moderate', 'second photo'],
    ['upload', 'first photo'], ['upload', 'second photo'], ['insert', 'feed_posts', 2],
  ]);
});


test('failed second upload waits for the first and cleans every attempted photo path', async () => {
  const { submit, events, rows, attemptedPaths, removedPaths } = fixture({ flagged: false }, 'second-upload', { slowFirstUpload: true });
  const response = await submit();
  assert.equal(response.status, 400);
  assert.equal((await response.json()).allowed, false);
  assert.deepEqual(events.slice(-4).map(event => event[0]), ['upload', 'upload', 'settled', 'remove']);
  assert.equal(new Set(attemptedPaths).size, 2);
  assert.deepEqual([...removedPaths].sort(), [...attemptedPaths].sort());
  assert.deepEqual(rows, []);
});

test('failed post insert removes every uploaded photo', async () => {
  const { submit, events } = fixture({ flagged: false }, 'insert');
  const response = await submit();
  assert.equal(response.status, 400);
  assert.equal((await response.json()).allowed, false);
  assert.deepEqual(events.at(-1), ['remove', 2]);
});

test('fan-group moderation resolves the authenticated platform role, not a service-role RPC', () => {
  const groupRoute = readFileSync(new URL('../app/api/fan-groups/route.ts', import.meta.url), 'utf8');
  assert.match(groupRoute, /from\("admin_roles"\)[\s\S]*?\.eq\("user_id", user\.id\)/);
  assert.match(groupRoute, /const isModerator = mayModerateLegacyFanGroup\(\{ scoped: SCOPED_HQ, explicitType: explicitMod\?\.moderator_type, isPlatformAdmin, isPlatformModerator, hasPlatformAppointment: Boolean\(platformMod\) \}\)/);
  assert.match(groupRoute, /select\("id,moderator_type"\)/);
  assert.match(groupRoute, /if \(!isModerator\) return NextResponse\.json/);
  assert.doesNotMatch(groupRoute, /rpc\("is_current_user_admin_or_moderator"\)/);
  assert.doesNotMatch(groupRoute, /entitlements\.canModerateFanGroups\s*\|\|/);
});

test("photo Stories are disabled by default and invalid audience or client expiry fails before moderation",async()=>{
 for(const options of [{story:true},{story:true,enabled:true,audience:"community"},{story:true,enabled:true,extraPhoto:true},{story:true,enabled:true,fields:{expires_at:"2099-01-01"}},{story:true,enabled:true,fields:{post_location:"private"}}]){
  const {submit,events,rows}=fixture({flagged:false},null,options);
  const result=await submit();assert.equal(result.status,options.enabled?400:403);assert.equal((await result.json()).allowed,false);
  assert.deepEqual(events,[]);assert.deepEqual(rows,[]);
 }
});
test("approved photo Story is follower-only and expires exactly 24 hours after server creation",async()=>{
 const {submit,events,rows}=fixture({flagged:false},null,{story:true,enabled:true});
 const start=Date.now();const result=await submit();assert.equal(result.status,200);
 assert.deepEqual(events,[["moderate","first photo"],["upload","first photo"],["insert","feed_posts",1]]);
 const body=await result.json(),row=rows[0];
 assert.equal(row.post_kind,"story");assert.equal(row.community_visible,false);
 assert.equal(row.video_url,null);assert.equal(row.location_country,null);
 assert.equal(Date.parse(row.expires_at)-Date.parse(row.created_at),86400000);
 assert.ok(Date.parse(row.created_at)>=start);assert.equal(body.story_expires_at,row.expires_at);
});
test("committed Story acknowledgement does not wait for streak accounting, including accounting and scheduler failures",async()=>{
 for(const extra of [{},{activityThrows:true},{schedulerThrows:true}]){
  const fixtureStory=fixture({flagged:false},null,{story:true,enabled:true,...extra});
  const response=await fixtureStory.submit();
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{allowed:true,story_expires_at:fixtureStory.rows[0].expires_at});
  assert.equal(fixtureStory.rows.length,1);
  assert.equal(fixtureStory.activityWrites(),0);
  assert.equal(fixtureStory.afterTasks.length,extra.schedulerThrows?0:1);
  for(const task of fixtureStory.afterTasks)await task();
  assert.equal(fixtureStory.activityWrites(),extra.schedulerThrows?0:1);
 }
 const disabled=fixture({flagged:false},null,{story:true,enabled:false});
 assert.equal((await disabled.submit()).status,403);
 assert.deepEqual(disabled.afterTasks,[]);
 assert.equal(disabled.activityWrites(),0);
});

test("permanent posts remain permanent",async()=>{
 const {submit,rows,afterTasks,activityWrites}=fixture({flagged:false});assert.equal((await submit()).status,200);
 assert.equal(rows[0].post_kind,"discussion");assert.equal(rows[0].expires_at,null);
 assert.equal(activityWrites(),1);assert.deepEqual(afterTasks,[]);
});

test("Story publication fails closed before moderation for unverified, suspended, MFA or revoked accounts",async()=>{
 for(const extra of [{unverified:true},{suspended:true},{mfa:true},{inactive:true},{sessionError:true}]){
  const {submit,events,rows}=fixture({flagged:false},null,{story:true,enabled:true,...extra});
  assert.equal((await submit()).status,403);assert.deepEqual(events,[]);assert.deepEqual(rows,[]);
 }
});
test("Story session revoked during moderation never uploads or publishes",async()=>{
 const {submit,events,rows}=fixture({flagged:false},null,{story:true,enabled:true,revokeAfterModeration:true});
 assert.equal((await submit()).status,403);assert.deepEqual(events,[["moderate","first photo"]]);assert.deepEqual(rows,[]);
});

test("community photo Stories require explicit rollout and policy confirmation",async()=>{
 const disabled=fixture({flagged:false},null,{story:true,enabled:true,audience:"community",communityEnabled:true});assert.equal((await disabled.submit()).status,403);assert.deepEqual(disabled.events,[]);
 const ready=fixture({flagged:false},null,{story:true,enabled:true,audience:"community",communityEnabled:true,policyReady:true});assert.equal((await ready.submit()).status,200);assert.equal(ready.rows[0].community_visible,true);assert.equal(Date.parse(ready.rows[0].expires_at)-Date.parse(ready.rows[0].created_at),86400000);
});

test("fan-group moderation preserves platform roles without inheriting a scoped club grant", async () => {
  const {mayModerateLegacyFanGroup: allowed} = await import("../lib/team-hq/fan-group-moderation.mjs");
  const base = {scoped:true,isPlatformAdmin:false,isPlatformModerator:false,hasPlatformAppointment:false};
  for (const explicitType of [undefined,null,"unknown","club_admin"]) assert.equal(allowed({...base,explicitType}),false);
  assert.equal(allowed({...base,explicitType:"club_admin",scoped:false}),true);
  assert.equal(allowed({...base,explicitType:"fan_co_moderator"}),true);
  assert.equal(allowed({...base,explicitType:"platform"}),true);
  assert.equal(allowed({...base,isPlatformAdmin:true}),true);
  assert.equal(allowed({...base,isPlatformModerator:true}),false);
  assert.equal(allowed({...base,isPlatformModerator:true,hasPlatformAppointment:true}),true);
});

test('quotes preserve source visibility and require moderated text and a live session', async () => {
  const sourceId = 'aaaaaaaa-0000-4000-8000-000000000001';
  const publishedId = 'bbbbbbbb-0000-4000-8000-000000000002';
  for (const scenario of ['approved', 'hidden', 'flagged', 'revoked']) {
    const writes = [];
    const source = { id: sourceId, status: 'approved', expires_at: null, body: 'Original', post_kind: 'discussion' };
    const viewer = {
      rpc: async name => {
        assert.equal(name, 'confirm_active_account_session');
        return {data:scenario !== 'revoked'};
      },
      from(table) {
        assert.equal(table, 'feed_posts');
        const query = {select:()=>query,eq:()=>query,or:()=>query,maybeSingle:async()=>({data:scenario === 'hidden' ? null : source})};
        return query;
      }
    };
    const admin = {
      auth: {getUser:async()=>({data:{user:{id:'fixture-player',email_confirmed_at:'2026-11-27'}}})},
      from(table) {
        if (table === 'feed_posts') return {insert:row=>({select:()=>({single:async()=>{writes.push(row);return {data:{id:publishedId}};}})})};
        const record = table === 'profiles' ? {account_type:'player',moderation_status:'active'} : {plan:'premium',status:'active'};
        return {select:()=>({eq:()=>table === 'admin_roles' ? {data:[]} : {maybeSingle:async()=>({data:record})}})};
      }
    };
    const handler = {};
    loadRoute(id => {
      if (screeningModules.has(id)) return screeningModules.get(id);
      if(id === 'next/server') return {NextResponse, after:()=>assert.fail('quote must not schedule Story accounting')};
      if(id === '@supabase/supabase-js') return {createClient:(_,key)=>key === 'admin' ? admin : viewer};
      if(id.endsWith('/membership-tier')) return {getHoopCheckEntitlements:()=>({canWriteHoopFeed:true})};
      if(id.endsWith('/auth/mfa-core')) return {assuranceForVerifiedUser:()=>({required:false})};
      throw Error('Unexpected dependency '+id);
    },handler,async(_,options)=>{
      assert.deepEqual(JSON.parse(options.body).input,[{type:'text',text:'What a finish'}]);
      return Response.json({results:[{flagged:scenario === 'flagged'}]});
    },{env:{NEXT_PUBLIC_SUPABASE_URL:'https://fixture.invalid',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'viewer',SUPABASE_SERVICE_ROLE_KEY:'admin',OPENAI_API_KEY:'fixture'}});
    const form = new FormData();
    form.set('kind','quote');form.set('post_id',sourceId);form.set('text','What a finish');
    const response = await handler.POST(new Request('http://localhost/api/hoopfeed/moderate',{method:'POST',headers:{Authorization:'Bearer fixture'},body:form}));
    const receipt = await response.json();
    assert.equal(receipt.allowed,scenario === 'approved');
    assert.equal(writes.length,scenario === 'approved' ? 1 : 0);
    if (writes.length) {
      assert.equal(writes[0].shared_post_id,sourceId);
      assert.equal(writes[0].body,'What a finish');
      assert.equal(writes[0].expires_at,null);
      assert.equal(receipt.post_id,publishedId);
    }
  }
});

test('recent-post screening outage fails closed before moderation or writes', async () => {
  const {submit,events,rows}=fixture({flagged:false},null,{recentError:true});
  const response=await submit();
  assert.equal(response.status,503);
  assert.equal((await response.json()).allowed,false);
  assert.deepEqual(events,[]);
  assert.deepEqual(rows,[]);
});
