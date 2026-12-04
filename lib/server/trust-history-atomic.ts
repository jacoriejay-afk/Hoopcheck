import type { SupabaseClient } from "@supabase/supabase-js";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function atomicTrustHistoryEnabled(flag:unknown){return flag==="true";}
export async function recordAtomicTrustHistory(db:SupabaseClient,model:unknown,targetType:unknown,targetId:string,score:number,now:Date):Promise<void>{
 if((model!=="v1"&&model!=="v2-utc-month")||
    (targetType!=="team"&&targetType!=="coach"&&!(model==="v2-utc-month"&&targetType==="womens-team"))||
    !uuid.test(targetId)||!Number.isInteger(score)||score<0||score>100||!Number.isFinite(now.getTime()))throw Error("Invalid Trust Score history.");
 const result=await db.rpc("record_trust_history_atomic",{p_model:model,p_target_type:targetType,p_target_id:targetId,p_score:score,p_day:now.toISOString().slice(0,10)});
 if(result.error||result.data!==true)throw Error("Atomic Trust Score history unavailable.");
}
