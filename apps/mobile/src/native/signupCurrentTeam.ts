import type {SupabaseClient} from "@supabase/supabase-js";
import type {OwnProfile} from "./profileEditor";

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Signup may set an empty self-reported profile field only. Roster entries,
// affiliation proofs, reviewed team lists and season claims are not written.
export async function saveOwnSignupCurrentTeam(
 client:SupabaseClient,owner:string,selection:string,signal:AbortSignal,
 read:(client:SupabaseClient,owner:string)=>Promise<OwnProfile>,
):Promise<OwnProfile>{
 const name=selection.trim();
 if(!uuid.test(owner)||!name||name.length>160||Array.from(name).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)||signal.aborted)
  throw Error("Choose a valid current team.");
 const signed=async(expected?:string)=>{
  if(signal.aborted)throw Error("Current team could not be confirmed.");
  const r=await client.auth.getSession();
  if(signal.aborted||r.error||r.data.session?.user.id!==owner||!r.data.session.access_token||
     (expected!==undefined&&expected!==r.data.session.access_token))
   throw Error("Your session changed. Sign in to check your current team.");
  return r.data.session.access_token;
 };
 const token=await signed();
 const before=await read(client,owner);
 await signed(token);
 if(before.id!==owner||before.account_type!=="player"||before.free_agent||before.current_team)
  throw Error("Your account already has a career selection. Open Edit Profile to change it.");
 const base=()=>client.from("profiles").update({current_team:name})
  .eq("id",owner).eq("account_type","player").not("free_agent","is",true);
 const execute=(query:ReturnType<typeof base>)=>query.select("id").setHeader("Authorization","Bearer "+token).abortSignal(signal).maybeSingle();
 let result=await execute(base().is("current_team",null));
 if(result.error)throw Error("Current team could not be confirmed.");
 if(!result.data){
  // A few existing profiles represent an unset team as an empty string.
  // Do not overwrite a real team or an explicit free-agent state from another device.
  await signed(token);
  result=await execute(base().eq("current_team",""));
 }
 if(signal.aborted||result.error||result.data?.id!==owner)throw Error("Current team could not be confirmed.");
 await signed(token);
 const after=await read(client,owner);
 await signed(token);
 if(after.id!==owner||after.account_type!=="player"||after.free_agent||after.current_team!==name)
  throw Error("Current team could not be confirmed.");
 return after;
}
