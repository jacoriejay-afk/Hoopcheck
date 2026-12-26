// Pure request gate shared by Next proxy and trusted broker. It grants no
// media access: only the exact non-user API route may verify this credential.
export const DM_MACHINE_OIDC_HEADER="x-hoopcheck-dm-oidc";
export const DM_MACHINE_OIDC_PATH="/api/internal/dm-media-machine-backend";
export function classifyDmMachineOidcHeader(request,path){
 if(!request?.headers?.has(DM_MACHINE_OIDC_HEADER))return {state:"absent"};
 const token=request.headers.get(DM_MACHINE_OIDC_HEADER);
 try{
  const u=new URL(request.url);
  // Headers combines repeated values with a comma; strict token grammar
  // rejects duplicates, whitespace, Bearer prefixes and malformed tokens.
  if(path!==DM_MACHINE_OIDC_PATH||u.pathname!==path||u.search||u.hash||request.method!=="POST"||
     request.headers.has("Authorization")||request.headers.has("Cookie")||
     (request.cookies?.getAll?.().length??0)>0||
     typeof token!=="string"||token.length>12000||!(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/).test(token))return {state:"reject"};
  return {state:"candidate",token};
 }catch{return {state:"reject"}}
}
