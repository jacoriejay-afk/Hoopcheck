import {NextResponse} from "next/server";
import {createClient,type SupabaseClient} from "@supabase/supabase-js";
import sharp from "sharp";
import {assuranceForVerifiedUser} from "../../../lib/auth/mfa-core";
import {clubCoverMaxBytes,clubStyles,validClubBrandId,validClubDirectory} from "../../../lib/club-branding/model";
import {screenFeedTrust} from "../../../lib/hoopfeed/trust-screening";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const max=3*1024*1024;
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
function message(error:string,status:number){return NextResponse.json({error},{status,headers});}
function environment(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(process.env.HOOPCHECK_CLUB_BRANDING_ACCEPTED!=="true"||process.env.NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED!=="true"||!url||!key||!secret)return null;
 const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
 return {url,key,auth,admin:createClient(url,secret,{auth})};
}
function params(request:Request){
 const query=new URL(request.url).searchParams,directory=query.get("directory"),clubId=query.get("clubId");
 return validClubDirectory(directory)&&validClubBrandId(clubId)?{directory,clubId}:null;
}
async function member(env:NonNullable<ReturnType<typeof environment>>,request:Request){
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return null;
 const scoped=createClient(env.url,env.key,{auth:env.auth,global:{headers:{Authorization:"Bearer "+token}}});
 const [{data:{user},error},claims,active]=await Promise.all([scoped.auth.getUser(token),scoped.auth.getClaims(token),scoped.rpc("confirm_active_account_session")]);
 if(error||!user?.email_confirmed_at||user.is_anonymous===true||claims.error||claims.data?.claims.role!=="authenticated"||claims.data.claims.sub!==user.id||
 claims.data.claims.is_anonymous===true||assuranceForVerifiedUser(token,user).required||active.error||active.data!==true)return null;
 return user.id;
}
async function approved(admin:SupabaseClient,scope:NonNullable<ReturnType<typeof params>>){
 const directoryTable=scope.directory==="men"?"teams":"womens_teams";
 const [claim,club]=await Promise.all([
  admin.from("profile_claim_requests").select("id,requester_id").eq("entity_type","team").eq("team_directory",scope.directory)
   .eq("entity_id",scope.clubId).eq("status","approved").maybeSingle(),
  admin.from(directoryTable).select("id").eq("id",scope.clubId).maybeSingle(),
 ]);
 if(claim.error||club.error)throw Error("Claim lookup failed");
 if(!claim.data||club.data?.id!==scope.clubId)return null;
 const profile=await admin.from("profiles").select("account_type,moderation_status").eq("id",claim.data.requester_id).maybeSingle();
 if(profile.error)throw Error("Claimant unavailable");
 if(!profile.data||!["manager","club_admin"].includes(profile.data.account_type)||!["normal","warned"].includes(profile.data.moderation_status))return null;
 return claim.data as {id:string;requester_id:string};
}
export async function GET(request:Request){
 const e=environment(),scope=params(request);
 if(!e||!scope)return message("Club branding unavailable.",404);
 try{
  const claim=await approved(e.admin,scope);
  const cover=new URL(request.url).searchParams.get("cover");
  if(cover!==null){
   if(!claim||!validClubBrandId(cover))return message("Cover unavailable.",404);
   const result=await e.admin.from("club_branding").select("cover_jpeg").eq("directory",scope.directory).eq("club_id",scope.clubId).eq("claim_id",claim.id).eq("revision",cover).maybeSingle();
   const hex=result.data?.cover_jpeg;
   if(result.error||typeof hex!=="string"||!/^\\x[0-9a-f]+$/i.test(hex)||hex.length>2+2*clubCoverMaxBytes||hex.length%2)return message("Cover unavailable.",404);
   if((await approved(e.admin,scope))?.id!==claim.id)return message("Cover unavailable.",404);
   return new Response(Uint8Array.from(Buffer.from(hex.slice(2),"hex")),{headers:{...headers,"Content-Type":"image/jpeg","Content-Security-Policy":"default-src 'none'"}});
  }
  const actor=request.headers.has("authorization")?await member(e,request):null;
  const result=claim?await e.admin.from("club_branding_summary").select("revision,style,intro,has_cover").eq("directory",scope.directory).eq("club_id",scope.clubId).eq("claim_id",claim.id).maybeSingle():null;
  if(result?.error)throw Error("Branding unavailable");
  if(claim&&(await approved(e.admin,scope))?.id!==claim.id)return message("Club branding unavailable.",409);
  const row=result?.data;
  return NextResponse.json({revision:row?.revision??null,style:row?.style??"courtside",intro:row?.intro??"",hasCover:row?.has_cover===true,canEdit:!!actor&&claim?.requester_id===actor},{headers});
 }catch{return message("Club branding unavailable.",503);}
}
async function boundedForm(request:Request){
 const type=request.headers.get("content-type")??"",length=request.headers.get("content-length");
 if(!/^multipart\/form-data;/i.test(type)||type.length>300||!request.body||(length!==null&&(!/^\d+$/.test(length)||Number(length)>max+16384)))throw Error("Invalid form");
 return new Response(Uint8Array.from(await boundedBytes(request.body,max+16384,request.signal)),{headers:{"Content-Type":type}}).formData();
}
async function boundedBytes(body:ReadableStream<Uint8Array>,limit:number,signal?:AbortSignal){
 const reader=body.getReader(),parts:Uint8Array[]=[];let size=0;
 try{
  while(true){const next=await reader.read();if(next.done)break;
   size+=next.value.length;if(size>limit||signal?.aborted){await reader.cancel();throw Error("Request exceeds the allowed size");}
   parts.push(next.value);
  }
 }finally{reader.releaseLock();}
 return Buffer.concat(parts);
}

export async function POST(request:Request){
 const e=environment(),scope=params(request);
 if(!e||!scope)return message("Club branding unavailable.",404);
 try{
  const actor=await member(e,request),claim=await approved(e.admin,scope);
  if(!actor||claim?.requester_id!==actor)return message("An approved claim for this club is required.",403);
  const form=await boundedForm(request);
  const keys=["style","intro","action","expected"],allowed=[...keys,"cover"];
  if(keys.some(k=>form.getAll(k).length!==1)||form.getAll("cover").length>1||Array.from(form.keys()).some(k=>!allowed.includes(k)))return message("Check the club branding fields.",400);
  const style=form.get("style"),introValue=form.get("intro"),action=form.get("action"),expected=form.get("expected"),photo=form.get("cover");
  if(typeof style!=="string"||!clubStyles.some(x=>x===style)||typeof introValue!=="string"||[...introValue].length>280||
   (action!=="keep"&&action!=="remove"&&action!=="replace")||!(expected===""||validClubBrandId(expected))||
   (action==="replace"?!(photo instanceof File)||photo.size>max||photo.size<12||!["image/jpeg","image/png","image/webp"].includes(photo.type):photo!==null))return message("Check the cover and club introduction.",400);
  const intro=introValue.trim();
  if(screenFeedTrust(intro).blockCredentialRequest)return message("Remove requests for private credentials.",400);
  const old=await e.admin.from("club_branding_summary").select("revision,intro").eq("directory",scope.directory)
   .eq("club_id",scope.clubId).eq("claim_id",claim.id).maybeSingle();
  if(old.error||(old.data?.revision??"")!==expected)return message("Club branding changed. Refresh before trying again.",409);
  const changedIntro=(old.data?.intro??"")!==intro&&intro!=="";
  const slots=await e.admin.rpc("reserve_club_branding",{p_actor:actor,p_directory:scope.directory,p_club:scope.clubId});
  if(slots.error||slots.data!==true)return message("Please wait before changing club branding again.",429);
  let cover:Buffer|null=null;
  if(photo instanceof File){
   const image=sharp(Buffer.from(await photo.arrayBuffer()),{limitInputPixels:16000000,failOn:"error"});
   const meta=await image.metadata();
   if(!["jpeg","png","webp"].includes(meta.format)||Number(meta.pages??1)>1)return message("Choose a static JPEG, PNG or WebP.",400);
   // Decode, orient, crop, and re-encode. Sharp discards source metadata by default.
   cover=await image.rotate().resize(960,320,{fit:"cover",position:"centre"}).jpeg({quality:76,mozjpeg:true}).toBuffer();
   if(cover.length>clubCoverMaxBytes)return message("Choose a less detailed cover photo.",413);
  }
  if(changedIntro||cover){
   const moderationKey=process.env.OPENAI_API_KEY;
   if(!moderationKey)return message("Cover review is temporarily unavailable. Nothing was saved.",503);
   const input=[...(changedIntro?[{type:"text",text:intro}]:[]),...(cover?[{type:"image_url",image_url:{url:"data:image/jpeg;base64,"+cover.toString("base64")}}]:[])];
   const review=await fetch("https://api.openai.com/v1/moderations",{method:"POST",headers:{Authorization:"Bearer "+moderationKey,"Content-Type":"application/json"},body:JSON.stringify({model:"omni-moderation-latest",input}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
   if(!review.ok||review.redirected||!review.body)return message("Cover review is temporarily unavailable. Nothing was saved.",503);
   const result=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await boundedBytes(review.body,128*1024)));
   if(!review.ok||result?.results?.length!==1||typeof result.results[0]?.flagged!=="boolean")return message("Cover review is temporarily unavailable. Nothing was saved.",503);
   if(result.results[0].flagged)return message("This cover or introduction did not pass review. Nothing was saved.",422);
  }
  if(request.signal.aborted||await member(e,request)!==actor||(await approved(e.admin,scope))?.id!==claim.id)return message("Your club access changed. Nothing was saved.",409);
  const saved=await e.admin.rpc("save_club_branding",{p_actor:actor,p_directory:scope.directory,p_club:scope.clubId,p_expected:expected||null,p_style:style,p_intro:intro,p_action:action,p_cover:cover?"\\x"+cover.toString("hex"):null});
  if(saved.error||!validClubBrandId(saved.data))return message("The update could not be confirmed. Refresh before retrying.",409);
  return NextResponse.json({ok:true,revision:saved.data},{headers});
 }catch{return message("The update could not be confirmed. Refresh before retrying.",503);}
}
