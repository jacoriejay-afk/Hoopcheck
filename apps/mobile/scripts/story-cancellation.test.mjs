import {test} from "node:test";
import assert from "node:assert/strict";
import {readPhotoStories,publishPhotoStory} from "../src/native/photoStories.ts";
import {PublicationUnconfirmed} from "../src/native/mediaClient.ts";
const uid="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222", id="33333333-3333-4333-8333-333333333333";
const now=new Date("2026-11-27T12:00:00Z");
const ref=`hoopfeed-private-images/${uid}/${id}.jpg`;
const row={id,author_id:uid,body:"Training",image_url:ref,image_urls:[ref],status:"approved",video_url:null,post_kind:"story",community_visible:false,created_at:"2026-11-27T10:00:00Z",expires_at:"2026-11-28T10:00:00Z",profiles:{display_name:"Member"}};
const photo={uri:"file:///private/photo.jpg",name:"photo.jpg",type:"image/jpeg",size:4,width:720,height:720};
const makePhoto=async()=>new Blob(["data"],{type:"image/jpeg"});
const expiry=()=>new Date(Date.now()+86400000).toISOString();
function fixture({stage,stall,token="fixture",anonymous=false,archives=[],blocks=[],rows=[row],changed=false}={}){
 let sessions=0;const calls=[];
 const session=()=>({data:{session:{user:{id:changed&&sessions>1?other:uid},access_token:token}},error:null});
 const client={auth:{getSession:async()=>{sessions++;calls.push("session");return stage===(sessions===1?"session":"final")?stall():session();},getUser:async()=>{calls.push("verify");return stage==="verify"?stall():{data:{user:{id:uid,is_anonymous:anonymous}},error:null};}},from(table){
  const q={};for(const method of ["select","eq","gt","order","limit","setHeader","abortSignal","is","or","in"])q[method]=()=>q;
  q.then=(resolve,reject)=>{calls.push(table);const value=stage===table?stall():{data:table==="feed_posts"?rows:table==="user_blocks"?blocks:archives,error:null};return Promise.resolve(value).then(resolve,reject);};return q;
 }};return {client,calls};
}
for(const stage of ["session","verify","feed_posts","user_blocks","feed_post_archives","final"]){
 test(`Story read cancels a stalled ${stage} without returning late data`,async()=>{
  const c=new AbortController();let enter,release;const started=new Promise(r=>enter=r);const stall=()=>{enter();return new Promise(r=>release=r);};
  const f=fixture({stage,stall});const pending=readPhotoStories(f.client,uid,c.signal,undefined,now);await started;c.abort();await assert.rejects(pending,/Stories unavailable/);
  release({data:[],error:null});await new Promise(r=>setImmediate(r));
 });
}
test("anonymous sessions and malformed bearer are denied before database reads",async()=>{
 for(const options of [{anonymous:true},{token:"two tokens"},{token:""},{token:"x".repeat(8193)}]){const f=fixture(options);await assert.rejects(readPhotoStories(f.client,uid,new AbortController().signal,undefined,now),/Verify your account/);assert.ok(!f.calls.includes("feed_posts"));}
});
test("archived, blocked and changed account states never expose Story rows",async()=>{
 for(const options of [{archives:[{post_id:id}]},{blocks:[{blocked_id:uid}]}])assert.deepEqual((await readPhotoStories(fixture(options).client,uid,new AbortController().signal,undefined,now)).stories,[]);
 await assert.rejects(readPhotoStories(fixture({changed:true}).client,uid,new AbortController().signal,undefined,now),/Account changed/);
 assert.equal((await readPhotoStories(fixture().client,uid,new AbortController().signal,undefined,now)).stories[0].id,id);
});
test("malformed or unrelated archive projection is not treated as safe access",async()=>{
 for(const archives of [[null],[{post_id:other}],[{post_id:"bad"}],[{post_id:id},{post_id:id}]])await assert.rejects(readPhotoStories(fixture({archives}).client,uid,new AbortController().signal,undefined,now),/access could not be verified/);
});
test("invalid time and duplicate Story identifiers fail closed",async()=>{
 const f=fixture();await assert.rejects(readPhotoStories(f.client,uid,new AbortController().signal,undefined,new Date(NaN)));assert.equal(f.calls.length,0);
 await assert.rejects(readPhotoStories(fixture({rows:[row,{...row,id:row.id}]}).client,uid,new AbortController().signal,undefined,now),/Invalid Story response/);
});
test("cancelling during local photo preparation makes zero publication requests",async()=>{
 const c=new AbortController();let enter,release;const started=new Promise(r=>enter=r);let calls=0;
 const pending=publishPhotoStory("https://api.test",uid,"fixture","Caption",photo,c.signal,()=>{enter();return new Promise(r=>release=r);},async()=>{calls++;throw Error("unexpected");});
 await started;c.abort();await assert.rejects(pending,e=>!(e instanceof PublicationUnconfirmed)&&/cancelled/.test(e.message));release(await makePhoto());await new Promise(r=>setImmediate(r));assert.equal(calls,0);
});
for(const stage of ["request","json"]){test(`aborted ${stage} is uncertain after dispatch and never retries`,async()=>{
 const c=new AbortController();let enter,release;const started=new Promise(r=>enter=r);let calls=0;
 const stall=()=>{enter();return new Promise(r=>release=r);};
 const pending=publishPhotoStory("https://api.test",uid,"fixture","Caption",photo,c.signal,makePhoto,async url=>{calls++;return stage==="request"?stall():{ok:true,status:200,url:String(url),redirected:false,json:stall};});
 await started;c.abort();await assert.rejects(pending,PublicationUnconfirmed);release(stage==="request"?Response.json({allowed:true,story_expires_at:expiry()}):{allowed:true,story_expires_at:expiry()});await new Promise(r=>setImmediate(r));assert.equal(calls,1);
});}
test("exact successful receipt, explicit denial and redirect preserve publication states",async()=>{
 const args=["https://api.test",uid,"fixture","Caption",photo,new AbortController().signal,makePhoto],end=expiry();
 assert.equal(await publishPhotoStory(...args,async url=>({ok:true,status:200,url:String(url),redirected:false,json:async()=>({allowed:true,story_expires_at:end})})),end);
 await assert.rejects(publishPhotoStory(...args,async()=>Response.json({allowed:false,message:"Disabled"},{status:403})),e=>!(e instanceof PublicationUnconfirmed)&&e.message==="Disabled");
 let reads=0;await assert.rejects(publishPhotoStory(...args,async()=>({ok:true,status:200,url:"https://wrong.test",redirected:true,json:async()=>{reads++;return {allowed:true,story_expires_at:end};}})),PublicationUnconfirmed);assert.equal(reads,0);
});
test("publication rejects malformed tokens before creating the image or making a request",async()=>{
 for(const token of ["", "two tokens", "x".repeat(8193)])await assert.rejects(publishPhotoStory("https://api.test",uid,token,"Caption",photo,new AbortController().signal,()=>assert.fail("photo"),()=>assert.fail("network")),/valid photo/);
});
