import {parseMarketOperation,marketRoleAllows,marketMutationSucceeded} from "./player-market-request.mjs";
import {validMarketResponse} from "./player-market-transport.mjs";
const scoutReads=new Set(["scout_players","my_board"]);
const reads=new Set([...scoutReads,"discover","jobs","discover_division","jobs_division","my_applications","recruiter_teams","recruiter_jobs","recruiter_applicants","my_matching_alerts"]);
const fail=(status,error)=>({status,body:{ok:false,error}});
export async function executeMarketRequest({enabled,scoutBoardEnabled=false,token,payload,authenticate,execute,confirmScoutRead}){
 if(enabled!==true)return fail(503,"Player Market is not available yet.");
 if(typeof token!=="string"||!token||token.length>8192||/\s/.test(token))return fail(401,"Sign in to continue.");
 const operation=parseMarketOperation(payload);
 if(!operation)return fail(400,"Invalid market request.");
 try{
  const caller=await authenticate(token);
  if(!caller||caller.authenticated!==true)return fail(401,"Session expired.");
  if(!marketRoleAllows(caller.role,operation.action))return fail(403,"Market action unavailable.");
  if(scoutReads.has(operation.action)&&scoutBoardEnabled!==true)return fail(503,"Player Market is not available yet.");
  // execute is request-scoped, uses the same verified JWT, and must enforce
  // database authorization. Never pass caller-controlled actor IDs.
  const result=await execute(token,operation);
  if(!result||result.error)return fail(503,"Market request unavailable.");
  const data=result.data;
  if(reads.has(operation.action)){
   if(!validMarketResponse(operation.action,data))return fail(503,"Market request unavailable.");
   if((operation.action==="discover_division"||operation.action==="jobs_division")&&operation.division!=="all"&&data.some(row=>row.division!==operation.division))return fail(503,"Market request unavailable.");
   // A private Scout/Board receipt cannot survive revoked access while the
   // database read was pending. Legacy Market behavior is unchanged.
   if(scoutReads.has(operation.action)&&(typeof confirmScoutRead!=="function"||await confirmScoutRead(token)!==true))
    return fail(403,"Market action unavailable.");
  }else if(operation.action==="my_alert_preferences"){
   if(!validMarketResponse(operation.action,data))return fail(403,"Market action unavailable.");
  }else if(!marketMutationSucceeded(operation.action,data))return fail(409,"Market change was not completed.");
  return {status:200,body:{ok:true,data}};
 }catch{return fail(503,"Market request unavailable.");}
}

