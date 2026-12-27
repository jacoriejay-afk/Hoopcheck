// Distinct non-user credential. No authorization on any other route.
export const APPLE_STEP6_PATH="/api/internal/account-deletion-apple-step6";
export const APPLE_STEP6_HEADER="x-hoopcheck-apple-step6-oidc";
export function classifyAppleStep6(request,path){
 if(!request?.headers?.has(APPLE_STEP6_HEADER))return {state:"absent"};
 try{const u=new URL(request.url),token=request.headers.get(APPLE_STEP6_HEADER);
 if(path!==APPLE_STEP6_PATH||u.pathname!==path||u.search||u.hash||request.method!=="POST"||
 request.headers.has("authorization")||request.headers.has("cookie")||request.headers.has("x-hoopcheck-dm-oidc")||
 (request.cookies?.getAll?.().length??0)>0||typeof token!=="string"||token.length>12000||
 !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return {state:"reject"};
 return {state:"candidate",token};}catch{return {state:"reject"}}
}
