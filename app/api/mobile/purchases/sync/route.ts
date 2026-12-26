import { appleRequest,synchronizeApple } from "../../../../../lib/server/apple/service";
import { appleReply,appleFailure,appleJson } from "../../../../../lib/server/apple/http";
export const dynamic="force-dynamic";
export async function POST(request:Request){try{
 const {db,user,reviewWriter}=await appleRequest(request);const body=await appleJson(request);return appleReply({owner:user.id,...await synchronizeApple(db,user.id,body.signedTransaction,undefined,reviewWriter)});
}catch(error){return appleFailure(error);}}
