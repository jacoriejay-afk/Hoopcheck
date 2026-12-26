import {supabase} from "../lib/supabase";
import {readStableMfaSession} from "../../../../lib/auth/mfa-core";
import {emptyMode,emptyRelation,emptyProfile,emptyRequests,followUuid,parseFollowMode,parseFollowRelation,parseFollowProfile,parseFollowRequests,type FollowAction,type FollowMode,type FollowCursor} from "./followPrivacyContract";
export * from "./followPrivacyContract";
export const nativeFollowPrivacyEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_FOLLOW_REQUESTS_ENABLED==="true";
const held={enabled:false,status:"held"};
type RpcName="my_follow_account_mode"|"my_follow_relationship"|"change_follow_relationship"|"my_follow_requests"|"public_follow_account_view"|"get_public_player_card_selection";
async function signed(owner:string,name:RpcName,args:Record<string,unknown>,signal?:AbortSignal):Promise<unknown>{
 if(!nativeFollowPrivacyEnabled)return held;
 if(!followUuid.test(owner)||signal?.aborted)return null;
 const controller=new AbortController();
 const abort=()=>controller.abort();signal?.addEventListener("abort",abort,{once:true});
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  return await Promise.race([new Promise<null>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},12000);}), (async()=>{
   const session=await readStableMfaSession(supabase,owner);
   if(session.assurance.required||controller.signal.aborted)return null;
   const result=await supabase.rpc(name,args).setHeader("Authorization","Bearer "+session.token).abortSignal(controller.signal);
   const after=await readStableMfaSession(supabase,owner);
   return controller.signal.aborted||result.error||after.assurance.required||after.token!==session.token?null:result.data;
  })()]);
 }catch{return null;}finally{if(timer)clearTimeout(timer);signal?.removeEventListener("abort",abort);controller.abort();}
}
export async function readFollowAccountMode(owner:string,signal?:AbortSignal){return parseFollowMode(await signed(owner,"my_follow_account_mode",{p_mode:null,p_confirm_auto_approve:false},signal));}
export async function changeFollowAccountMode(owner:string,mode:FollowMode,confirmAutoApprove:boolean,signal?:AbortSignal){if(mode!=="public"&&mode!=="private")return emptyMode();return parseFollowMode(await signed(owner,"my_follow_account_mode",{p_mode:mode,p_confirm_auto_approve:confirmAutoApprove},signal));}
export async function readFollowRelationship(owner:string,target:string,signal?:AbortSignal){return followUuid.test(target)?parseFollowRelation(await signed(owner,"my_follow_relationship",{p_target_id:target},signal)):emptyRelation();}
export async function readProfileFollowView(owner:string,target:string,signal?:AbortSignal){return followUuid.test(target)?parseFollowProfile(await signed(owner,"public_follow_account_view",{p_target_id:target},signal),owner===target):emptyProfile();}
export async function changeFollowRelationship(owner:string,target:string|null,action:FollowAction,signal?:AbortSignal){
 if(!["follow","withdraw","unfollow","approve","decline","approve_all"].includes(action)||(action==="approve_all"?target!==null:!target||!followUuid.test(target)||target===owner))return emptyRelation();
 return parseFollowRelation(await signed(owner,"change_follow_relationship",{p_target_id:target,p_action:action},signal),action);
}
export async function readFollowRequests(owner:string,limit=20,cursor:FollowCursor|null=null,signal?:AbortSignal){
 if(!Number.isInteger(limit)||limit<1||limit>50||(cursor&&(!followUuid.test(cursor.requester_id)||!Number.isFinite(Date.parse(cursor.requested_at)))))return emptyRequests();
 return parseFollowRequests(await signed(owner,"my_follow_requests",{p_limit:limit,p_after:cursor?.requested_at??null,p_after_id:cursor?.requester_id??null},signal),limit);
}

export async function readProfileCardSelection(owner:string,target:string,signal?:AbortSignal){
 if(!followUuid.test(target))return null;
 const rows=await signed(owner,"get_public_player_card_selection",{p_player_id:target},signal);
 if(!Array.isArray(rows)||rows.length!==1)return null;
 const row=rows[0];
 if(row?.free_agent===true&&row.entity_id===null&&row.entity_type===null&&row.display_name===null)return {teamId:null,womens:false,teamName:null,freeAgent:true as const};
 if(typeof row?.entity_id==="string"&&followUuid.test(row.entity_id)&&(row.entity_type==="team"||row.entity_type==="womens-team")&&typeof row.display_name==="string"&&row.display_name.trim()&&row.free_agent===null)return {teamId:row.entity_id,womens:row.entity_type==="womens-team",teamName:row.display_name.trim().slice(0,160),freeAgent:null};
 return null;
}
