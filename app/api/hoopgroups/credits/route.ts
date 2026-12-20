import {createClient} from "@supabase/supabase-js";
import {assuranceForVerifiedUser} from "../../../../lib/auth/mfa-core";
import {groupCreditMutation,groupCreditPending,type Bindings} from "../../../../lib/hoopgroups/group-credit-mutation";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const enabled=()=>process.env.HOOPGROUPS_GROUP_CREDITS_SERVER_ENABLED==="true";
const bindings:Bindings={enabled,connect(authorization,deadline){
  const token=authorization.slice("Bearer ".length);
  const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!endpoint||!key||!key.startsWith("sb_publishable_"))throw Error("Group credit configuration unavailable");
  const origin=new URL(endpoint);
  if(origin.protocol!=="https:"||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash)throw Error("Group credit configuration unavailable");
  const scopedFetch:typeof fetch=(input,init)=>{
   if(new URL(input instanceof Request?input.url:input).origin!==origin.origin)throw Error("Group credit origin mismatch");
   return fetch(input,{...init,cache:"no-store",redirect:"error",signal:init?.signal?AbortSignal.any([init.signal,deadline]):deadline});
  };
  const client=createClient(origin.origin,key,{global:{headers:{Authorization:authorization},fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}});
  return {
   async verify(){
    if(!enabled()||deadline.aborted)return null;
    const {data,error}=await client.auth.getUser(token);
    const user=data.user;
    if(error||!user?.email_confirmed_at||user.is_anonymous||assuranceForVerifiedUser(token,user).required)return null;
    const signed=await client.auth.getClaims(token),claims=signed.data?.claims;
    if(signed.error||!claims||claims.sub!==user.id||claims.role!=="authenticated"||"client_id" in claims||(claims.is_anonymous!==undefined&&claims.is_anonymous!==false))return null;
    const active=await client.rpc("confirm_active_account_session").abortSignal(deadline);
    return !active.error&&active.data===true&&enabled()&&!deadline.aborted?user.id:null;
   },
   async mutate({rpc,args}){return await client.rpc(rpc,args).abortSignal(deadline);},
   async pending(args){return await client.rpc("pending_hoop_group_credits",args).abortSignal(deadline);}
  };
 }};
export function POST(request:Request){return groupCreditMutation(request,bindings);}
export function GET(request:Request){return groupCreditPending(request,bindings);}
