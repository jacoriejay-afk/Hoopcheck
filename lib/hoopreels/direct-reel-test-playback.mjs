// Operator-only isolated evidence. Never emit a URL, token, provider ID,
// response, manifest or key. No public routes, media mutations or allocation.
import {createPrivateKey,sign} from "node:crypto";
import {verifyIsolatedDirectMuxIdentity} from "./direct-reel-mux-cleanup-http.mjs";
import {boundedJson} from "./mux-ingest.mjs";
import {directMuxTestClipLimitMs} from "./reviewed-media-worker.mjs";

const api="https://api.mux.com", stream="https://stream.mux.com";
const id=/^[A-Za-z0-9_-]{8,120}$/;
const robot=/^rjob_[A-Za-z0-9_-]{3,115}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha=/^[a-f0-9]{64}$/;
const limit=64*1024;
const directMuxTestMaxSamples=3; // Exact approved provider cap; drift holds acceptance.
const silentSkips=new Set(["no_ready_text_track","no_cues"]);
const held=()=>Error("Isolated Reel signed playlist evidence unavailable");
const number=x=>typeof x==="number"&&Number.isFinite(x);
const matches=(x,p)=>typeof x==="string"&&p.test(x);
const clean=x=>number(x?.sexual)&&x.sexual>=0&&x.sexual<=0.3&&number(x?.violence)&&x.violence>=0&&x.violence<=0.4;

async function readPlaylist(response){
 const contentType=(response.headers.get("content-type")??"").split(";")[0].trim().toLowerCase();
 if(!["application/vnd.apple.mpegurl","application/x-mpegurl","audio/mpegurl","audio/x-mpegurl"].includes(contentType)||
  (response.headers.has("content-encoding")&&response.headers.get("content-encoding")!=="identity"))throw held();
 const len=response.headers.get("content-length");
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>limit))throw held();
 const reader=response.body?.getReader();
 if(!reader)throw held();
 try{
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0,value="";
  for(;;){
   const r=await reader.read();if(r.done)break;
   size+=r.value.byteLength;if(size>limit)throw held();
   value+=decoder.decode(r.value,{stream:true});
  }
  const lines=(value+decoder.decode()).split(/\r?\n/);
  if(lines[0]!=="#EXTM3U"||lines.length>4096||lines.some(l=>l.length>4096))throw held();
  if(!lines.some((l,i)=>(/^#EXT-X-STREAM-INF:/.test(l)||/^#EXTINF:[0-9]+(?:\.[0-9]+)?,/.test(l))&&
    /^[^#\s][^\r\n]*$/.test(lines[i+1]??"")))throw held();
  // Child URLs are not followed, parsed, returned or logged.
 } finally {void reader.cancel().catch(()=>{});}
}

/**
 * readBinding is a trusted protected-operator adapter, never a public RPC
 * or user input. It must first verify the same Reel's immutable database Mux
 * Test environment assignment, load the exact ready provider receipt, and
 * prove no-audio by decoding the same pinned synthetic source bytes.
 * Return only {reelId,environmentId,assetId,playbackId,jobId,sourceSha256,
 * noAudio,synthetic,publishEnabled}; use repeated fence checks, not a cached
 * authorization bool. This proof is Mux playlist access, not app ACL/device
 * acceptance or a published Reel.
 */
export async function verifyDirectReelTestSignedPlayback({approvedReelId,authorizedEnvironmentId,approvedSigningKeyId,
 authorization,signingPrivateKey,readBinding,request}={}){
 try{
  if(!matches(approvedReelId,uuid)||!matches(authorizedEnvironmentId,/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/)||
   !matches(approvedSigningKeyId,id)||!matches(authorization,/^Basic [A-Za-z0-9+/]{4,2048}={0,2}$/)||
   typeof signingPrivateKey!=="string"||signingPrivateKey.length<200||signingPrivateKey.length>4096||
   typeof request!=="function"||typeof readBinding!=="function")throw held();
  const key=createPrivateKey(signingPrivateKey.includes("-----BEGIN")?signingPrivateKey.replaceAll("\\n","\n"):Buffer.from(signingPrivateKey,"base64"));
  if(key.asymmetricKeyType!=="rsa"||key.asymmetricKeyDetails?.modulusLength!==2048)throw held();
  const load=async()=>{
   const b=await readBinding(approvedReelId,authorizedEnvironmentId);
   if(!b||b.reelId!==approvedReelId||b.environmentId!==authorizedEnvironmentId||b.noAudio!==true||
    b.synthetic!==true||b.publishEnabled!==false||!matches(b.assetId,id)||!matches(b.playbackId,id)||
    !matches(b.jobId,robot)||!matches(b.sourceSha256,sha))throw held();
   return {assetId:b.assetId,playbackId:b.playbackId,jobId:b.jobId,sourceSha256:b.sourceSha256};
  };
  const binding=await load();
  const verifyBinding=async()=>{
   const b=await load();
   if(Object.keys(binding).some(k=>binding[k]!==b[k]))throw held();
  };
  const transport=async(url,headers)=>{
   await verifyBinding();
   const r=await request(url,{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),headers});
   if(!r||r.redirected||r.url!==url){void r?.body?.cancel().catch(()=>{});throw held();}
   return r;
  };
  const json=async path=>{
   const r=await transport(api+path,{Authorization:authorization,Accept:"application/json"});
   const type=(r.headers.get("content-type")??"").split(";")[0];
   if(r.status!==200||type!=="application/json"){void r.body?.cancel().catch(()=>{});throw held();}
   const body=await boundedJson(r);
   if(!body?.data||typeof body.data!=="object"||Array.isArray(body.data))throw held();
   return body.data;
  };
  if(await verifyIsolatedDirectMuxIdentity({authorizedEnvironmentId,authorization,
    request:(url,init)=>transport(url,init.headers)})!==authorizedEnvironmentId)throw held();
  // System API read checks that this exact public key ID exists under the
  // verified development environment; the signed response proves key pairing.
  const publishedKey=await json("/system/v1/signing-keys/"+approvedSigningKeyId);
  if(publishedKey.id!==approvedSigningKeyId)throw held();
  const a=await json("/video/v1/assets/"+binding.assetId);
  if(a.id!==binding.assetId||a.test!==true||a.status!=="ready"||a.passthrough!=="hc-reel-direct:"+approvedReelId||
   !number(a.duration)||a.duration<=0||a.duration>directMuxTestClipLimitMs/1000||
   !Array.isArray(a.playback_ids)||a.playback_ids.length!==1||a.playback_ids[0]?.id!==binding.playbackId||a.playback_ids[0]?.policy!=="signed"||
   !Array.isArray(a.tracks)||a.tracks.length!==1||a.tracks[0]?.type!=="video")throw held();
  const j=await json("/robots/v1/jobs/moderate/"+binding.jobId), p=j.parameters,o=j.outputs;
  if(j.id!==binding.jobId||j.workflow!=="moderate"||j.status!=="completed"||
   p?.asset_id!==a.id||p?.on_flagged?.action!=="delete_playback_ids"||p?.max_samples!==directMuxTestMaxSamples||
   p?.sampling_interval!==5||p?.include_transcript!==true||p?.thresholds?.sexual!==0.3||p?.thresholds?.violence!==0.4||
   !Number.isSafeInteger(j.units_consumed)||j.units_consumed<100||j.units_consumed>100*directMuxTestMaxSamples||
   o?.exceeds_threshold!==false||o?.thumbnail_moderation?.status!=="completed"||!clean(o?.max_scores)||
   !Array.isArray(o?.thumbnail_scores)||o.thumbnail_scores.length<1||o.thumbnail_scores.length>directMuxTestMaxSamples||
   !o.thumbnail_scores.every(x=>clean(x)&&number(x.time)&&x.time>=0&&x.time<=a.duration)||
   (o.transcript_scores!==undefined&&(!Array.isArray(o.transcript_scores)||o.transcript_scores.length!==0))||
   // An omitted transcript result is accepted only behind both silence
   // proofs above (pinned-source decode plus exact video-only provider asset).
   // When Mux does return a transcript outcome, accept only benign skips.
   (o.transcript_moderation!==undefined&&(o.transcript_moderation?.status!=="skipped"||
    !silentSkips.has(o.transcript_moderation?.skip_reason))))throw held();

  const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
  const exp=Math.floor(Date.now()/1000)+120;
  const input=encode({alg:"RS256",typ:"JWT",kid:approvedSigningKeyId})+"."+
   encode({sub:binding.playbackId,aud:"v",exp,kid:approvedSigningKeyId});
  const url=stream+"/"+binding.playbackId+".m3u8";
  const headers={Accept:"application/vnd.apple.mpegurl","Accept-Encoding":"identity"};
  const denied=await transport(url,headers);
  void denied.body?.cancel().catch(()=>{});
  if(![401,403].includes(denied.status))throw held();
  const good=await transport(url+"?token="+input+"."+sign("RSA-SHA256",Buffer.from(input),key).toString("base64url"),headers);
  if(good.status!==200){void good.body?.cancel().catch(()=>{});throw held();}
  await readPlaylist(good);
  await verifyBinding();
  return "direct_test_signed_playlist_verified";
 } catch {throw held();}
}
