// Single protected Test-only qualification of the already approved, silent Reel.
import {createClient} from "@supabase/supabase-js";
import {createHash, randomBytes, randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {isolatedWorkerBindingMatches,isolatedProjectOrigin as origin,isolatedProjectRef} from "../lib/server/isolated-worker-project.mjs";

const post="cc0aac88-133f-47ea-b9f1-316e30736161";
const owner="ccab2fb6-534c-443b-b72f-b3316e906cff";
const ownerGrantId="d1d35582-f2b2-4ba9-afec-e69e3be02852";
const ownerGrantOldExpiry="2026-12-29T15:32:24.96693+00:00";
const ownerGrantCreated="2026-12-28T15:32:24.96693+00:00";
// PostgreSQL returns microseconds. Do not let Date's millisecond precision
// make a different grant timestamp look like the pinned original.
const exactUtc=(s)=>{
 if(typeof s!=="string")return null;
 const m=/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(s);
 return m?m[1]+"T"+m[2]+"."+(m[3]||"").padEnd(6,"0")+"Z":null;
};
const sameInstant=(a,b)=>exactUtc(a)!==null&&exactUtc(a)===exactUtc(b);
const fence="81f1c335-dc35-469e-9476-2e9f3dd82c4d";
const base="http://127.0.0.1:39871";
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
const anon=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const check=(ok)=>{if(!ok)throw Error("qualification refused");};

async function stopRoute(){
 if(!server)return true;
 if(!server.pid)return false;
 const alive=()=>{try{process.kill(-server.pid,0);return true;}catch(e){return e.code!=="ESRCH";}};
 if(!alive())return true;
 try{process.kill(-server.pid,"SIGTERM");}catch{}
 for(let i=0;i<50&&alive();i++)await delay(100);
 if(!alive())return true;
 try{process.kill(-server.pid,"SIGKILL");}catch{}
 for(let i=0;i<50&&alive();i++)await delay(100);
 return !alive();
}

const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
let stage="target",userId,viewerCreatedAt,login,server,createAttempt=false,followAttempt=false,ownerRenewAttempt=false,ownerRenewExpiry,ok=false,cleanup=true;
const grantId=randomUUID(),followId=randomUUID();
const email="reel-delivery-"+grantId+"@example.invalid";
const admin=isolatedWorkerBindingMatches(process.env.NEXT_PUBLIC_SUPABASE_URL,isolatedProjectRef,key)&&anon
 ?createClient(origin,key,opts):null;
const stableOwnerGrant=(r)=>r?.id===ownerGrantId&&r.user_id===owner&&r.stripe_customer_id===null&&
 r.stripe_subscription_id===null&&r.stripe_price_id===null&&r.plan==="pro"&&r.status==="active"&&r.access_status==="pro"&&
 r.cancel_at_period_end===true&&r.billing_interval==="month"&&sameInstant(r.created_at,ownerGrantCreated)&&
 sameInstant(r.updated_at,ownerGrantCreated);
const readOwnerGrant=async()=>{
 const [rows,authority]=await Promise.all([
  admin.from("subscriptions").select("id,user_id,stripe_customer_id,stripe_subscription_id,stripe_price_id,plan,status,access_status,current_period_end,billing_interval,cancel_at_period_end,created_at,updated_at").eq("user_id",owner).limit(2),
  admin.from("membership_authorizations").select("id,user_id,provider,plan,status,access_status,current_period_end,billing_interval,cancel_at_period_end").eq("user_id",owner).limit(2)
 ]);
 check(!rows.error&&rows.data?.length===1&&stableOwnerGrant(rows.data[0]));
 const a=authority.data?.[0];
 check(!authority.error&&authority.data.length===1&&a.id===ownerGrantId&&a.user_id===owner&&a.provider==="manual"&&
  a.plan==="pro"&&a.status==="active"&&a.access_status==="pro"&&a.cancel_at_period_end===true&&a.billing_interval==="month"&&
  sameInstant(a.current_period_end,rows.data[0].current_period_end));
 return rows.data[0];
};
const exactOwnerGrantUpdate=(oldExpiry,newExpiry)=>admin.from("subscriptions").update({current_period_end:newExpiry})
 .eq("id",ownerGrantId).eq("user_id",owner).is("stripe_customer_id",null).is("stripe_subscription_id",null)
 .is("stripe_price_id",null).eq("plan","pro").eq("status","active").eq("access_status","pro")
 .eq("billing_interval","month").eq("cancel_at_period_end",true).eq("created_at",ownerGrantCreated)
 .eq("updated_at",ownerGrantCreated).eq("current_period_end",oldExpiry).select("id,current_period_end");
async function verifyFixtureOwner(){
 const result=await admin.auth.admin.getUserById(owner);
 const u=result.data.user;
 check(!result.error&&u?.id===owner&&u.email?.endsWith("@example.invalid")&&u.email_confirmed_at&&u.is_anonymous!==true);
 const profile=await admin.from("profiles").select("id,display_name,account_type,is_adult,moderation_status,profile_visibility").eq("id",owner).single();
 check(!profile.error&&profile.data?.id===owner&&/synthetic|fixture|test/i.test(profile.data?.display_name||"")&&
 profile.data.account_type==="player"&&profile.data.is_adult===true&&profile.data.moderation_status==="normal"&&profile.data.profile_visibility==="public");
}
try{
 check(admin&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REF==="refs/heads/main"&&
  process.env.GITHUB_REPOSITORY==="jacoriejay-afk/Hoopcheck"&&process.env.GITHUB_EVENT_NAME==="workflow_dispatch"&&
  process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.HOOPREELS_STORAGE_DELIVERY_QUALIFICATION==="exact-test-v1");
 // The exact project-bound legacy service JWT has no user subject. An
 // operator-created synthetic edge must not emit a follower notification.
 const claims=JSON.parse(Buffer.from(key.split(".")[1],"base64url").toString("utf8"));
 check(claims.role==="service_role"&&claims.sub==null);
 stage="privacy-preflight";
 const guard=await admin.rpc("hoopcheck_media_issue_allowed",{p_owner:owner,p_legacy:false});
 check(!guard.error&&guard.data===true);
 stage="expired-synthetic-owner-preflight";
 await verifyFixtureOwner();
 const before=await readOwnerGrant();
 check(sameInstant(before.current_period_end,ownerGrantOldExpiry)&&Date.parse(before.current_period_end)<Date.now());
 const empty=await admin.rpc("read_durable_storage_reel_catalog");
 check(!empty.error&&Array.isArray(empty.data)&&empty.data.length===0);
 // Renew the sole previously approved synthetic fixture's expired manual
 // entitlement for this run only. Never insert or change a provider-backed row.
 stage="synthetic-owner-manual-renewal";
 ownerRenewExpiry=new Date(Date.now()+15*60000).toISOString();
 ownerRenewAttempt=true;
 const extended=await exactOwnerGrantUpdate(ownerGrantOldExpiry,ownerRenewExpiry);
 check(!extended.error&&extended.data?.length===1&&extended.data[0].id===ownerGrantId&&
 sameInstant(extended.data[0].current_period_end,ownerRenewExpiry));
 check(sameInstant((await readOwnerGrant()).current_period_end,ownerRenewExpiry));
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
 // Preserve a non-secret recovery marker before Auth can commit a request
 // whose response might be lost. Never log passwords or session tokens.
 console.log("SYNTHETIC_VIEWER_CREATE_INTENT "+JSON.stringify({marker:grantId,email}));
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{hc_reel_delivery_fixture:grantId}});
 check(!created.error&&created.data.user?.email===email&&created.data.user?.app_metadata?.hc_reel_delivery_fixture===grantId);
 userId=created.data.user.id;viewerCreatedAt=created.data.user.created_at;
 check(userId&&userId!==owner&&exactUtc(viewerCreatedAt));
 stage="synthetic-viewer-entitlement";
 const profile=await admin.from("profiles").upsert({id:userId,display_name:"Synthetic Reel playback viewer",account_type:"player",moderation_status:"normal",is_adult:true},{onConflict:"id"});
 check(!profile.error);
 const grant=await admin.from("subscriptions").insert({id:grantId,user_id:userId,plan:"pro",status:"active",access_status:"pro",current_period_end:new Date(Date.now()+15*60000).toISOString()});
 check(!grant.error);
 // The reviewed source is an original non-community post. Preserve its
 // actual visibility; establish one follower edge from the fresh synthetic
 // viewer to the exact fixture owner, using the bound service subject.
 stage="synthetic-viewer-follow-edge";
 followAttempt=true;
 const edge=await admin.from("follow_relationships").insert({id:followId,follower_id:userId,target_type:"player",target_id:owner}).select("id").single();
 check(!edge.error&&edge.data?.id===followId);
 stage="viewer-session";
 login=createClient(origin,anon,opts);
 const signed=await login.auth.signInWithPassword({email,password});
 check(!signed.error&&signed.data.user?.id===userId&&signed.data.session?.access_token);
 const token=signed.data.session.access_token;
 const scoped=createClient(origin,anon,{...opts,global:{headers:{Authorization:"Bearer "+token}}});
 const [verified,active]=await Promise.all([scoped.auth.getUser(token),scoped.rpc("confirm_active_account_session")]);
 check(!verified.error&&verified.data.user?.id===userId&&verified.data.user?.email_confirmed_at&&
  verified.data.user?.app_metadata?.hc_reel_delivery_fixture===grantId&&!active.error&&active.data===true);
 // The one-use issuance must not burn on an invisible source or the
 // expected embedded profile projection's missing privilege.
 stage="viewer-visible-source-preflight";
 const visible=await scoped.from("feed_posts").select("id,author_id,shared_post_id,expires_at,status,post_kind,profiles:profiles!feed_posts_author_id_fkey(display_name,username,account_type,avatar_url,avatar_moderation_status)").eq("id",post).maybeSingle();
 check(!visible.error&&visible.data?.id===post&&visible.data.author_id===owner&&
   visible.data.shared_post_id===null&&visible.data.expires_at===null&&visible.data.status==="approved"&&visible.data.post_kind!=="story");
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
 // Record the stage before cleanup; never mislabel this as the full run result.
 console.log("SIGNED_BYTES_AND_UNSIGNED_DENIAL_PASS: exact pinned Test video and poster; cleanup pending.");
}catch{console.error("Storage Reel qualification stopped: "+stage);}
finally{
 const routeStopped=await stopRoute();
 if(!routeStopped){
  cleanup=false;
  // The route may still be using the viewer. Preserve all viewer state until
  // a protected operator confirms shutdown and reconciles the exact fixture.
  if(userId)console.log("SYNTHETIC_VIEWER_HELD_BINDING "+JSON.stringify({id:userId,marker:grantId,createdAt:viewerCreatedAt}));
  console.error("Route shutdown unconfirmed; synthetic viewer retirement held.");
 }else{
 if(login){try{const r=await login.auth.signOut({scope:"global"});if(r.error)cleanup=false;}catch{cleanup=false;}}
 if(userId){
  try{
   const proof=await admin.auth.admin.getUserById(userId);
   check(!proof.error&&proof.data.user?.email===email&&proof.data.user?.app_metadata?.hc_reel_delivery_fixture===grantId&&sameInstant(proof.data.user.created_at,viewerCreatedAt));
   if(followAttempt){
    const edge=await admin.from("follow_relationships").select("id,follower_id,target_id,target_type").eq("id",followId).maybeSingle();
    check(!edge.error);
    if(edge.data){
     check(edge.data.follower_id===userId&&edge.data.target_id===owner&&edge.data.target_type==="player");
     const removed=await admin.from("follow_relationships").delete().eq("id",followId).eq("follower_id",userId).eq("target_type","player").eq("target_id",owner);
     check(!removed.error);
    }
    const absent=await admin.from("follow_relationships").select("id").eq("id",followId).maybeSingle();
    check(!absent.error&&!absent.data);
   }
   const gone=await admin.from("subscriptions").delete().eq("id",grantId).eq("user_id",userId)
    .is("stripe_customer_id",null).is("stripe_subscription_id",null).is("stripe_price_id",null)
    .eq("plan","pro").eq("status","active").eq("access_status","pro");check(!gone.error);
   const absentGrant=await admin.from("subscriptions").select("id").eq("user_id",userId).limit(1);
   check(!absentGrant.error&&absentGrant.data?.length===0);
   // A profile can have NO ACTION FK to Auth. Service role cannot establish
   // all private dependency/financial absence. Do not attempt Auth delete
   // or cascade here. Exact operator-only rollback candidate is required.
   console.log("SYNTHETIC_VIEWER_OPERATOR_BINDING "+JSON.stringify({id:userId,marker:grantId,createdAt:viewerCreatedAt}));
   cleanup=false;
  }catch{cleanup=false;}
 }else if(createAttempt)cleanup=false;
 }
 if(ownerRenewAttempt){
  try{
   await verifyFixtureOwner();
   const current=await readOwnerGrant();
   if(!sameInstant(current.current_period_end,ownerGrantOldExpiry)){
    check(sameInstant(current.current_period_end,ownerRenewExpiry));
    const restored=await exactOwnerGrantUpdate(ownerRenewExpiry,ownerGrantOldExpiry);
    check(!restored.error&&restored.data?.length===1&&restored.data[0].id===ownerGrantId&&
      sameInstant(restored.data[0].current_period_end,ownerGrantOldExpiry));
   }
   check(sameInstant((await readOwnerGrant()).current_period_end,ownerGrantOldExpiry));
  }catch{cleanup=false;}
 }
 if(!cleanup)console.error("Synthetic viewer cleanup requires exact protected operator reconciliation.");
}
if(!ok||!cleanup)process.exitCode=1;
else console.log("PASS: exact signed Test Reel and poster bytes, unsigned denial, disposable viewer/edge removed, exact synthetic manual lease restored; no production or new upload.");
