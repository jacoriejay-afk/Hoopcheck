/** Private badge lookup. Never treats a locally supplied timestamp as eligibility. */
export async function readFoundingMember(url:string,token:string,signal:AbortSignal,request:typeof fetch=fetch){
 if(!token)return false;
 const response=await request(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});
 if(!response.ok)return false;
 const value:unknown=await response.json();
 return !!value&&typeof value==="object"&&"eligible" in value&&value.eligible===true;
}

/** Only used after the profile is already readable through the existing UI. */
export async function readPublicFoundingMember(client:import("@supabase/supabase-js").SupabaseClient,profileId:string,token:string,signal:AbortSignal){
 if(!token||!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(profileId)||signal.aborted)return false;
 const response=await client.rpc("get_profile_founder_badge",{p_profile_id:profileId})
  .setHeader("Authorization","Bearer "+token).abortSignal(signal);
 return !response.error&&!signal.aborted&&response.data===true;
}
