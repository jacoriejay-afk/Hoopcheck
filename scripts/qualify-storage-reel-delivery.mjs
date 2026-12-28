// Single protected Test-only qualification of the already approved, silent Reel.
import {createClient} from "@supabase/supabase-js";
import {createHash, randomBytes, randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {isolatedWorkerBindingMatches,isolatedProjectOrigin as origin,isolatedProjectRef} from "../lib/server/isolated-worker-project.mjs";

const post="cc0aac88-133f-47ea-b9f1-316e30736161";
const owner="ccab2fb6-534c-443b-b72f-b3316e906cff";
const fence="81f1c335-dc35-469e-9476-2e9f3dd82c4d";
const base="http://127.0.0.1:39871";
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
const anon=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const check=(ok)=>{if(!ok)throw Error("qualification refused");};
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
let stage="target",userId,login,server,createAttempt=false,ok=false,cleanup=true;
const grantId=randomUUID();
const email="reel-delivery-"+grantId+"@example.invalid";
const admin=isolatedWorkerBindingMatches(process.env.NEXT_PUBLIC_SUPABASE_URL,isolatedProjectRef,key)&&anon
 ?createClient(origin,key,opts):null;
try{
 check(admin&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REF==="refs/heads/main"
  &&process.env.HOOPREELS_STORAGE_DELIVERY_QUALIFICATION==="exact-test-v1");
 stage="privacy-preflight";
 const guard=await admin.rpc("hoopcheck_media_issue_allowed",{p_owner:owner,p_legacy:false});
 check(!guard.error&&guard.data===true);
 stage="manifest-preflight";
 const manifest=await admin.rpc("read_durable_storage_reel_catalog");
 check(!manifest.error&&Array.isArray(manifest.data)&&manifest.data.length===1);
 const m=manifest.data[0];
 check(m.postId===post&&m.ownerId===owner&&m.fence===fence&&m.durationMs>0&&m.durationMs<=1000);
 stage="route-start";
 server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--webpack","--hostname","127.0.0.1","--port","39871"],{
  detached:true,stdio:"ignore",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",HOOPREELS_CATALOG_ACCEPTED:"true",
   HOOPREELS_DURABLE_PUBLICATION_ENABLED:"true",HOOPREELS_STORAGE_DELIVERY_ENABLED:"true"}
 });
 let ready=false;
 for(let i=0;i<36&&!ready;i++){
  if(server.exitCode!==null)break;
  try{const r=await fetch(base+"/api/hoopreels/catalog",{signal:AbortSignal.timeout(5000),redirect:"error"});ready=r.status===401;}catch{}
  if(!ready)await delay(3000);
 }
 check(ready);
 stage="synthetic-viewer-create";
 const password=randomBytes(32).toString("base64url")+"!Aa1";
 createAttempt=true;
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{hc_reel_delivery_fixture:grantId}});
 check(!created.error&&created.data.user?.email===email&&created.data.user?.app_metadata?.hc_reel_delivery_fixture===grantId);
 userId=created.data.user.id;check(userId&&userId!==owner);
 stage="synthetic-viewer-entitlement";
 const profile=await admin.from("profiles").upsert({id:userId,display_name:"Synthetic Reel playback viewer",account_type:"player",moderation_status:"normal"},{onConflict:"id"});
 check(!profile.error);
 const grant=await admin.from("subscriptions").insert({id:grantId,user_id:userId,plan:"pro",status:"active",access_status:"pro",current_period_end:new Date(Date.now()+15*60000).toISOString()});
 check(!grant.error);
 stage="viewer-session";
 login=createClient(origin,anon,opts);
 const signed=await login.auth.signInWithPassword({email,password});
 check(!signed.error&&signed.data.user?.id===userId&&signed.data.session?.access_token);
 const token=signed.data.session.access_token;
 const scoped=createClient(origin,anon,{...opts,global:{headers:{Authorization:"Bearer "+token}}});
 const [verified,active]=await Promise.all([scoped.auth.getUser(token),scoped.rpc("confirm_active_account_session")]);
 check(!verified.error&&verified.data.user?.id===userId&&verified.data.user?.email_confirmed_at&&
  verified.data.user?.app_metadata?.hc_reel_delivery_fixture===grantId&&!active.error&&active.data===true);
 stage="signed-catalog-request";
 // Exactly one issuance attempt. No auto retry after any ambiguous result.
 const res=await fetch(base+"/api/hoopreels/catalog?post="+post,{headers:{Authorization:"Bearer "+token,"X-HoopCheck-Reel-Delivery":"storage-v1"},redirect:"error",signal:AbortSignal.timeout(90000)});
 check(res.status===200);
 const data=await res.json();
 check(data.configured===true&&Array.isArray(data.posts)&&data.posts.length===1&&data.posts[0].id===post);
 const source=data.posts[0].reel_source;
 check(source?.provider==="storage"&&source.postId===post&&source.ownerId===owner&&source.fence===fence&&source.expiresAt>Date.now());
 stage="signed-bytes";
 for(const [raw,file,bytes,digest] of [
  [source.videoUrl,"video.mp4",3325,"8c90572ccfe20a842ee59b6f57bc8f6339937e908ac09deac6fa15807337ae54"],
  [source.posterUrl,"thumbnail.jpg",989,"735881a82c5e0a60b13e4757229d37e9a5d8ee0afbfba0ba09244c5668eb3a38"]
 ]){
  const u=new URL(raw);
  check(u.origin===origin&&u.pathname==="/storage/v1/object/sign/hoopfeed-private-videos/reel-processed/"+owner+"/"+post+"/"+fence+"/"+file&&u.searchParams.getAll("token").length===1);
  const r=await fetch(u,{redirect:"error",signal:AbortSignal.timeout(15000)});
  check(r.ok&&Number(r.headers.get("content-length"))===bytes);
  const body=Buffer.from(await r.arrayBuffer());
  check(body.length===bytes&&createHash("sha256").update(body).digest("hex")===digest);
  const unsigned=new URL(u);unsigned.search="";
  const denied=await fetch(unsigned,{redirect:"error",signal:AbortSignal.timeout(10000)});
  check([400,401,403,404].includes(denied.status));await denied.body?.cancel();
 }
 ok=true;
}catch{console.error("Storage Reel qualification stopped: "+stage);}
finally{
 if(server?.pid){try{process.kill(-server.pid,"SIGTERM");}catch{}}
 if(login){try{const r=await login.auth.signOut({scope:"global"});if(r.error)cleanup=false;}catch{cleanup=false;}}
 if(userId){
  try{
   const proof=await admin.auth.admin.getUserById(userId);
   check(!proof.error&&proof.data.user?.email===email&&proof.data.user?.app_metadata?.hc_reel_delivery_fixture===grantId);
   const gone=await admin.from("subscriptions").delete().eq("id",grantId).eq("user_id",userId);check(!gone.error);
   const removed=await admin.auth.admin.deleteUser(userId);check(!removed.error);
  }catch{cleanup=false;}
 }else if(createAttempt)cleanup=false;
 if(!cleanup)console.error("Synthetic viewer cleanup requires exact protected operator reconciliation.");
}
if(!ok||!cleanup)process.exitCode=1;
else console.log("PASS: exact signed Test Reel and poster bytes, unsigned denial, disposable viewer removed; no production or new upload.");
