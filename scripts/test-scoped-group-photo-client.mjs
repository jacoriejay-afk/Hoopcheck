import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {requestScopedPhoto,validScopedPhotoFile} from "../lib/team-hq/scoped-group-photo.mjs";
const userId="11111111-1111-4111-8111-111111111111",clubId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",groupId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",requestId="cccccccc-cccc-4ccc-8ccc-cccccccccccc",submissionId="dddddddd-dddd-4ddd-8ddd-dddddddddddd",mediaId="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const scope={directory:"women",clubId,groupId,userId},membership={...scope,member:true},file={type:"image/png",size:100},receipt={ok:true,...scope,requestId,submissionId,mediaId,status:"staged_verified",published:false};
const run=(changes={})=>requestScopedPhoto({enabled:true,membership,requestId,caption:"Fixture caption",file,getSession:async()=>({userId,token:"fixture"}),send:async()=>receipt,...changes});
test("photo transport binds scope, account, request and staged-only result",async()=>{assert.deepEqual(await run({send:async v=>{assert.equal(v.groupId,groupId);assert.equal(v.requestId,requestId);assert.equal(v.file,file);return receipt;}}),receipt);for(const change of [{groupId:clubId},{userId:clubId},{requestId:mediaId},{published:true},{status:"published"},{path:"private"}])await assert.rejects(run({send:async()=>({...receipt,...change})}));});
test("invalid files, disabled flag, former membership and changed account fail closed",async()=>{assert.equal(validScopedPhotoFile({type:"image/gif",size:100}),false);assert.equal(validScopedPhotoFile({type:"image/png",size:4194305}),false);let calls=0;for(const changes of [{enabled:false},{membership:{...membership,member:false}},{file:{type:"image/gif",size:100}}])await assert.rejects(run({...changes,send:async()=>{calls++;return receipt;}}));assert.equal(calls,0);await assert.rejects(run({getSession:async()=>({userId:++calls===1?userId:clubId,token:"fixture"})}));const c=new AbortController();await assert.rejects(run({signal:c.signal,send:async()=>{c.abort();return receipt;}}));});
test("web composer is default off and refuses ambiguous retry",()=>{const source=readFileSync(new URL("../components/ScopedFanGroupPhotoComposer.tsx",import.meta.url),"utf8");assert.ok(source.includes("NEXT_PUBLIC_FAN_GROUP_SCOPED_PHOTO_ACCEPTED"));assert.ok(source.includes("setUncertain(true)"));assert.ok(source.includes("Not published."));assert.ok(source.includes('redirect:"error"'));});

test("native photo composer uses local selection, staged receipts and default-off gates",()=>{const source=readFileSync(new URL("../apps/mobile/components/ScopedFanGroupPhotoComposer.tsx",import.meta.url),"utf8");for(const fragment of ["EXPO_PUBLIC_FAN_GROUP_SCOPED_PHOTO_ACCEPTED","preparePhoto(asset)","expoPhotoBody(file)","firstPartyMediaFetch(target.toString()","setUncertain(true)","generation.current","Not published.","redirect:\"error\""])assert.ok(source.includes(fragment),fragment);});

test("native photo upload rechecks current session and exact response URL",()=>{const source=readFileSync(new URL("../apps/mobile/components/ScopedFanGroupPhotoComposer.tsx",import.meta.url),"utf8");for(const fragment of ["latest.data.session?.user.id!==membership.userId","selected.current?.photo!==file","response.url!==target.toString()","response.redirected===true","Authorization:\"Bearer \"+currentToken"])assert.ok(source.includes(fragment),fragment);});

test("photo read verifies exact URL, current user and response MIME",async()=>{
 const {requestScopedPhotoRead}=await import("../lib/team-hq/scoped-group-photo-read.mjs");
 const input={enabled:true,origin:"https://hoopcheck.online",scope:{directory:"women",clubId},userId,groupId,submissionId,mode:"member",getSession:async()=>({userId,token:"fixture"})};
 const request=async(url,options)=>{assert.equal(options.redirect,"error");assert.equal(options.headers.Authorization,"Bearer fixture");return {status:200,url,redirected:false,headers:new Headers({"content-type":"image/png","content-length":"12"}),arrayBuffer:async()=>new Uint8Array(12).buffer};};
 assert.match(await requestScopedPhotoRead({...input,request}),/^data:image\/png;base64,/);
 await assert.rejects(requestScopedPhotoRead({...input,request:async(url,options)=>({...await request(url,options),redirected:true})}));
 let calls=0;await assert.rejects(requestScopedPhotoRead({...input,request,getSession:async()=>({userId:++calls===1?userId:clubId,token:"fixture"})}));
});

test("photo read bounds streaming bytes before buffering and requires a size on native fallback",async()=>{
 const {requestScopedPhotoRead}=await import("../lib/team-hq/scoped-group-photo-read.mjs");
 const input={enabled:true,origin:"https://hoopcheck.online",scope:{directory:"women",clubId},userId,groupId,submissionId,mode:"member",getSession:async()=>({userId,token:"fixture"})};
 const run=(body,length=null)=>requestScopedPhotoRead({...input,request:async url=>({status:200,url,headers:new Headers({"content-type":"image/png",...(length===null?{}:{"content-length":String(length)})}),body,arrayBuffer:async()=>{throw Error("unexpected fallback");}})});
 assert.match(await run(new ReadableStream({start(c){c.enqueue(new Uint8Array(12));c.close();}})),/^data:image\/png;base64,/);
 let cancelled=false;await assert.rejects(run(new ReadableStream({start(c){c.enqueue(new Uint8Array(4194305));},cancel(){cancelled=true;}})));assert.equal(cancelled,true);
 await assert.rejects(run(new ReadableStream({start(c){c.enqueue(new Uint8Array(13));c.close();}}),12));
 let called=false;await assert.rejects(requestScopedPhotoRead({...input,request:async url=>({status:200,url,headers:new Headers({"content-type":"image/png"}),arrayBuffer:async()=>{called=true;return new Uint8Array(12).buffer;}})}));assert.equal(called,false);
});

test("native scoped photo reads select redirect-safe transport without removing shared streaming bounds",()=>{
 const view=readFileSync(new URL("../apps/mobile/components/ScopedFanGroupPhotoView.tsx",import.meta.url),"utf8");
 const adapter=readFileSync(new URL("../apps/mobile/src/native/firstPartyJsonFetch.ts",import.meta.url),"utf8");
 assert.ok(view.includes("request:firstPartyPhotoReadFetch"));
 assert.ok(view.includes("scopedMembershipAuthTransition"));
 assert.ok(view.includes('state!=="active"'));
 const read=adapter.slice(adapter.indexOf("export const firstPartyPhotoReadFetch:"));
 assert.ok(read.includes("expoFetch(url"));
 assert.ok(read.includes('redirect: "error"'));
 assert.ok(read.includes('credentials: "omit"'));
 assert.doesNotMatch(read,/\.arrayBuffer\(|\.blob\(|\.json\(/);
});
test("scoped photo read rejects mismatched response origin before consuming private bytes",async()=>{
 const {requestScopedPhotoRead}=await import("../lib/team-hq/scoped-group-photo-read.mjs");
 const input={enabled:true,origin:"https://hoopcheck.online",scope:{directory:"women",clubId},userId,groupId,submissionId,mode:"member",getSession:async()=>({userId,token:"fixture"})};
 let reads=0;
 for(const mode of ["redirected","query-mismatch"])await assert.rejects(requestScopedPhotoRead({...input,request:async url=>({status:200,url:mode==="query-mismatch"?url+"&unexpected=1":url,redirected:mode==="redirected",headers:new Headers({"content-type":"image/png","content-length":"12"}),arrayBuffer:async()=>{reads++;return new Uint8Array(12).buffer;}})}));
 assert.equal(reads,0);
});
