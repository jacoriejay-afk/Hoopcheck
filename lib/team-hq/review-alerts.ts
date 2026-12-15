import type {SupabaseClient} from "@supabase/supabase-js";
import {sameAuthSessionToken} from "../auth/mfa-core.ts";

const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

/** Only the exact approved men's club owner can manage the existing preference.
 * The database RLS is authoritative; no service client or new grants. */
export async function requestClubReviewAlert(client:SupabaseClient,owner:string,teamId:string,value:boolean|undefined,signal:AbortSignal):Promise<boolean>{
 if(!uuid(owner)||!uuid(teamId)||signal.aborted||(value!==undefined&&typeof value!=="boolean"))throw Error("Invalid club alert request");
 const initial=await client.auth.getSession();
 const session=initial.data.session;
 if(initial.error||!session||session.user.id!==owner||!session.access_token||signal.aborted)throw Error("Verify your account");
 const token=session.access_token,header="Bearer "+token;
 const assertCurrent=async()=>{
   const current=await client.auth.getSession();
   if(signal.aborted||current.error||current.data.session?.user.id!==owner||!sameAuthSessionToken(token,current.data.session?.access_token??""))throw Error("Account changed");
 };
 const identity=await client.auth.getUser(token);
 if(identity.error||identity.data.user?.id!==owner)throw Error("Verify your account");
 await assertCurrent();
 const authCheck=await client.rpc("confirm_active_account_session").setHeader("Authorization",header).abortSignal(signal);
 if(authCheck.error||authCheck.data!==true)throw Error("Verify your account");
 await assertCurrent();
 const claim=await client.from("profile_claim_requests").select("id,entity_id,requester_id,entity_type,team_directory,status")
   .eq("requester_id",owner).eq("entity_id",teamId).eq("entity_type","team").eq("team_directory","men").eq("status","approved").limit(2).setHeader("Authorization",header).abortSignal(signal);
 if(claim.error||!Array.isArray(claim.data)||claim.data.length!==1||claim.data[0].requester_id!==owner||claim.data[0].entity_id!==teamId||claim.data[0].entity_type!=="team"||claim.data[0].team_directory!=="men"||claim.data[0].status!=="approved")throw Error("Approved club owner required");
 await assertCurrent();
 if(value!==undefined){
   const written=await client.from("team_manager_alert_preferences").upsert({user_id:owner,team_id:teamId,new_review:value},{onConflict:"user_id,team_id"})
     .select("user_id,team_id,new_review").setHeader("Authorization",header).abortSignal(signal).single();
   if(written.error||written.data?.user_id!==owner||written.data.team_id!==teamId||written.data.new_review!==value)throw Error("Preference change not confirmed");
   await assertCurrent();
 }
 const result=await client.from("team_manager_alert_preferences").select("user_id,team_id,new_review")
   .eq("user_id",owner).eq("team_id",teamId).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
 await assertCurrent();
 if(result.error)throw Error("Club alert preference unavailable");
 // Absence represents the documented default only after exact claim verification.
 if(result.data===null){if(value!==undefined)throw Error("Preference change not confirmed");return true;}
 if(result.data.user_id!==owner||result.data.team_id!==teamId||typeof result.data.new_review!=="boolean"||(value!==undefined&&result.data.new_review!==value))throw Error("Preference change not confirmed");
 return result.data.new_review;
}
