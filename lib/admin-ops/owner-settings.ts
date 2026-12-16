import type {SupabaseClient} from "@supabase/supabase-js";
import {readStableMfaSession,sameVerifiedSession,type StableMfaSession} from "../auth/mfa-core.ts";
import {validateAnnouncement,announcementUpdate,type Announcement} from "./announcement.ts";
import {parseRuntimeControls,runtimeUpdate,type RuntimeControls,RUNTIME_FIELDS} from "./runtime.ts";

const fields="enabled,title,body,revision";
type Settings={announcement:Announcement;runtime:RuntimeControls};
type Operation={kind:"load"}|{kind:"announcement";value:Announcement}|{kind:"runtime";value:RuntimeControls};
function parseAnnouncement(input:unknown):Announcement{
 if(!input||typeof input!=="object")throw Error("Invalid announcement");
 const x=input as Partial<Announcement>;
 if(typeof x.enabled!=="boolean"||typeof x.title!=="string"||typeof x.body!=="string"||typeof x.revision!=="number")throw Error("Invalid announcement");
 const row={enabled:x.enabled,title:x.title,body:x.body,revision:x.revision};
 if(validateAnnouncement(row))throw Error("Invalid announcement");
 return row;
}
async function ownerScope(client:SupabaseClient,uid:string,signal:AbortSignal,anchor?:StableMfaSession){
 if(signal.aborted)throw Error("Cancelled");
 const session=await readStableMfaSession(client,uid);
 if(signal.aborted||session.assurance.level!=="aal2"||(anchor&&!sameVerifiedSession(anchor,session)))throw Error("Owner MFA required");
 const header="Bearer "+session.token;
 const [role,owner,active]=await Promise.all([
 client.rpc("get_current_user_admin_role").setHeader("Authorization",header).abortSignal(signal),
 client.rpc("is_approved_claim_owner").setHeader("Authorization",header).abortSignal(signal),
 client.rpc("confirm_active_account_session").setHeader("Authorization",header).abortSignal(signal)]);
 const after=await readStableMfaSession(client,uid);
 if(signal.aborted||role.error||role.data!=="admin"||owner.error||owner.data!==true||active.error||active.data!==true||after.assurance.level!=="aal2"||!sameVerifiedSession(session,after))throw Error("Owner MFA required");
 return session;
}
export async function ownerSettings(client:SupabaseClient,uid:string,op:Operation,signal:AbortSignal):Promise<Settings>{
 const scope=await ownerScope(client,uid,signal);
 const header="Bearer "+scope.token;
 const expected=op.kind==="announcement"?announcementUpdate(op.value):op.kind==="runtime"?runtimeUpdate(op.value):null;
 if(op.kind==="announcement"){
  const row=announcementUpdate(op.value);
  const write=await client.from("hc_public_announcement").update(row).eq("id",1).eq("revision",op.value.revision).select(fields).setHeader("Authorization",header).abortSignal(signal).single();
  if(write.error||JSON.stringify(parseAnnouncement(write.data))!==JSON.stringify(row))throw Error("Save not confirmed");
 }else if(op.kind==="runtime"){
  const row=runtimeUpdate(op.value);
  const write=await client.from("hc_runtime_controls").update(row).eq("id",1).eq("revision",op.value.revision).select(RUNTIME_FIELDS).setHeader("Authorization",header).abortSignal(signal).single();
  if(write.error||JSON.stringify(parseRuntimeControls(write.data))!==JSON.stringify(row))throw Error("Save not confirmed");
 }
 await ownerScope(client,uid,signal,scope);
 const [announcement,runtime]=await Promise.all([
 client.from("hc_public_announcement").select(fields).eq("id",1).setHeader("Authorization",header).abortSignal(signal).single(),
 client.from("hc_runtime_controls").select(RUNTIME_FIELDS).eq("id",1).setHeader("Authorization",header).abortSignal(signal).single()]);
 await ownerScope(client,uid,signal,scope);
 if(announcement.error||runtime.error)throw Error("Owner settings unavailable");
 const a=parseAnnouncement(announcement.data),r=parseRuntimeControls(runtime.data);
 if(!r||(op.kind==="announcement"&&JSON.stringify(a)!==JSON.stringify(expected))||(op.kind==="runtime"&&JSON.stringify(r)!==JSON.stringify(expected)))throw Error("Save not confirmed");
 return {announcement:a,runtime:r};
}
