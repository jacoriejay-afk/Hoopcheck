import "server-only";
import {appleRequest} from "../apple/service";
import {validPlayProduction} from "./production-verification";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
/** ER-2 production counterpart of createPlaySessionAuthorizer
 * (session-adapter.ts). Reuses the same verified Auth/MFA/active-session
 * checks as Apple, but the environment gate is the production mirror:
 * validPlayProduction must hold (production verification enabled,
 * HOOPCHECK_PLAY_ENVIRONMENT=production, VERCEL_ENV=production, production
 * Supabase host). A test/sandbox configuration can never authorize a
 * production runtime session, and vice versa. JWT session_id is inspected
 * only AFTER verification of the exact bearer. */
export function createPlayProductionSessionAuthorizer(enabled:()=>boolean,verify:typeof appleRequest=appleRequest,env:Record<string,string|undefined>=process.env){
 return async(request:Request)=>{
  try{
   if(!enabled()||!validPlayProduction(env))return null;
   const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
   if(!token)return null;
   const {scoped,user}=await verify(request);
   const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString());
   if(claims.sub!==user.id||claims.role!=="authenticated"||typeof claims.session_id!=="string"||!uuid.test(claims.session_id))return null;
   const [profile,deletion]=await Promise.all([
    scoped.from("profiles").select("account_type,moderation_status").eq("id",user.id).maybeSingle(),
    scoped.from("account_deletion_requests").select("status").eq("user_id",user.id).in("status",["pending","processing","failed"]).limit(1).maybeSingle()
   ]);
   if(!enabled()||!validPlayProduction(env)||profile.error||deletion.error||deletion.data||typeof profile.data?.account_type!=="string"||["suspended","banned","removed"].includes(profile.data.moderation_status??""))return null;
   return {owner:user.id,sessionId:claims.session_id as string,role:profile.data.account_type as string};
  }catch{return null;}
 };
}

/** Read-only conflict guard for a new production Play billing intent,
 * mirroring createPlayProviderConflictGuard. Never cancels or modifies
 * existing Stripe, Apple or Play subscriptions. Restoration is separate:
 * an already-active Play membership does not block sync/reconciliation,
 * only the start of a new purchase flow (the quote path). */
export function createPlayProductionConflictGuard(enabled:()=>boolean,verify:typeof appleRequest=appleRequest,env:Record<string,string|undefined>=process.env){
 const authorize=createPlayProductionSessionAuthorizer(enabled,verify,env);
 return async(request:Request,session:{owner:string;sessionId:string;role:string})=>{
  try{
   const same=(s:Awaited<ReturnType<typeof authorize>>)=>s?.owner===session.owner&&s.sessionId===session.sessionId&&s.role===session.role;
   if(!same(await authorize(request)))return false;
   const {scoped,db,user}=await verify(request);
   if(user.id!==session.owner)return false;
   const [stripe,apple,play]=await Promise.all([
    scoped.from("subscriptions").select("stripe_subscription_id,status").eq("user_id",user.id).maybeSingle(),
    db.from("apple_memberships").select("status,current_period_end").eq("user_id",user.id).limit(21),
    db.from("play_memberships").select("status,current_period_end").eq("user_id",user.id).limit(21)
   ]);
   if(stripe.error||apple.error||play.error||!Array.isArray(apple.data)||apple.data.length>20||!Array.isArray(play.data)||play.data.length>20)return false;
   if(stripe.data?.stripe_subscription_id&&!["canceled","incomplete_expired"].includes(stripe.data.status??""))return false;
   if(apple.data.some(row=>!["expired","revoked"].includes(row.status??"")))return false;
   if(play.data.some(row=>row.status==="active"&&Date.parse(row.current_period_end)>Date.now()))return false;
   return enabled()&&same(await authorize(request));
  }catch{return false;}
 };
}
