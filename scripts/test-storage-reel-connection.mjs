import test from "node:test";
import assert from "node:assert/strict";
import {parseStorageReelManifest,issueStorageReelCatalog} from "../lib/hoopreels/storage-reel-catalog.ts";
import {resolveVideoSource,curatedReelCatalog} from "../lib/hoopreels/video-source.ts";
import {runStorageReelWorker} from "./run-storage-reel-worker.mjs";
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const origin="https://ucbdceaieyenljcwlhnj.supabase.co";
const entry={postId:id(1),ownerId:id(2),fence:id(3),videoId:id(4),thumbnailId:id(5),videoVersion:"v1",thumbnailVersion:"v2",durationMs:1000,width:720,height:1280};
function fixture({changed=false,permit=true,publicBucket=false}={}){
 const calls=[];
 const client={rpc:async(name,args)=>{calls.push(name);return name==="reserve_storage_reel_delivery"?{data:permit}:{data:[{...entry,...(changed?{videoVersion:"changed"}:{})}]};},storage:{
 getBucket:async()=>({data:{public:publicBucket}}),
 from:bucket=>({createSignedUrl:async(path,ttl)=>{assert.equal(bucket,"hoopfeed-private-videos");assert.equal(ttl,240);calls.push(path);return {data:{signedUrl:origin+"/storage/v1/object/sign/"+bucket+"/"+path+"?token=a.b.c"}};}})}};
 return {client,calls};
}
test("storage manifest and delivery bind private signed paths to exact source owner and fence",async()=>{
 const f=fixture();const manifest=parseStorageReelManifest([entry]);const r=await issueStorageReelCatalog(f.client,manifest,new Map([[entry.postId,entry.ownerId]]),id(6),origin);
 assert.equal(r.assets.length,1);assert.equal(r.assets[0].provider,"storage");assert.equal(f.calls[0],"reserve_storage_reel_delivery");assert.equal(f.calls.at(-1),"read_durable_storage_reel_catalog");
 assert.equal(resolveVideoSource({...r.assets[0],ownerId:id(9)}),null);assert.equal(resolveVideoSource({...r.assets[0],videoUrl:r.assets[0].videoUrl+"&download=1"}),null);
 assert.equal(curatedReelCatalog("mux",JSON.stringify(r.assets)).configured,false);
});
test("missing visibility, budget, changed receipt or public bucket never returns a signed asset",async()=>{
 for(const config of [{permit:false},{changed:true}]){
  const f=fixture(config);const r=await issueStorageReelCatalog(f.client,[entry],new Map([[entry.postId,entry.ownerId]]),id(6),origin);assert.equal(r.assets.length,0);
 }
 const f=fixture();assert.equal((await issueStorageReelCatalog(f.client,[entry],new Map([[entry.postId,id(7)]]),id(6),origin)).assets.length,0);assert.equal(f.calls.length,0);
 await assert.rejects(issueStorageReelCatalog(fixture({publicBucket:true}).client,[entry],new Map([[entry.postId,entry.ownerId]]),id(6),origin));
 assert.throws(()=>parseStorageReelManifest([entry,entry]));assert.throws(()=>parseStorageReelManifest([{...entry,videoId:entry.thumbnailId}]));
});
test("worker defaults off and invalid project cannot invoke client or provider",async()=>{
 const reject=()=>{throw Error("unexpected network");};
 assert.equal(await runStorageReelWorker({env:{},createClient:reject,request:reject}),"disabled");
 await assert.rejects(runStorageReelWorker({mode:"prepare",postId:entry.postId,env:{HOOPREELS_STORAGE_WORKER_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://example.test"},createClient:reject,request:reject}),/held/);
});
