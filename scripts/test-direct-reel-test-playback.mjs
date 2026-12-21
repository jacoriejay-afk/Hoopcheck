import assert from "node:assert/strict";
import {generateKeyPairSync,verify} from "node:crypto";
import test from "node:test";
import {verifyDirectReelTestSignedPlayback} from "../lib/hoopreels/direct-reel-test-playback.mjs";

// Ephemeral local fixture, never sent to a provider.
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
function fixture(){
 const keys={reelId:"01234567-89ab-4cde-8901-0123456789ab",environmentId:"TestEnvA01",assetId:"TestAsset01",
  playbackId:"TestPlay001",jobId:"rjob_Test01",sourceSha256:"a".repeat(64),noAudio:true,synthetic:true,publishEnabled:false};
 const who={organization_name:"HoopCheck",environment_name:"HoopCheck Test",environment_type:"development",
  environment_id:keys.environmentId,permissions:["video:read","video:write"]};
 const asset={id:keys.assetId,test:true,status:"ready",passthrough:"hc-reel-direct:"+keys.reelId,duration:1,
  playback_ids:[{id:keys.playbackId,policy:"signed"}],tracks:[{type:"video"}]};
 const job={id:keys.jobId,workflow:"moderate",status:"completed",units_consumed:100,parameters:{asset_id:keys.assetId,
  on_flagged:{action:"delete_playback_ids"},max_samples:3,sampling_interval:5,include_transcript:true,thresholds:{sexual:0.3,violence:0.4}},
  outputs:{exceeds_threshold:false,thumbnail_moderation:{status:"completed"},max_scores:{sexual:0.001,violence:0.01},
   thumbnail_scores:[{time:0,sexual:0.001,violence:0.01}],transcript_scores:[],transcript_moderation:{status:"skipped",skip_reason:"no_ready_text_track"}}};
 const control={playback:"ok",unsigned:403,keyId:"TestKey001",calls:[]};
 const cfg={approvedReelId:keys.reelId,authorizedEnvironmentId:keys.environmentId,approvedSigningKeyId:control.keyId,
  authorization:"Basic dGVzdDp0ZXN0",signingPrivateKey:privateKey.export({type:"pkcs8",format:"pem"}),
  readBinding:async()=>keys,request:async(urlString,opts)=>{
   const url=new URL(urlString);
   assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");
   control.calls.push(url.hostname+url.pathname); // never record query
   let data,status=200,body,type="application/json";
   if(url.hostname==="api.mux.com"){
    assert.equal(opts.headers.Authorization??opts.headers.authorization,cfg.authorization);
    assert.equal(url.search,"");
    switch(url.pathname){
     case "/system/v1/whoami":data=who;break;
     case "/system/v1/signing-keys/"+cfg.approvedSigningKeyId:data={id:control.keyId};break;
     case "/video/v1/assets/"+keys.assetId:data=asset;break;
     case "/robots/v1/jobs/moderate/"+keys.jobId:data=job;break;
     default:throw Error("unexpected synthetic API route");
    }
    body=JSON.stringify({data});
   }else{
    assert.equal(url.hostname,"stream.mux.com");
    assert.equal(url.pathname,"/"+keys.playbackId+".m3u8");
    assert.equal(opts.headers.Authorization,undefined);
    const tok=url.searchParams.get("token");
    if(!tok){status=control.unsigned;body="unsigned response";}
    else{
     const [header,claims,sig]=tok.split(".");
     const decode=x=>JSON.parse(Buffer.from(x,"base64url"));
     assert.deepEqual(decode(header),{typ:"JWT",alg:"RS256",kid:cfg.approvedSigningKeyId});
     const {exp,...rest}=decode(claims);
     assert.deepEqual(rest,{sub:keys.playbackId,aud:"v",kid:cfg.approvedSigningKeyId});
     assert.ok(exp>=Date.now()/1000+118&&exp<=Date.now()/1000+120);
     assert.equal(verify("RSA-SHA256",Buffer.from(header+"."+claims),publicKey,Buffer.from(sig,"base64url")),true);
     type="application/vnd.apple.mpegurl";
     body=control.playback==="big"?"#EXTM3U\n"+"a".repeat(70*1024):control.playback==="html"?"<html>access</html>":
      "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nrelative.m3u8\n";
     if(control.playback==="rejection")throw Error("PROVIDER RESPONSE MUST NOT ESCAPE");
    }
   }
   const res=new Response(body,{status,headers:{"content-type":type}});
   Object.defineProperty(res,"url",{value:control.playback==="redirect"&&url.hostname==="stream.mux.com"?"https://example.invalid":urlString});
   return res;
  }};
 return {keys,who,asset,job,control,cfg};
}
const verifyProbe=f=>verifyDirectReelTestSignedPlayback(f.cfg);
const denied=f=>assert.rejects(verifyProbe(f),{message:"Isolated Reel signed playlist evidence unavailable"});
const noPlayback=f=>assert.equal(f.control.calls.filter(x=>x.startsWith("stream.mux.com")).length,0);
test("exact signed bound playlist is accepted, but unsigned access is denied without sending API credentials",async()=>{
 const f=fixture();assert.equal(await verifyProbe(f),"direct_test_signed_playlist_verified");
 assert.equal(f.control.calls.length,6);
});
test("only the exact reviewed Mux Test environment and key are acceptable",async()=>{
 for(const change of [f=>f.who.environment_id="ForeignEnv01",f=>f.who.environment_type="production",f=>f.control.keyId="ForeignKey1",
 f=>f.who.permissions=["video:read"],f=>f.keys.environmentId="ForeignEnv01"]){
  const f=fixture();change(f);await denied(f);noPlayback(f);
 }
});
test("rejects public, test-field mismatches, unbound asset, duration, audio or contradictory scores before HLS",async()=>{
 for(const change of [f=>f.asset.test=false,f=>f.asset.passthrough="hc-reel-direct:other",
  f=>f.asset.playback_ids[0].policy="public",f=>f.asset.duration=10.01,f=>f.asset.tracks.push({type:"audio"}),
  f=>f.job.parameters.asset_id="WrongAsset01",f=>f.job.status="processing",f=>f.job.outputs.exceeds_threshold=true,
  f=>f.job.outputs.thumbnail_scores[0].violence=0.42,f=>f.job.units_consumed=400,
  f=>f.job.outputs.thumbnail_moderation.status="skipped",f=>f.job.parameters.include_transcript=false]){
  const f=fixture();change(f);await denied(f);noPlayback(f);
 }
});
test("rejects unsigned success, foreign final URL, oversize/malformed playlists and redacts provider errors",async()=>{
 for(const change of [f=>f.control.unsigned=200,f=>f.control.playback="redirect",f=>f.control.playback="big",
  f=>f.control.playback="html",f=>f.control.playback="rejection"]){
  const f=fixture();change(f);await denied(f);
 }
});
test("a changing binding, lost silent-source proof or publication switch fails closed",async()=>{
 for(const change of [f=>f.keys.noAudio=false,f=>f.keys.publishEnabled=true,f=>f.keys.synthetic=false]){
  const f=fixture();change(f);await denied(f);noPlayback(f);
 }
 const f=fixture();let calls=0;
 f.cfg.readBinding=async()=>({...f.keys,sourceSha256:++calls<3?f.keys.sourceSha256:"b".repeat(64)});
 await denied(f);noPlayback(f);
});

test("transcript enabled for a pinned silent clip: accepts only documented skips or an absent result with explicit silence proof",async()=>{
 for(const reason of ["no_ready_text_track","no_cues"]){
  const f=fixture();f.job.outputs.transcript_moderation.skip_reason=reason;
  assert.equal(await verifyProbe(f),"direct_test_signed_playlist_verified");
 }
 {
  const f=fixture();
  delete f.job.outputs.transcript_moderation;
  delete f.job.outputs.transcript_scores;
  assert.equal(await verifyProbe(f),"direct_test_signed_playlist_verified");
  f.keys.noAudio=false;
  await denied(f);
 }
 for(const outcome of [null,{status:"skipped",skip_reason:"disabled"},{status:"skipped"},
  {status:"failed",skip_reason:"no_cues"},{status:"completed"}]){
  const f=fixture();f.job.outputs.transcript_moderation=outcome;await denied(f);noPlayback(f);
 }
 const f=fixture();
 f.job.outputs.transcript_scores=[{start_time:0,end_time:1,sexual:0,violence:0}];
 await denied(f);noPlayback(f);
});
