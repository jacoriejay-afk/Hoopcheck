import type { NativeMediaFetch } from "./firstPartyJsonTypes.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Photo } from "./mediaTypes.ts";
import { isFeedId } from "./feedClient.ts";
import { PublicationUnconfirmed } from "./mediaClient.ts";
import { resolveStoryPhoto } from "./storyPhotoReference.ts";
import { storyRailAvatarUrl } from "./storyRailSnapshot.ts";

export const photoStoriesEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_PHOTO_STORIES_ENABLED === "true";
export const communityPhotoStoriesEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED==="true";
export type StoryAudience="followers"|"community";
export type Story = {audience:StoryAudience;id:string;author_id:string;body:string|null;image_url:string;video_url?:string;created_at:string;expires_at:string;profiles:{display_name:string|null;avatar_url?:string|null}|null};
export type StoryCursor={id:string;created_at:string};
export function storyVisible(row:Story,now=Date.now()):boolean{
 return Number.isFinite(Date.parse(row.expires_at))&&Date.parse(row.expires_at)>now;
}
/** Sequential navigation must not select an expired or no-longer-visible story. */
export function adjacentStoryId(rows:readonly Story[],selected:string,direction:-1|1,now=Date.now()):string|null{
 const visible=rows.filter(row=>storyVisible(row,now));
 const index=visible.findIndex(row=>row.id===selected);
 if(index<0)return null;
 return visible[index+direction]?.id??null;
}
function cursorValid(cursor:StoryCursor){return isFeedId(cursor.id)&&/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(cursor.created_at)&&Number.isFinite(Date.parse(cursor.created_at));}
type StoryReadScope = {own:true} | {id:string};
export async function readPhotoStories(client:SupabaseClient,uid:string,signal:AbortSignal,cursor?:StoryCursor,now=new Date(),allowCommunity=communityPhotoStoriesEnabled,allowReviewedVideo=false,scope?:StoryReadScope){
 if(!isFeedId(uid)||(cursor&&!cursorValid(cursor))||(scope&&"id" in scope&&(cursor||!isFeedId(scope.id)))||signal.aborted)throw Error("Invalid Story request.");
 const session=await client.auth.getSession();
 if(session.error||session.data.session?.user.id!==uid||signal.aborted)throw Error("Verify your account.");
 const token=session.data.session.access_token,header="Bearer "+token;
 const verified=await client.auth.getUser(token);
 if(verified.error||verified.data.user?.id!==uid||signal.aborted)throw Error("Verify your account.");
 let query=client.from("feed_posts").select("id,author_id,body,image_url,image_urls,video_url,post_kind,status,community_visible,created_at,expires_at,profiles:profiles!feed_posts_author_id_fkey(display_name,avatar_url,avatar_moderation_status)")
 .eq("status","approved").eq("post_kind","story").gt("expires_at",now.toISOString())
 .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(21).setHeader("Authorization",header).abortSignal(signal);
 if(scope)query="own" in scope?query.eq("author_id",uid):query.eq("id",scope.id);
 if(!allowReviewedVideo)query=query.is("video_url",null);
 if(!allowCommunity)query=query.eq("community_visible",false);
 if(cursor)query=query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
 const [listing,blocks]=await Promise.all([
  (async()=>{
   const result=await query;
   if(signal.aborted||result.error||!Array.isArray(result.data)||result.data.length>21)throw Error("Stories unavailable.");
   const rows=result.data;
   if(rows.some(row=>!cursorValid(row)||!isFeedId(row.author_id)||(scope&&("own" in scope?row.author_id!==uid:row.id!==scope.id)))||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error("Invalid Story response.");
   const page=rows.slice(0,20);
   const archives=page.length?await client.from("feed_post_archives").select("post_id").eq("user_id",uid).in("post_id",page.map(row=>row.id)).setHeader("Authorization",header).abortSignal(signal):{data:[],error:null};
   return {rows,page,archives};
  })(),
  client.from("user_blocks").select("blocked_id").eq("blocker_id",uid).limit(501).setHeader("Authorization",header).abortSignal(signal),
 ]);
 const {rows,page,archives}=listing;
 if(signal.aborted||blocks.error||archives.error||!Array.isArray(blocks.data)||!Array.isArray(archives.data)||blocks.data.length>500||blocks.data.some(row=>!isFeedId(row.blocked_id)))throw Error("Story access could not be verified.");
 const hidden=new Set(archives.data.map(row=>row.post_id)),blocked=new Set(blocks.data.map(row=>row.blocked_id));
 const stories:Story[]=page.filter(row=>row.status==="approved"&&row.post_kind==="story"&&(row.community_visible===false||(allowCommunity&&row.community_visible===true))&&(row.video_url===null&&resolveStoryPhoto(row.author_id,row.image_url,row.image_urls)||allowReviewedVideo&&row.community_visible===false&&row.image_url===null&&Array.isArray(row.image_urls)&&row.image_urls.length===0&&typeof row.video_url==="string"&&resolveReviewedStoryVideo(row.author_id,row.video_url))&&typeof row.expires_at==="string"&&Date.parse(row.expires_at)-Date.parse(row.created_at)===86400000&&Date.parse(row.expires_at)>now.getTime()&&!hidden.has(row.id)&&!blocked.has(row.author_id)).map(row=>({audience:row.community_visible===true?"community" as const:"followers" as const,id:row.id,author_id:row.author_id,body:typeof row.body==="string"?row.body:null,image_url:row.image_url||"",...(typeof row.video_url==="string"?{video_url:row.video_url}:{}),created_at:row.created_at,expires_at:row.expires_at,profiles:storyProfile(row.author_id,row.profiles)}));
 const current=await client.auth.getSession();
 if(signal.aborted||current.error||current.data.session?.user.id!==uid||current.data.session.access_token!==token)throw Error("Account changed.");
 return {stories,next:rows.length>20?{id:page[19].id,created_at:page[19].created_at}:null};
}
function storyProfile(owner:string,value:unknown):Story["profiles"]{
 const profile=Array.isArray(value)?value.length===1?value[0]:null:value;
 if(!profile||typeof profile!=="object")return null;
 const row=profile as {display_name?:unknown;avatar_url?:unknown;avatar_moderation_status?:unknown};
 return {display_name:typeof row.display_name==="string"?row.display_name:null,avatar_url:storyRailAvatarUrl(owner,row,process.env.EXPO_PUBLIC_SUPABASE_URL)};
}
export function resolveReviewedStoryVideo(owner:string,reference:string){
 const prefix="hoopfeed-private-videos/story-processed/"+owner+"/";
 return isFeedId(owner)&&reference.startsWith(prefix)&&/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/video\.mp4$/i.test(reference.slice(prefix.length))&&reference.slice(prefix.length).split("/").slice(0,2).every(isFeedId);
}
/** Native photoBody validates the on-disk size before returning its file descriptor.
 * Browser callers supply a Blob and must still match its actual byte length.
 * Never pass arbitrary remote URLs or an unrelated local file to FormData. */
export function appendStoryPhoto(form:FormData,photo:Photo,image:Blob){
 if(!image||image.type!=="image/jpeg")throw Error("Choose a valid JPEG photo.");
 if(typeof image.size==="number"){
  if(image.size!==photo.size||image.size<1||image.size>750000)throw Error("Choose a valid JPEG photo.");
  form.append("image",image,"photo.jpg");return;
 }
 const descriptor=image as unknown as {uri?:unknown;name?:unknown;type?:unknown};
 if(typeof descriptor.uri!=="string"||descriptor.uri!==photo.uri||!(/^(file:|content:)/.test(descriptor.uri))||descriptor.name!==photo.name||descriptor.name!=="photo.jpg"||descriptor.type!==photo.type)throw Error("Choose a valid JPEG photo.");
 // React Native FormData reads the file-backed part; its descriptor has no Blob size.
 form.append("image",image);
}
export async function publishPhotoStory(origin:string,uid:string,token:string,caption:string,photo:Photo,signal:AbortSignal,body:(photo:Photo)=>Promise<Blob>,request:NativeMediaFetch=fetch,audience:StoryAudience="followers",allowCommunity=communityPhotoStoriesEnabled){
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||!isFeedId(uid)||!token||caption.trim().length>2000||photo.type!=="image/jpeg"||!Number.isSafeInteger(photo.size)||photo.size<1||photo.size>750000||signal.aborted)throw Error("Choose a valid photo and caption.");
 if(audience!=="followers"&&!(audience==="community"&&allowCommunity))throw Error("Story audience unavailable.");
 url.pathname="/api/hoopfeed/moderate";
 const form=new FormData();form.append("kind","post");form.append("post_kind","story");form.append("audience",audience);form.append("text",caption.trim());const image=await body(photo);
 appendStoryPhoto(form,photo,image);
 if(signal.aborted)throw Error("Story cancelled.");
 let response:Awaited<ReturnType<NativeMediaFetch>>;
 try{response=await request(url,{method:"POST",headers:{Authorization:"Bearer "+token},body:form,cache:"no-store",redirect:"error",signal});}catch{throw new PublicationUnconfirmed("Story publication could not be confirmed. Refresh before attempting another.");}
 if(response.redirected||(response.url&&response.url!==url.toString()))throw new PublicationUnconfirmed("Story publication could not be confirmed. Refresh before attempting another.");
 const result=await response.json().catch(()=>null);
 if(signal.aborted)throw new PublicationUnconfirmed("Story publication could not be confirmed. Refresh before attempting another.");
 if(response.ok&&result?.allowed===true&&typeof result.story_expires_at==="string"&&Number.isFinite(Date.parse(result.story_expires_at))&&Date.parse(result.story_expires_at)>Date.now()&&Date.parse(result.story_expires_at)<=Date.now()+86400000+60000)return result.story_expires_at as string;
 if(response.status>=400&&response.status<500&&response.status!==408)throw Error(typeof result?.message==="string"?result.message.slice(0,300):"Story rejected. Your draft is kept.");
 throw new PublicationUnconfirmed("Story publication could not be confirmed. Refresh before attempting another.");
}
