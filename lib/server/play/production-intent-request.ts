import "server-only";
import {playProduct,canPurchasePlayProduct} from "../../billing/play-products";

type Quote={productId:string;basePlanId:string;priceMicros:string;currency:string;region?:string;storefrontCountry?:string};
type Session={owner:string;sessionId:string;role:string};
type Bound=Quote&{owner:string;sessionId:string;accountId:string};
type Intent=Bound&{intentId:string;expiresAt:number};
type Ports={
 enabled():boolean;
 authorize(request:Request):Promise<Session|null>;
 accountId(owner:string):string;
 // Must return independently verified, localized full-price catalog evidence.
 quote(session:Session,quote:Quote):Promise<(Quote&{environment:"production";expiresAt:number})|null>;
 issue(bound:Bound):Promise<{intentId:string;expiresAt:number}|null>;
 consume(intent:Intent):Promise<boolean>;
 now():number;
};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const hex=/^[a-f0-9]{64}$/;
const same=(a:Session,b:Session|null)=>!!b&&a.owner===b.owner&&a.sessionId===b.sessionId&&a.role===b.role;
const equalQuote=(a:Quote,b:Quote)=>a.productId===b.productId&&a.basePlanId===b.basePlanId&&a.priceMicros===b.priceMicros&&a.currency===b.currency;
const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const held=()=>reply(503,{error:"Google Play production purchase intent unavailable."});
const fresh=(expiresAt:number,now:number)=>Number.isSafeInteger(expiresAt)&&Number.isFinite(now)&&expiresAt>now&&expiresAt-now<=60000;
async function body(request:Request):Promise<Record<string,unknown>|null>{
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??"")||Number(request.headers.get("content-length"))>4096||!request.body)return null;
 const reader=request.body.getReader();let size=0;const parts:Uint8Array[]=[];
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return null;}parts.push(value);}
 const parsed:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));
 return parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?parsed as Record<string,unknown>:null;
 }catch{return null;}finally{reader.releaseLock();}
}
/** ER-2 production counterpart of playIntentRequest (intent-request.ts).
 * Identical discipline, production scope: authorize must enforce verified
 * Auth, MFA, freeze and deletion checks; issue/consume must use the durable
 * atomic functions from migration 20261210150000 (play_purchase_intents);
 * no memory fallback. A successful consumption permits only a production
 * launch, never fulfillment. Sandbox evidence is rejected: the quote port
 * must return environment "production" and the launch outcome is
 * "production_launch_authorized". */
export async function playProductionIntentRequest(request:Request,action:"issue"|"consume",ports:Ports):Promise<Response>{
 try{
  if(!ports.enabled())return held();
  if(request.method!=="POST")return reply(405,{error:"Method not allowed."});
  const authorized=await ports.authorize(request);
  if(!authorized||!uuid.test(authorized.owner)||!uuid.test(authorized.sessionId))return reply(401,{error:"Sign in and verify your account."});
  const session={...authorized};
  const input=await body(request);
  // Issue additionally accepts one optional field, storefrontCountry:
  // the H1 fallback hint (BillingClient storefront country, quoting
  // only). It is never trusted as quote data — the bound region comes
  // from the verified catalog row, not from the client.
  const keySet=Object.keys(input??{}).sort().join(",");
  const keys=action==="issue"?(keySet==="basePlanId,currency,priceMicros,productId,storefrontCountry"?"basePlanId,currency,priceMicros,productId,storefrontCountry":"basePlanId,currency,priceMicros,productId"):"basePlanId,currency,expiresAt,intentId,priceMicros,productId";
  if(!input||keySet!==keys||typeof input.priceMicros!=="string"||!/^[1-9][0-9]{0,15}$/.test(input.priceMicros)||typeof input.currency!=="string"||!/^[A-Z]{3}$/.test(input.currency)||(input.storefrontCountry!==undefined&&(typeof input.storefrontCountry!=="string"||!/^[A-Z]{2}$/.test(input.storefrontCountry))))return reply(400,{error:"Invalid purchase intent."});
  const product=playProduct(input.productId,input.basePlanId);
  if(!product||!canPurchasePlayProduct(session.role,product))return reply(403,{error:"Membership option unavailable."});
  const quote:Quote={productId:product.productId,basePlanId:product.basePlanId,priceMicros:input.priceMicros,currency:input.currency,...(typeof input.storefrontCountry==="string"?{storefrontCountry:input.storefrontCountry}:{})};
  const accountId=ports.accountId(session.owner);
  if(!hex.test(accountId))return held();
  const verified=await ports.quote(session,quote);
  if(!verified||verified.environment!=="production"||!equalQuote(quote,verified)||!fresh(verified.expiresAt,ports.now()))return reply(409,{error:"Price changed or unavailable."});
  if(!ports.enabled()||!same(session,await ports.authorize(request))||!ports.enabled()||!fresh(verified.expiresAt,ports.now()))return held();
  // The bound region is the VERIFIED catalog row's region (server-side
  // evidence), never the client's hint: fulfillment will require the
  // purchased token's regionCode to equal it (H1).
  const bound:Bound={...quote,...(typeof verified.region==="string"?{region:verified.region}:{}),owner:session.owner,sessionId:session.sessionId,accountId};
  if(action==="issue"){
   const issued=await ports.issue(bound);
   if(!issued)return reply(429,{error:"Too many production purchase intents."});
   if(!uuid.test(issued.intentId)||!fresh(issued.expiresAt,ports.now())||!ports.enabled()||!same(session,await ports.authorize(request))||!ports.enabled()||!fresh(issued.expiresAt,ports.now())||!fresh(verified.expiresAt,ports.now()))return held();
   const quoteReply:Quote={productId:quote.productId,basePlanId:quote.basePlanId,priceMicros:quote.priceMicros,currency:quote.currency};
   return reply(200,{...quoteReply,owner:session.owner,accountId,intentId:issued.intentId,expiresAt:issued.expiresAt,environment:"production"});
  }
  if(typeof input.intentId!=="string"||!uuid.test(input.intentId)||typeof input.expiresAt!=="number"||!fresh(input.expiresAt,ports.now()))return reply(409,{error:"Purchase intent expired or unavailable."});
  const consumed=await ports.consume({...bound,intentId:input.intentId,expiresAt:input.expiresAt});
  if(!consumed)return reply(409,{error:"Purchase intent expired or unavailable."});
  if(!ports.enabled()||!same(session,await ports.authorize(request))||!ports.enabled()||!fresh(input.expiresAt,ports.now())||!fresh(verified.expiresAt,ports.now()))return held();
  return reply(200,{owner:session.owner,intentId:input.intentId,environment:"production",outcome:"production_launch_authorized",membershipGranted:false});
 }catch{return held();}
}
