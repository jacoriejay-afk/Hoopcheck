// REVIEW ONLY. Exact public Test JWKS for the protected V9 signed SDK paths.
import {createHash} from "node:crypto";
export const V9_JWKS_PATH="/auth/v1/.well-known/jwks.json";
const origin="https://oibsppyngtbfaitlxlvl.supabase.co";
const kidSha="38f1ada8e87e812f420ae8de56c91f03b7aa05bd235f79713dc683ac988b6473";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const isKid=(v:unknown)=>typeof v==="string"&&uuid.test(v)&&createHash("sha256").update(v).digest("hex")===kidSha;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const coordinate=(v:unknown)=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v)&&Buffer.from(v,"base64url").length===32&&Buffer.from(v,"base64url").toString("base64url")===v;
/** Header/claim continuity only. Actual Auth.getUser + SDK getClaims are mandatory. */
export function pinnedV9ActorToken(token:string,owner:string,session:string,now=Date.now()){
 try{
  if(!uuid.test(owner)||!uuid.test(session)||typeof token!=="string"||token.length>8192||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return false;
  const [h,p]=token.split("."),head=JSON.parse(Buffer.from(h,"base64url").toString("utf8")),claims=JSON.parse(Buffer.from(p,"base64url").toString("utf8"));
  return object(head)&&head.alg==="ES256"&&isKid(head.kid)&&object(claims)&&claims.iss===origin+"/auth/v1"&&claims.aud==="authenticated"&&claims.role==="authenticated"&&claims.sub===owner&&claims.session_id===session&&claims.is_anonymous!==true&&!("client_id" in claims)&&(claims.aal==="aal1"||claims.aal==="aal2")&&typeof claims.exp==="number"&&Number.isSafeInteger(claims.exp)&&claims.exp*1000>now;
 }catch{return false;}
}
export function exactV9JwksRequest(u:URL,method:string,headers:Headers,anon:string,bearer:string){
 return u.origin===origin&&u.pathname===V9_JWKS_PATH&&!u.username&&!u.password&&!u.hash&&!u.search&&method==="GET"&&headers.get("apikey")===anon&&headers.get("authorization")==="Bearer "+bearer;
}
/** Return the same real TLS response, not a synthetic/modifiable key or proof. */
export async function checkV9JwksResponse(response:Response){
 if(!response.ok||response.redirected||(response.url&&response.url!==origin+V9_JWKS_PATH))throw Error("Qualification unavailable");
 const bytes=await response.clone().arrayBuffer();
 if(bytes.byteLength>8192)throw Error("Qualification unavailable");
 const body=JSON.parse(Buffer.from(bytes).toString("utf8"));
 if(!object(body)||!Array.isArray(body.keys)||body.keys.length!==1)throw Error("Qualification unavailable");
 const k=body.keys[0];
 if(!object(k)||!isKid(k.kid)||k.kty!=="EC"||k.crv!=="P-256"||k.alg!=="ES256"||!coordinate(k.x)||!coordinate(k.y)||"d" in k||(k.use!==undefined&&k.use!=="sig")||(k.key_ops!==undefined&&(!Array.isArray(k.key_ops)||k.key_ops.length!==1||k.key_ops[0]!=="verify")))throw Error("Qualification unavailable");
 return response;
}
