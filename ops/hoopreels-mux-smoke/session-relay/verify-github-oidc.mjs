// Review-only verifier for the existing protected GitHub Environment.
// No outbound request until a server handler explicitly verifies a token.
import {createRemoteJWKSet,customFetch,jwtVerify} from "npm:jose@6.1.3";
import {ghIssuer,ghAudience} from "./claims.mjs";
const endpoint=new URL("https://token.actions.githubusercontent.com/.well-known/jwks");
const keys=createRemoteJWKSet(endpoint,{
 timeoutDuration:4000,cooldownDuration:30000,cacheMaxAge:300000,
 [customFetch]:async (url,options)=>{
  if(new URL(url).href!==endpoint.href)throw new Error("Unavailable");
  const response=await fetch(endpoint.href,{method:"GET",headers:{Accept:"application/json"},redirect:"error",
   cache:"no-store",signal:options.signal});
  if(response.url!==endpoint.href||response.redirected||response.status!==200)throw new Error("Unavailable");
  return response;
 }
});
export async function verifyProtectedGitHubOidc(jwt){
 if(typeof jwt!=="string"||jwt.length>10000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jwt))throw new Error("Unavailable");
 const {payload,protectedHeader:h}=await jwtVerify(jwt,keys,{
  issuer:ghIssuer,audience:ghAudience,algorithms:["RS256"],
  requiredClaims:["iss","aud","exp","nbf","iat","sub","run_id","run_attempt","workflow_sha","environment","repository_id"],
  maxTokenAge:125,clockTolerance:5
 });
 if(typeof h.kid!=="string"||!h.kid||h.kid.length>160||h.jku||h.x5u||h.jwk||h.x5c)throw new Error("Unavailable");
 return payload;
}
