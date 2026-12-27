import {createClient} from "@supabase/supabase-js";
import {handleCompletionDelivered} from "../../../../lib/server/account-deletion-resend-delivery.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){
 return handleCompletionDelivered(request,process.env,async(url,service,args)=>{
  const client=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const result=await client.rpc("record_signed_account_deletion_delivery",args);
  if(result.error)throw Error("Signed completion delivery unavailable.");
  return result.data;
 });
}
