import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
export const dynamic="force-dynamic";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Attendance review unavailable"},{status,headers});
export async function POST(request:Request){
 if(process.env.NATIVE2_ARENA_REVIEW_ENABLED!=="true")return fail(404);
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 try{
  const raw=await readJsonBody(request,1024);
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail(400);
  const row=raw as Record<string,unknown>;
  if(typeof row.checkinId!=="string"||!UUID.test(row.checkinId))return fail(400);
  const approve=row.decision==="verified"&&Object.keys(row).length===3&&typeof row.attestationId==="string"&&UUID.test(row.attestationId);
  const reject=row.decision==="rejected"&&Object.keys(row).length===2;
  if(!approve&&!reject)return fail(400);
  const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const scoped=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),reviewer=identity.data.user;
  if(identity.error||!reviewer)return fail(401);
  if(!await native2MediaSessionAllowed(scoped,token,reviewer))return fail(403);
  const role=await scoped.rpc("get_current_user_admin_role");
  if(role.error||role.data!=="admin")return fail(403);
  if(!await native2MediaSessionAllowed(scoped,token,reviewer))return fail(403);
  const admin=createClient(url,service,{auth});
  const result=await admin.rpc("review_native2_arena_attendance",{p_reviewer:reviewer.id,p_checkin:row.checkinId,p_decision:row.decision,p_attestation:approve?row.attestationId:null});
  if(result.error)return fail(503);
  if(result.data!==row.decision)return fail(409);
  return NextResponse.json({status:result.data},{headers});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:503);}
}
