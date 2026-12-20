// Isolated operator adapter only. No client path, scheduler, credentials
// discovery, broad deletion, or calls that allocate billable Mux work.
import {cleanupIsolatedDirectReelMuxHttp} from "./direct-reel-mux-cleanup-http.mjs";
import {isolatedProjectOrigin,isolatedWorkerBindingMatches} from "../server/isolated-worker-project.mjs";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export async function runReviewedDirectMuxCleanup({env=process.env,reelId,createClient,request=fetch,
 cleanup=cleanupIsolatedDirectReelMuxHttp}={}){
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY,ref=env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF;
 const authorizedEnvironmentId=env.HOOPREELS_ISOLATED_APPROVED_MUX_ENVIRONMENT_ID,token=env.MUX_TOKEN_ID,secret=env.MUX_TOKEN_SECRET;
 const check=()=>uuid.test(reelId??"")&&env.HOOPREELS_ISOLATED_DIRECT_CLEANUP_APPROVED==="true"&&
  env.HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID===reelId&&env.HOOPREELS_ISOLATED_AUTO_PUBLISH!=="true"&&
  env.NEXT_PUBLIC_SUPABASE_URL===origin&&env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL===origin&&origin===isolatedProjectOrigin&&
  env.SUPABASE_SERVICE_ROLE_KEY===key&&env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF===ref&&isolatedWorkerBindingMatches(origin,ref,key)&&
  /^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/.test(authorizedEnvironmentId??"")&&
  env.HOOPREELS_ISOLATED_APPROVED_MUX_ENVIRONMENT_ID===authorizedEnvironmentId&&env.MUX_TOKEN_ID===token&&env.MUX_TOKEN_SECRET===secret&&
  typeof token==="string"&&token.length>0&&token.length<=512&&!/[\s:]/.test(token)&&
  typeof secret==="string"&&secret.length>0&&secret.length<=512&&!/\s/.test(secret);
 if(!check())return "held";
 const factory=createClient??(await import("@supabase/supabase-js")).createClient;
 const client=factory(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const rparams={p_reel:reelId,p_project:authorizedEnvironmentId};
 const rpc=async(name,extra)=>{
  if(!check())return null;
  const r=await client.rpc(name,{...rparams,...extra});
  return !r.error&&check()?r.data:null;
 };
 const sameLease=lease=>lease?.reel_id===reelId&&lease.project_binding===authorizedEnvironmentId;
 const result=await cleanup({reelId,authorizedEnvironmentId,authorization:"Basic "+Buffer.from(token+":"+secret).toString("base64"),
  request:async(...args)=>{if(!check())throw Error("Direct Reel cleanup held");return request(...args);},
  db:{withdrawalFenceV1:true,
   claim:async id=>id===reelId?rpc("claim_direct_reel_mux_withdrawal",{}):null,
   verify:async lease=>sameLease(lease)&&(await rpc("verify_direct_reel_mux_withdrawal",{p_lease:lease}))===true,
   confirm:async(lease,proof)=>sameLease(lease)&&(await rpc("confirm_direct_reel_mux_withdrawal",{p_lease:lease,p_proof:proof}))===true,
  },
 });
 return result.state==="provider_cleanup_confirmed"?"direct_provider_cleanup_verified":"held";
}
