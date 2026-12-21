// Operator-only hosted acceptance for the exact synthetic fixture. No Mux
// imports or calls, no production URL, no broad bucket query, no token output.
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {isolatedProjectOrigin,isolatedWorkerBindingMatches} from "../lib/server/isolated-worker-project.mjs";
import {createIsolatedReelStorageTransport} from "../lib/hoopreels/direct-reel-storage-transport.mjs";
import {createExactPrivateReelStorage} from "../lib/hoopreels/direct-reel-versioned-storage.mjs";
import {cleanupDirectReelRaw} from "../lib/hoopreels/direct-draft-raw-cleanup.mjs";
import {inspectVideoBytes} from "./run-story-video-inspection.mjs";

const raw="hoopreels-private-drafts";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const invalid=()=>Error("Isolated Reel Storage rehearsal held or requires reconciliation");
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const knownDenial=r=>[401,403,404].includes(r.status)||
 (r.status===400&&["401","403","404"].includes(String(r.storageStatus)));
const publicKey=(k,ref)=>{
 if(typeof k!=="string"||k.length>4096||/\s/.test(k))return false;
 if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(k))return true;
 try{
  const parts=k.split(".");
  if(parts.length!==3)return false;
  const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
  return claims?.role==="anon"&&claims?.ref===ref;
 }catch{return false;}
};
const synthetic=async()=>{
 const dir=await mkdtemp(join(tmpdir(),"hoopcheck-storage-rehearsal-"));
 try{
  const clip=join(dir,"synthetic.mp4");
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=black:s=64x64:r=24","-t","1",
   "-c:v","libx264","-threads","1","-pix_fmt","yuv420p",clip],{timeout:12000});
  return await readFile(clip);
 }finally{await rm(dir,{recursive:true,force:true});}
};

export async function rehearseDirectReelStorage({mode,env=process.env,fetcher=fetch,createClient,makeClip=synthetic}={}){
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,project=env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF,
  key=env.SUPABASE_SERVICE_ROLE_KEY,pub=env.HOOPCHECK_ISOLATED_PUBLISHABLE_KEY,
  owner=env.HOOPREELS_ISOLATED_STORAGE_TEST_OWNER,outsider=env.HOOPREELS_ISOLATED_STORAGE_TEST_OUTSIDER,
  draft=env.HOOPREELS_ISOLATED_STORAGE_TEST_DRAFT;
 if(origin!==isolatedProjectOrigin||!isolatedWorkerBindingMatches(origin,project,key)||
  env.HOOPREELS_ISOLATED_STORAGE_REHEARSAL_APPROVED!=="true"||
  ![owner,outsider,draft].every(x=>uuid.test(x??""))||new Set([owner,outsider,draft]).size!==3||
  !["preflight","stage","attest","withdraw","cleanup"].includes(mode))throw invalid();

 const transport=createIsolatedReelStorageTransport({origin,approvedRef:project,key,fetcher});
 const storage=await createExactPrivateReelStorage({origin,storage:transport,approved:true});
 const path=owner+"/"+draft+".mp4",target={bucket:raw,path};
 if(mode==="preflight"){
  const readback=await storage.inspectExactPath(target);
  if(readback.state!=="absent_confirmed")throw invalid();
  return "private_bucket_exact_listing_ready";
 }
 const factory=createClient??(await import("@supabase/supabase-js")).createClient;
 const rpc=async(client,name,args)=>{
  const q=await client.rpc(name,args);
  if(q.error)throw invalid();
  return q.data;
 };
 if(mode==="cleanup"){
  const service=factory(origin,key,options);
  return cleanupDirectReelRaw({owner,draft,storage,db:{
   plan:async()=>rpc(service,"plan_direct_reel_raw_cleanup",{p_owner:owner,p_draft:draft}),
   confirm:async(_owner,_draft,fence)=>rpc(service,"confirm_direct_reel_raw_cleanup",{p_owner:owner,p_draft:draft,p_fence:fence}),
  }});
 }
 // Existing short-lived signed disposable sessions are supplied by the
 // protected operator. Verify them with Auth before using either identity.
 if(!publicKey(pub,project)||pub===key)throw invalid();
 const user=async(id,bearer)=>{
  if(typeof bearer!=="string"||bearer.length>4096||bearer===key||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer))throw invalid();
  const cli=factory(origin,pub,{...options,global:{headers:{Authorization:"Bearer "+bearer}}});
  const verified=await cli.auth.getUser(bearer);
  if(verified.error||verified.data?.user?.id!==id||verified.data.user.is_anonymous===true)throw invalid();
  return {cli,bearer};
 };
 const own=await user(owner,env.HOOPREELS_ISOLATED_STORAGE_TEST_OWNER_TOKEN);
 const withdraw=()=>rpc(own.cli,"withdraw_my_direct_reel_draft",{p_draft:draft});
 if(mode==="withdraw"){
  if(await withdraw()!==true)throw invalid();
  return "withdrawn_wait_for_storage_quarantine";
 }
 if(mode==="attest"){
  const confirmed=await rpc(own.cli,"my_direct_reel_draft",{p_action:"confirm",p_draft:draft,p_bytes:null,p_ms:null,p_rights:false});
  if(confirmed?.id!==draft||confirmed.state!=="staged_private")throw invalid();
  const seen=await storage.inspectExactPath(target);
  if(seen.state!=="present")throw invalid();
  // Recreate the known synthetic bytes here. Any unrelated private upload,
  // changed encoder output, version or metadata holds the test.
  const expected=await makeClip();
  if(!Buffer.isBuffer(expected)||expected.length<1||expected.length>1_048_576)throw invalid();
  const {bytes}=await storage.readExact({...target,objectId:seen.id,version:seen.version,
   updatedAt:seen.updated_at,size:expected.length,mime:"video/mp4"});
  if(!bytes.equals(expected))throw invalid();
  const facts=await inspectVideoBytes(bytes,"video/mp4");
  if(facts.state!=="verified"||facts.audio!==false||!Number.isSafeInteger(facts.duration_ms)||
   facts.duration_ms<1||facts.duration_ms>10000)throw invalid();
  const service=factory(origin,key,options);
  const reel=await rpc(service,"record_inspected_direct_reel_subject",{
   p_owner:owner,p_draft:draft,p_storage:seen.id,p_version:seen.version,p_updated:seen.updated_at,
   p_bytes:bytes.length,p_sha:facts.sha256,p_ms:facts.duration_ms,p_width:facts.width,p_height:facts.height,p_audio:false,
  });
  if(typeof reel!=="string"||!uuid.test(reel))throw invalid();
  return "exact_synthetic_subject_attested";
 }
 const other=await user(outsider,env.HOOPREELS_ISOLATED_STORAGE_TEST_OUTSIDER_TOKEN);
 if((await storage.inspectExactPath(target)).state!=="absent_confirmed")throw invalid();
 const bytes=await makeClip();
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>1_048_576)throw invalid();
 const media=await inspectVideoBytes(bytes,"video/mp4");
 if(media.state!=="verified"||media.audio!==false||!Number.isSafeInteger(media.duration_ms)||media.duration_ms<1||media.duration_ms>10000)throw invalid();
 const reserve={p_action:"reserve",p_draft:draft,p_bytes:bytes.length,p_ms:media.duration_ms,p_rights:true};
 const confirm={p_action:"confirm",p_draft:draft,p_bytes:null,p_ms:null,p_rights:false};
 const probe=async(url,method,bearer,body)=>{
  const response=await fetcher(new URL("/storage/v1/object/"+url,origin),{method,redirect:"error",cache:"no-store",
   signal:AbortSignal.timeout(12000),headers:{apikey:pub,...(bearer?{Authorization:"Bearer "+bearer}:{}),
    ...(body?{"Content-Type":"video/mp4","x-upsert":"false"}:{})},...(body?{body}:{})});
  // A legacy Storage gateway can wrap an authorization denial in 400.
  // Do not count malformed request errors as a legitimate access denial.
  const size=Number(response.headers.get("content-length"));
  if(response.status===400&&size>0&&size<=4096&&response.headers.get("content-type")?.startsWith("application/json")){
   const data=await response.json();
   return {status:response.status,ok:false,storageStatus:data?.statusCode};
  }
  await response.body?.cancel();
  return response;
 };
 // Scope every HTTP operation to the same approved synthetic path.
 const object=raw+"/"+path;
 const reserveDenied=await other.cli.rpc("my_direct_reel_draft",reserve);
 if(!reserveDenied.error||reserveDenied.error.code!=="42501")throw invalid();
 const staged=await rpc(own.cli,"my_direct_reel_draft",reserve);
 if(staged?.id!==draft||staged.state!=="awaiting_upload")throw invalid();
 let pass=false;
 try{
  if(!knownDenial(await probe(object,"POST",other.bearer,bytes)))throw invalid();
  const upload=await probe(object,"POST",own.bearer,bytes);
  if(!upload.ok||upload.redirected)throw invalid();
  for(const actor of [other.bearer,own.bearer,undefined]){
   if(!knownDenial(await probe("authenticated/"+object,"GET",actor)))throw invalid();
  }
  const sent=await rpc(own.cli,"my_direct_reel_draft",confirm);
  if(sent?.state!=="staged_private"||sent?.id!==draft)throw invalid();
  const seen=await storage.inspectExactPath(target);
  if(seen.state!=="present")throw invalid();
  const exact=await storage.readExact({...target,objectId:seen.id,version:seen.version,updatedAt:seen.updated_at,size:bytes.length,mime:"video/mp4"});
  if(!exact.bytes.equals(bytes))throw invalid();

  const consent={p_draft:draft,p_rights:true,p_processing:true,p_version:"reel-direct-processing-v1"};
  if(await rpc(other.cli,"consent_my_direct_reel_processing",consent)!==false||
     await rpc(own.cli,"consent_my_direct_reel_processing",{...consent,p_processing:false})!==false||
     await rpc(own.cli,"consent_my_direct_reel_processing",consent)!==true)throw invalid();
  pass=true;
  return "exact_private_upload_and_consent_verified";
 }finally{
  // Never retry an ambiguous upload. Withdraw, then run exact-version
  // cleanup after the existing 15-minute in-flight window.
  if(!pass&&await withdraw()!==true)throw invalid();
 }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const receipt=await rehearseDirectReelStorage({mode:process.argv[2]});
  console.log("reel_storage_rehearsal: "+receipt);
  if(receipt==="held")process.exitCode=2;
 }catch{
  console.error("reel_storage_rehearsal: held_or_requires_reconciliation");
  process.exitCode=2;
 }
}
