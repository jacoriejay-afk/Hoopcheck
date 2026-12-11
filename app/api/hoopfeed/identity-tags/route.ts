import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {parseCollaborators,parseTagCommand,parseTagRows,tagId} from "../../../../lib/hoopfeed/identity-tag-contract";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function reply(body:object,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Vary":"Authorization"}});}
const unavailable=()=>reply({ok:false,message:"Tagging unavailable."},503);
const denied=()=>reply({ok:false,message:"Tag or post unavailable."},404);
async function context(request:Request){
 const token=(request.headers.get("authorization")||"").match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!token)return null;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)throw Error("Configuration unavailable");
 const auth={autoRefreshToken:false,persistSession:false};
 const viewer=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+token}}});
 const identity=await viewer.auth.getUser(token);
 if(identity.error||!identity.data.user||!tagId(identity.data.user.id)||!await native2MediaSessionAllowed(viewer,token,identity.data.user))return null;
 return {viewer,db:createClient(url,service,{auth}),uid:identity.data.user.id,token,user:identity.data.user};
}
type Context=NonNullable<Awaited<ReturnType<typeof context>>>;
async function active(ctx:Context){return native2MediaSessionAllowed(ctx.viewer,ctx.token,ctx.user);}
async function visiblePosts(ctx:Context,ids:string[]){
 if(!ids.length)return new Set<string>();
 const [posts,archives]=await Promise.all([
  ctx.viewer.from("feed_posts").select("id").in("id",ids).eq("status","approved").is("expires_at",null).is("shared_post_id",null).neq("post_kind","story").limit(51),
  ctx.viewer.from("feed_post_archives").select("post_id").eq("user_id",ctx.uid).in("post_id",ids).limit(51)
 ]);
 if(posts.error||archives.error||!Array.isArray(posts.data)||!Array.isArray(archives.data)||posts.data.length>ids.length||archives.data.length>ids.length||posts.data.some(row=>!ids.includes(row.id))||archives.data.some(row=>!ids.includes(row.post_id)))throw Error("Visibility unavailable");
 const hidden=new Set(archives.data.map(row=>row.post_id));
 return new Set<string>(posts.data.map(row=>row.id).filter(id=>!hidden.has(id)));
}
async function feedAccess(ctx:Context){
 const access=await ctx.viewer.rpc("can_use_unified_hoopfeed");
 return !access.error&&access.data===true;
}
export async function GET(request:Request){
 if(process.env.HOOPCHECK_IDENTITY_TAGS_ENABLED!=="true")return unavailable();
 try{
  const ctx=await context(request);if(!ctx)return reply({ok:false,message:"Verify your account."},401);
  const params=new URL(request.url).searchParams;
  const posts=params.getAll("post_id");
  if(posts.length>1||(posts.length===1&&!tagId(posts[0])))return reply({ok:false,message:"Invalid request."},400);
  if(!await feedAccess(ctx))return denied();
  const collaborations=params.getAll("collaborators");
  if (collaborations.length) {
    if (process.env.HOOPCHECK_COLLABORATIVE_POSTS_ENABLED !== "true") return unavailable();
    if (collaborations.length !== 1 || posts.length) return reply({ok:false,message:"Invalid request."},400);
    const ids=[...new Set(collaborations[0].toLowerCase().split(","))];
    if (ids.length > 25 || ids.some(id => !tagId(id))) return reply({ok:false,message:"Invalid request."},400);
    const visible=await visiblePosts(ctx,ids);
    const result=visible.size ? await ctx.db.rpc("hoopfeed_collaborators_candidate",{p_viewer:ctx.uid,p_posts:[...visible]}) : {data:[],error:null};
    const rows=result.error ? null : parseCollaborators(result.data,[...visible]);
    if (!rows || !await active(ctx) || !await feedAccess(ctx)) return unavailable();
    const current=await visiblePosts(ctx,[...visible]);
    return reply({ok:true,collaborators:rows.filter(row=>current.has(row.post_id))});
  }
  const post=posts[0]?.toLowerCase();
  const result=await ctx.db.rpc("hoopfeed_tag_list_candidate",{p_actor:ctx.uid,p_post:post??null});
  const rows=result.error?null:parseTagRows(result.data,ctx.uid,post);
  if(!rows)return unavailable();
  const visible=await visiblePosts(ctx,[...new Set(rows.map(row=>row.post_id))]);
  if(!await active(ctx)||!await feedAccess(ctx))return denied();
  return reply({ok:true,tags:rows.filter(row=>visible.has(row.post_id)&&(row.kind!=="collaboration"||process.env.HOOPCHECK_COLLABORATIVE_POSTS_ENABLED==="true"))});
 }catch{return unavailable();}
}
async function readCommand(request:Request){
 if(Number(request.headers.get("content-length")||0)>1024)return null;
 const reader=request.body?.getReader();if(!reader)return null;
 const decoder=new TextDecoder();let total=0,raw="";
 while(true){const item=await reader.read();if(item.done)break;total+=item.value.byteLength;if(total>1024){await reader.cancel();return null;}raw+=decoder.decode(item.value,{stream:true});}
 raw+=decoder.decode();
 try{return parseTagCommand(JSON.parse(raw));}catch{return null;}
}
export async function POST(request:Request){
 if(process.env.HOOPCHECK_IDENTITY_TAGS_ENABLED!=="true")return unavailable();
 try{
  const ctx=await context(request);if(!ctx)return reply({ok:false,message:"Verify your account."},401);
  const command=await readCommand(request);if(!command)return reply({ok:false,message:"Invalid tag request."},400);
  const {action,post_id,tagged_id,kind,media_index}=command;
  if(kind==="collaboration"&&action!=="remove"&&process.env.HOOPCHECK_COLLABORATIVE_POSTS_ENABLED!=="true")return unavailable();
  if(action==="accept"&&tagged_id!==ctx.uid||action==="create"&&tagged_id===ctx.uid)return denied();
  // Removal never discloses a post and remains available without paid access.
  if(action!=="remove"&&(!await feedAccess(ctx)||!(await visiblePosts(ctx,[post_id])).has(post_id)))return denied();
  if(!await active(ctx))return denied();
  const args={p_post:post_id,p_target:tagged_id,p_kind:kind,p_index:media_index};
  const result=action==="create"
   ?await ctx.db.rpc("hoopfeed_tag_create_candidate",{...args,p_author:ctx.uid})
   :await ctx.db.rpc("hoopfeed_tag_decide_candidate",{...args,p_actor:ctx.uid,p_action:action});
  if(result.error)return unavailable();
  if(result.data==="rate_limited")return reply({ok:false,message:"Tag limit reached. Try again later."},429);
  const allowed=action==="create"?["pending","duplicate"]:action==="accept"?["accepted","duplicate"]:["removed"];
  if(!allowed.includes(result.data))return denied();
  if(!await active(ctx))return unavailable();
  return reply({ok:true,status:result.data});
 }catch{return unavailable();}
}
