import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Attendance privacy action unavailable"},{status,headers});
export async function POST(request:Request){
 if(process.env.NATIVE2_ARENA_SELF_PRIVACY_ENABLED!=="true")return fail(404);
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 try{
  const body=await readJsonBody(request,1024);
  if(!body||typeof body!=="object"||Array.isArray(body))return fail(400);
  const b=body as Record<string,unknown>,action=b.action,keys=Object.keys(b);
  const game=typeof b.gameId==="string"&&uuid.test(b.gameId)?b.gameId.toLowerCase():null;
  const after=typeof b.after==="string"&&uuid.test(b.after)?b.after.toLowerCase():null;
  const exporting=action==="export"&&(keys.length===1||(keys.length===2&&after!==null));
  const removing=action==="delete_one"&&keys.length===3&&game!==null&&b.confirm===true;
  const clearing=action==="delete_all"&&keys.length===2&&b.confirm===true;
  if(!exporting&&!removing&&!clearing)return fail(400);
  const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const scoped=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),user=identity.data.user;
  if(identity.error||!user)return fail(401);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  const admin=createClient(url,service,{auth});
  const result=await admin.rpc("manage_native2_arena_self_privacy",{p_owner:user.id,p_action:action,p_game:game,p_after:after});
  if(result.error||!result.data||result.data.mode!=="self_reported")return fail(503);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  if(exporting){
   const rows=result.data.records;
   if(!Array.isArray(rows)||rows.length>100||typeof result.data.hasMore!=="boolean"||(result.data.hasMore&&rows.length!==100))return fail(503);
   let previous=after??"";
   const records=[];
   for(const row of rows){
    if(!row||typeof row.gameId!=="string"||!uuid.test(row.gameId)||row.gameId<=previous||row.status!=="self_reported"||typeof row.recordedAt!=="string"||!Number.isFinite(Date.parse(row.recordedAt)))return fail(503);
    previous=row.gameId;records.push({gameId:row.gameId,recordedAt:row.recordedAt,status:"self_reported"});
   }
   return NextResponse.json({mode:"self_reported",records,hasMore:result.data.hasMore,nextCursor:result.data.hasMore?previous:null},{headers});
  }
  if(!Number.isSafeInteger(result.data.deleted)||result.data.deleted<0||(removing&&result.data.deleted>1))return fail(503);
  return NextResponse.json({mode:"self_reported",deleted:result.data.deleted},{headers});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:503);}
}
