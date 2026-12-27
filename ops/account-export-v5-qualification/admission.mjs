// Read-only fixed-enum qualification admission diagnostics. No dependencies or network.
export const REF="oibsppyngtbfaitlxlvl";
export const ORIGIN="https://"+REF+".supabase.co";
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const EXTRA=["ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY","STRIPE_SECRET_KEY","APPLE_IAP_PRIVATE_KEY","MUX_TOKEN_ID","MUX_TOKEN_SECRET","ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED"];
export function keyContract(key,role){
 if(typeof key!=="string")return "shape";
 try{
  const p=key.split(".");
  if(p.length!==3||!p.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))return "shape";
  const h=JSON.parse(Buffer.from(p[0],"base64url")),c=JSON.parse(Buffer.from(p[1],"base64url"));
  if(h?.alg!=="HS256")return "algorithm";
  if(c?.iss!=="supabase")return "issuer";
  if(c?.ref!==REF)return "project";
  if(c?.role!==role)return "role";
  if(!(c?.exp>Math.floor(Date.now()/1000)))return "expiry";
  return "pass";
 }catch{return "shape";}
}
export function admission(e,{diagnostic=false}={}){
 const context=e.GITHUB_REPOSITORY_ID==="1398296057"&&e.GITHUB_ACTOR_ID==="336123767"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.GITHUB_RUN_ATTEMPT==="1"&&e.GITHUB_REF==="refs/heads/main"&&Number.isSafeInteger(Number(e.GITHUB_RUN_ID))&&Number(e.GITHUB_RUN_ID)>0&&/^[0-9a-f]{40}$/.test(e.GITHUB_SHA??"")&&e.V5_QUALIFICATION_PROJECT_REF===REF&&e.NEXT_PUBLIC_SUPABASE_URL===ORIGIN;
 const flags=diagnostic?e.V5_DIAGNOSTIC_ONLY==="true"&&!(e.V5_QUALIFICATION_ENABLED??"")&&!(e.V5_QUALIFICATION_PERMIT??"")&&!(e.V5_QUALIFICATION_ORDINARY_MEDIA_FLAG??""):!(e.V5_DIAGNOSTIC_ONLY??"")&&e.V5_QUALIFICATION_ENABLED==="true"&&!(e.V5_QUALIFICATION_ORDINARY_ISOLATED_FLAG??"")&&!(e.V5_QUALIFICATION_ORDINARY_MEDIA_FLAG??"")&&UUID.test(e.V5_QUALIFICATION_PERMIT??"");
 return {context:context?"pass":"held",flags:flags?"pass":"held",service:keyContract(e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,"service_role"),anon:keyContract(e.V5_QUALIFICATION_ANON_KEY,"anon"),unexpected:EXTRA.every(k=>!e[k]||e[k]==="false")?"pass":"held"};
}
export function reserveFailure(status,code){
 if(code==="PGRST202"||status===404)return "route";
 if(status===401||status===403||code==="42501")return "authorization";
 if(code==="55P03")return "busy";
 if(code==="57014")return "timeout";
 if(typeof code==="string"&&/^[0-9A-Z]{5}$/.test(code))return "database";
 if(!status)return "transport";
 return "other";
}
