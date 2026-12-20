import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseCollaborators,parseTagCommand,parseTagRows} from "../../../lib/hoopfeed/identity-tag-contract.ts";
import {identityTagRequest,readPostCollaborators} from "../src/native/identityTags.ts";
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const key={post_id:id(1),tagged_id:id(2),kind:"photo",media_index:1};
const row={...key,author_id:id(3),state:"pending",created_at:"2026-12-09T00:00:00Z"};
test("tag commands reject forged actor fields, invalid attachments and unexpected types",()=>{
 assert.deepEqual(parseTagCommand({...key,action:"create"}),{...key,action:"create"});
 for(const input of [{...key,action:"create",author_id:id(3)},{...key,action:"create",media_index:0},{...key,action:"accept",kind:"video"},{...key,action:"delete"},null])assert.equal(parseTagCommand(input),null);
 assert.deepEqual(parseTagRows([row],id(2)),[row]);
 assert.equal(parseTagRows([row],id(4)),null);
 assert.equal(parseTagRows([row,row],id(2)),null);
 assert.equal(parseTagRows([row],id(2),id(9)),null);
});
test("native reads require stable caller token and reject unknown mutation receipts",async()=>{
 const stable={auth:{getSession:async()=>({data:{session:{user:{id:id(2)},access_token:"token"}},error:null})}};
 const request=async url=>({url,ok:true,status:200,redirected:false,json:async()=>({ok:true,tags:[row]})});
 assert.deepEqual(await identityTagRequest(stable,"https://hoopcheck.online",id(2),new AbortController().signal,undefined,undefined,request),{tags:[row]});
 let n=0;const changed={auth:{getSession:async()=>({data:{session:{user:{id:id(2)},access_token:++n===1?"token":"new"}},error:null})}};
 await assert.rejects(identityTagRequest(changed,"https://hoopcheck.online",id(2),new AbortController().signal,undefined,undefined,request));
 await assert.rejects(identityTagRequest(stable,"https://hoopcheck.online",id(2),new AbortController().signal,undefined,{...key,action:"accept"},async url=>({url,ok:true,status:200,redirected:false,json:async()=>({ok:true,status:"pending"})})));
});
test("API and native entry points enforce default-off and real caller scope",()=>{
 const route=readFileSync(new URL("../../../app/api/hoopfeed/identity-tags/route.ts",import.meta.url),"utf8");
 assert.match(route,/HOOPCHECK_IDENTITY_TAGS_ENABLED!=="true"/);
 assert.match(route,/viewer.auth.getUser\(token\)/);
 assert.match(route,/native2MediaSessionAllowed\(viewer,token,identity.data.user\)/);
 assert.match(route,/ctx.viewer.from\("feed_posts"\)/);
 assert.match(route,/ctx.viewer.from\("feed_post_archives"\)/);
 assert.match(route,/p_author:ctx.uid/);
 assert.match(route,/p_actor:ctx.uid/);
 assert.match(route,/rows.filter\(row=>visible.has\(row.post_id\)&&/);
 assert.match(route,/HOOPCHECK_COLLABORATIVE_POSTS_ENABLED!=="true"/);
 assert.match(route,/rows.filter\(row=>current.has\(row.post_id\)\)/);
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 assert.match(feed,/const tagVisible=identityTagsEnabled && Boolean\(uid && focused && canRead && blocksVerified && !reels && tagPanel\?\.scope===scope && \(!tagPanel.postId \|\| tagPost\)\)/);
 assert.match(feed,/canCreate=\{Boolean\(mentionLookupEnabled&&tagPost\?\.author_id===uid&&canWrite\)\}/);
 assert.match(feed,/<IdentityTagPanel owner=\{uid\}/);
 assert.match(feed,/tagAccess.current&&viewer.current.scope===scope&&viewer.current.uid===uid&&viewer.current.canRead/);
 const sql=readFileSync(new URL("../../../docs/sql/build24-identity-tags-candidate.sql",import.meta.url),"utf8");
 assert.equal((sql.match(/\$\$/g)||[]).length,10);
 assert.doesNotMatch(sql,/^as \$$/m);
});

test("Tagged profile and live Activity request summary retain participant and account boundaries",()=>{
 const profile=readFileSync(new URL("../app/players/[id].tsx",import.meta.url),"utf8");
 const panel=readFileSync(new URL("../components/IdentityTagPanel.tsx",import.meta.url),"utf8");
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 const alerts=readFileSync(new URL("../app/notifications.tsx",import.meta.url),"utf8");
 assert.match(profile,/identityTagsEnabled && mentionLookupEnabled && activeScreen && !offline && player.id===viewerId && accountType==="player" && account\?\.user.id===viewerId/);
 assert.match(profile,/params:\{tags:"accepted"\}/);
 assert.match(panel,/row.state==="accepted"&&row.tagged_id===owner/);
 assert.match(panel,/!blockedIds.includes\(row.author_id\)&&!blockedIds.includes\(row.tagged_id\)/);
 assert.match(feed,/params.tags!=="accepted"&&params.tags!=="requests"/);
 assert.match(feed,/initialTab:params.tags==="accepted"\?"tagged":"requests"/);
 assert.match(alerts,/result.tags.filter\(row=>row.tagged_id===uid&&row.state==="pending"\).length/);
 assert.match(alerts,/current===generation.current&&focused.current&&owner.current===uid/);
 assert.match(alerts,/owner.current = null;setTagAlert\(null\)/);
 assert.match(alerts,/params:\{tags:"requests"\}/);
 assert.match(alerts,/void withAlertDeadline\(async signal=>/);
});

test("co-author references require validated accounts and the requested post",()=>{
 const credit={post_id:id(1),profile_id:id(2),username:"valid_author"};
 assert.deepEqual(parseCollaborators([credit],[id(1)]),[credit]);
 assert.equal(parseCollaborators([credit],[id(3)]),null);
 assert.equal(parseCollaborators([credit,credit],[id(1)]),null);
 assert.equal(parseCollaborators([{...credit,username:"@invalid"}],[id(1)]),null);
 assert.deepEqual(parseTagCommand({action:"create",post_id:id(1),tagged_id:id(2),kind:"collaboration",media_index:0}),
  {action:"create",post_id:id(1),tagged_id:id(2),kind:"collaboration",media_index:0});
});

test("identity and co-author requests reject noncanonical receipts before reading response bodies",async()=>{
 const owner=id(2),origin="https://hoopcheck.online",client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:"token"}},error:null})}};
 for(const mode of ["exact","mismatch","redirected","empty"]){
  const c=new AbortController();let reads=0;
  const request=async(url,init)=>{
   assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");
   return {ok:true,status:200,url:mode==="mismatch"?url+"#wrong":mode==="empty"?"":url,redirected:mode==="redirected",json:async()=>{reads++;return {ok:true,tags:[row],status:"accepted",collaborators:[{post_id:id(1),profile_id:owner,username:"valid_author"}]};}};
  };
  const runs=[()=>identityTagRequest(client,origin,owner,c.signal,undefined,undefined,request),()=>identityTagRequest(client,origin,owner,c.signal,undefined,{...key,action:"accept"},request),()=>readPostCollaborators(client,origin,owner,c.signal,[id(1)],request)];
  for(const run of runs){if(mode==="exact")await run();else await assert.rejects(run());}
  assert.equal(reads,mode==="exact"?3:0);
 }
});
test("co-author cancellation prevents accepting a stalled response",async()=>{
 const owner=id(2),c=new AbortController();
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:"token"}},error:null})}};
 let started;const ready=new Promise(resolve=>{started=resolve;});
 const run=readPostCollaborators(client,"https://hoopcheck.online",owner,c.signal,[id(1)],async url=>({url,ok:true,status:200,redirected:false,json:()=>{started();return new Promise(()=>{});}}));
 await ready;c.abort();await assert.rejects(run);
});
test("native tag and co-author UI selects verified transport",()=>{
 const panel=readFileSync(new URL("../components/IdentityTagPanel.tsx",import.meta.url),"utf8");
 const alerts=readFileSync(new URL("../app/notifications.tsx",import.meta.url),"utf8");
 for(const line of panel.split("\n").filter(l=>/identityTagRequest\(|readPostCollaborators\(/.test(l)))assert.match(line,/firstPartyJsonFetch/);
 assert.match(alerts,/identityTagRequest\([^\n]*firstPartyJsonFetch/);
});
