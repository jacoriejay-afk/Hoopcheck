import test from "node:test";
import assert from "node:assert/strict";
import {cleanupStorageReel,cleanupDeletionStorageReels} from "../lib/hoopreels/storage-reel-cleanup.mjs";
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const ownerId=id(1),postId=id(2),fence=id(3),bucket="hoopfeed-private-videos",prefix="reel-processed/"+ownerId+"/"+postId+"/"+fence;
function fixture({issued=false,wrong=false,uncertain=false,publicBucket=false}={}){
 const journal=new Map([["video.mp4",{state:issued?"issued":"claimed",present:true,objectId:id(4),version:"v1"}],["thumbnail.jpg",{state:"claimed",present:false,objectId:null,version:null}]]);
 const effects=[];
 const client={rpc:async(name,args)=>{
  if(name==="storage_reel_deletion_list")return {data:[{postId,fence}]};
  assert.equal(args.p_post,postId);assert.equal(args.p_fence,fence);
  const j=journal.get(args.p_filename);
  if(args.p_action==="claim")return {data:{ownerId,postId,fence,objects:[...journal].map(([filename,{state,objectId,version}])=>({filename,state,objectId,version}))}};
  if(args.p_action==="inspect")return {data:{state:j.state,catalogState:j.present?"present":"absent"}};
  if(args.p_action==="issue"){assert.equal(j.state,"claimed");j.state="issued";return {data:true};}
  if(args.p_action==="settle"){assert.equal(j.present,false);j.state="confirmed";return {data:true};}
  if(args.p_action==="finish")return {data:[...journal.values()].every(x=>x.state==="confirmed")?"confirmed":null};
 },storage:{getBucket:async()=>({data:{id:bucket,public:publicBucket,versioningStatus:"DISABLED"}}),from:b=>{assert.equal(b,bucket);return {
 info:async path=>{assert.ok(path.startsWith(prefix+"/"));const name=path.split("/").at(-1),j=journal.get(name);return j.present?{data:{bucketId:bucket,name,id:wrong?id(9):j.objectId,version:j.version}}:{error:{status:404,statusCode:"404"}};},
 list:async(path,{search})=>{assert.equal(path,prefix);const j=journal.get(search);return {data:j.present?[{name:search,id:j.objectId}]:[]};},
 remove:async([path])=>{effects.push(path);if(uncertain)throw Error("unknown deletion");journal.get(path.split("/").at(-1)).present=false;return {data:[]};}
 }}}};return {client,effects,journal};
}
test("removes only one exact output, confirms both including never-created thumbnail",async()=>{let f=fixture();assert.equal(await cleanupStorageReel({client:f.client,postId,fence,enabled:true}),"confirmed");assert.deepEqual(f.effects,[prefix+"/video.mp4"]);});
test("unknown version, public bucket, and disabled mode never remove",async()=>{let f=fixture({wrong:true});assert.equal(await cleanupStorageReel({client:f.client,postId,fence,enabled:true}),"held");assert.equal(f.effects.length,0);let g=fixture({publicBucket:true});await assert.rejects(cleanupStorageReel({client:g.client,postId,fence,enabled:true}));assert.equal(g.effects.length,0);assert.equal(await cleanupStorageReel({client:g.client,postId,fence}),"disabled");});
test("ambiguous issued delete is never repeated",async()=>{let f=fixture({uncertain:true});assert.equal(await cleanupStorageReel({client:f.client,postId,fence,enabled:true}),"held");assert.equal(await cleanupStorageReel({client:f.client,postId,fence,enabled:true}),"held");assert.equal(f.effects.length,1);});
test("account deletion rechecks lease and refuses residual scope",async()=>{let f=fixture();let lease={requestId:id(5),ownerId,fence:id(6),policyVersion:"reviewed"};await assert.rejects(cleanupDeletionStorageReels({client:f.client,lease,assertCurrent:async()=>{}}));assert.deepEqual(f.effects,[prefix+"/video.mp4"]);});
