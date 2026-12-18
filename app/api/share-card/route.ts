import {createClient,type SupabaseClient} from "@supabase/supabase-js";
import {assuranceForVerifiedUser} from "../../../lib/auth/mfa-core";
import {approvedShareMedia,renderShareCard,type ShareCardModel} from "../../../lib/server/share-card-render";
import {shareCardSubject,shareCardType,type ShareCardSubject} from "../../../lib/share-card";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const noStore={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",Vary:"Authorization"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:noStore});
const unavailable=()=>json({available:false},404);
const buckets=new Map<string,{until:number;used:number}>();
const PLAYER_VIEWER_ROLES=new Set(["player","coach","agent","scout","manager","club_admin"]);
function allow(owner:string,availability:boolean){
 const now=Date.now();
 for(const [key,bucket] of buckets)if(bucket.until<=now)buckets.delete(key);
 const key=owner+":"+availability;
 let bucket=buckets.get(key);
 if(!bucket){if(buckets.size>=3000)return false;bucket={until:now+60000,used:0};buckets.set(key,bucket);}
 return ++bucket.used<=(availability?45:12);
}
const clean=(value:unknown,max=100)=>typeof value==="string"?Array.from(value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g," ").trim()).slice(0,max).join(""):"";
function clients(request:Request){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 const bearer=/^Bearer ([a-z0-9_.-]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!url||!key||!bearer)return null;
 const controller=new AbortController();
 if(request.signal.aborted)controller.abort();
 request.signal.addEventListener("abort",()=>controller.abort(),{once:true});
 const timer=setTimeout(()=>controller.abort(),14000);
 const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
 const doFetch:typeof fetch=(input,init)=>fetch(input,{...init,cache:"no-store",redirect:"error",signal:controller.signal});
 const scoped=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+bearer},fetch:doFetch}});
 const publicOnly=createClient(url,key,{auth,global:{fetch:doFetch}});
 return {scoped,publicOnly,url,bearer,dispose:()=>clearTimeout(timer)};
}
async function authorizedOwner(scoped:SupabaseClient,bearer:string){
 const [auth,claims,active]=await Promise.all([scoped.auth.getUser(bearer),scoped.auth.getClaims(bearer),scoped.rpc("confirm_active_account_session")]);
 const user=auth.data.user;
 if(auth.error||!user?.email_confirmed_at||user.is_anonymous||claims.error||claims.data?.claims.role!=="authenticated"||claims.data.claims.sub!==user.id||claims.data.claims.is_anonymous===true||active.error||active.data!==true||assuranceForVerifiedUser(bearer,user).required)return null;
 const profile=await scoped.rpc("get_own_profile");
 if(profile.error||profile.data?.id!==user.id||typeof profile.data.account_type!=="string"||!["normal","warned",null,undefined].includes(profile.data.moderation_status))return null;
 return {id:user.id,role:profile.data.account_type as string};
}
async function readCard(subject:ShareCardSubject,owner:{id:string;role:string},scope:NonNullable<ReturnType<typeof clients>>):Promise<ShareCardModel|null>{
 const {scoped,publicOnly,url}=scope;
 if(subject.kind==="player"){
  if(!PLAYER_VIEWER_ROLES.has(owner.role))return null;
  const [guest,viewer,block]=await Promise.all([
   publicOnly.rpc("get_public_player_profile",{p_user_id:subject.id}),
   scoped.rpc("get_public_player_profile",{p_user_id:subject.id}),
   owner.id===subject.id?Promise.resolve({error:null,data:null}):scoped.from("user_blocks").select("blocked_id").eq("blocker_id",owner.id).eq("blocked_id",subject.id).maybeSingle(),
  ]);
  // Authenticated access alone can include players-only or owner fields.
  // Only the verified anonymous projection is ever eligible for export.
  if(guest.error||viewer.error||block.error||block.data)return null;
  const row=Array.isArray(guest.data)?guest.data.find(p=>p?.id===subject.id):null;
  if(!row||!Array.isArray(viewer.data)||!viewer.data.some(p=>p?.id===subject.id))return null;
  const name=clean(row.display_name);
  if(!name)return null;
  return {subject,name,context:[clean(row.player_position,34),clean(row.current_team,72)].filter(Boolean).join(" · "),mediaUrl:approvedShareMedia(row.avatar_url,url,subject),stat:null};
 }
 const table=subject.kind==="team"?"teams":"womens_teams";
 const base=(c:SupabaseClient)=>{
  let query=c.from(table).select("id,name,country,league_name,logo_url").eq("id",subject.id).eq("active",true);
  if(subject.kind==="team")query=query.eq("basketball_type","mens");
  return query.maybeSingle();
 };
 const [publicTeam,viewerTeam]=await Promise.all([base(publicOnly),base(scoped)]);
 const row=publicTeam.data;
 if(publicTeam.error||viewerTeam.error||row?.id!==subject.id||viewerTeam.data?.id!==subject.id)return null;
 const name=clean(row.name);if(!name)return null;
 let stat:ShareCardModel["stat"]=null;
 if(subject.kind==="team"){
  // This is the same public active season projection shown in the team
  // directory history, not roster counts, review detail, or trust stats.
  const {data,error}=await publicOnly.from("team_league_memberships").select("season").eq("team_id",subject.id).eq("active",true).limit(101);
  if(!error&&data&&data.length<=100){
   const seasons=new Set(data.map(item=>clean(item.season,40)).filter(Boolean)).size;
   if(seasons>0)stat={label:seasons===1?"Listed season":"Listed seasons",value:String(seasons)};
  }
 }
 return {subject,name,context:[clean(row.league_name,68),clean(row.country,52)].filter(Boolean).join(" · "),mediaUrl:approvedShareMedia(row.logo_url,url,subject),stat};
}
function event(name:"sharecard_rendered"|"sharecard_opened"|"sharecard_shared",subject:ShareCardSubject,extra:Record<string,unknown>={}){
 console.info(name,{subject_type:shareCardType(subject),subject_id:subject.id,...extra});
}
async function handler(request:Request){
 const params=new URL(request.url).searchParams;
 const subject=shareCardSubject(params.get("kind"),params.get("id"));
 const format=params.get("format")??"portrait",availability=params.get("availability")==="1";
 if(!subject||(format!=="portrait"&&format!=="square"))return unavailable();
 const scope=clients(request);if(!scope)return json({available:false},401);
 try{
  const owner=await authorizedOwner(scope.scoped,scope.bearer);if(!owner)return json({available:false},401);
  if(!allow(owner.id,availability))return json({available:false},429);
  const model=await readCard(subject,owner,scope);if(!model)return unavailable();
  if(request.method==="POST"){
   const length=Number(request.headers.get("content-length")??"0");
   if(length>256)return json({ok:false},400);
   const reader=request.body?.getReader();if(!reader)return json({ok:false},400);
   let bytes=0,payload="";
   const decoder=new TextDecoder();
   for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>256){await reader.cancel();return json({ok:false},400);}payload+=decoder.decode(value,{stream:true});}
   let parsed;try{parsed=JSON.parse(payload+decoder.decode());}catch{return json({ok:false},400);}
   if(parsed?.event==="sharecard_opened")event(parsed.event,subject);
   else if(parsed?.event==="sharecard_shared"&&(parsed.target===null||parsed.target==="download"))event(parsed.event,subject,{target:parsed.target});
   else return json({ok:false},400);
   return json({ok:true});
  }
  if(availability)return json({available:true});
  const rendered=await renderShareCard(model,format);
  // A change in visibility/identity or version-sensitive fields while the
  // worker was rasterizing may not be served to the requester.
  const [current,membership]=await Promise.all([readCard(subject,owner,scope),scope.scoped.rpc("confirm_active_account_session")]);
  if(membership.error||membership.data!==true||!current||JSON.stringify(current)!==JSON.stringify(model))return unavailable();
  event("sharecard_rendered",subject,{cache_hit:rendered.cacheHit});
  return new Response(Uint8Array.from(rendered.bytes),{headers:{...noStore,"Content-Type":"image/png","Content-Length":String(rendered.bytes.length),"Content-Disposition":'inline; filename="hoopcheck-share-card.png"',ETag:'"'+rendered.version+'"'}});
 }catch{return json({available:false},503);}
 finally{scope.dispose();}
}
export const GET=handler;
export const POST=handler;
