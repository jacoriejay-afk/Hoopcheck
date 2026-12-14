import "server-only";
import {appleRequest} from "../apple/service";
import {createPlayProductionRuntime,createPlayProductionHandler} from "./production-runtime";
import {createPlayProductionSessionAuthorizer,createPlayProductionConflictGuard} from "./production-session";
import {createPlayProductionCatalogAdapter} from "./production-catalog";
import {createPlayProductionAdapters} from "./production-db";
import {createPlayProductionVerificationClient,validPlayProduction} from "./production-verification";
import {createPlayTokenVault} from "./token-vault";
import {createPlayApprovedRegionResolver} from "./production-region";
/** ER-2 production registration boundary, mirroring registerIsolatedPlayRuntime
 * (shared-registration.ts). Fail-closed at every layer:
 *  - HOOPCHECK_PLAY_PRODUCTION_RUNTIME_ENABLED must be exactly "true";
 *  - validPlayProduction(env) must hold (production verification gates);
 *  - the production verification client and token vault are constructed
 *    from env credentials only — absent/malformed credentials throw and
 *    the route answers 503, never a sandbox or in-memory fallback;
 *  - the claim/intent/fulfillment RPCs are additionally gated server-side
 *    by play_billing_config (migrations 20261210150000 + 20261211120000,
 *    disabled by default).
 * approvedRegion is the H1 policy resolver (owner decision adopted
 * 2026-12-11): region of record from the user's most recent
 * server-verified purchase first, the BillingClient storefront hint for
 * quoting only as fallback, null (empty catalog, intent issuance held)
 * when neither resolves. Profile country is never trusted directly. An
 * explicit options.approvedRegion still overrides for tests. */
export function registerPlayProductionRuntime(options?:{approvedRegion?:(s:{owner:string;sessionId:string;role:string},hint?:{storefrontCountry?:unknown})=>Promise<string|null>}){
 const env=process.env;
 const enabled=()=>env.HOOPCHECK_PLAY_PRODUCTION_RUNTIME_ENABLED==="true"&&validPlayProduction(env);
 const build=()=>{
  const provider=createPlayProductionVerificationClient(env);
  const enc=env.HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY,idx=env.HOOPCHECK_PLAY_TOKEN_INDEX_KEY;
  if(!enc||!/^[a-f0-9]{64}$/i.test(enc)||!idx||!/^[a-f0-9]{64}$/i.test(idx))throw Error("Google Play production verification is unavailable.");
  const vault=createPlayTokenVault(enc,idx);
  return {provider,vault};
 };
 return {
  enabled,
  POST:async(request:Request):Promise<Response>=>{
   if(!enabled())return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});
   try{
    const {provider,vault}=build();
    let dbClient:Awaited<ReturnType<typeof appleRequest>>["db"]|null=null;
    const db=()=>{if(!dbClient)throw Error("Play production database unavailable");return dbClient;};
    // The service-role client comes from the same verified request path as
    // every other membership route; authorize re-runs it per action.
    const authorize=createPlayProductionSessionAuthorizer(enabled,async(req)=>{const r=await appleRequest(req);dbClient=r.db;return r;},env);
    const adapters=createPlayProductionAdapters({rpc:(n:string,a:Record<string,unknown>)=>db().rpc(n,a),from:(t:string)=>db().from(t)} as unknown as Parameters<typeof createPlayProductionAdapters>[0],enabled);
    const runtime=createPlayProductionRuntime({
     enabled,authorize,provider,vault,now:Date.now,
     db:adapters,
     catalog:createPlayProductionCatalogAdapter({enabled,provider,approvedRegion:options?.approvedRegion??createPlayApprovedRegionResolver({regionOfRecord:(owner:string)=>adapters.regionOfRecord(owner)}),canStartPlayBilling:async(s)=>{
      const req=request;const guard=createPlayProductionConflictGuard(enabled,async(r)=>{const r2=await appleRequest(r);dbClient=r2.db;return r2;},env);return guard(req,s);
     }}),
    });
    return createPlayProductionHandler(runtime)(request);
   }catch{return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});}
  },
 };
}

const registration=registerPlayProductionRuntime();
export const playProductionRuntimeEnabled=registration.enabled;
export const POST=registration.POST;
