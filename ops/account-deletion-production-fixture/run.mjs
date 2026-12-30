// One production synthetic scope only. No source of real-user deletion authority here.
// Protected environment approval + exact DB permit + genuine AAL2 intake are required.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const uuid4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ref="ucbdceaieyenljcwlhnj", policy="hoopcheck-deletion-v1-owner-approved";
const env=process.env;
function need(ok){if(!ok)throw Error("Exact production fixture held");}
function permit(){
 need(env.GITHUB_REPOSITORY==="jacoriejay-afk/Hoopcheck" && env.GITHUB_REF==="refs/heads/main"
  && env.GITHUB_REF_PROTECTED==="true" && env.GITHUB_EVENT_NAME==="workflow_dispatch"
  && env.GITHUB_RUN_ATTEMPT==="1" && env.GITHUB_ACTOR==="jacoriejay-afk"
  && env.GITHUB_TRIGGERING_ACTOR==="jacoriejay-afk" && env.RUNNER_ENVIRONMENT==="github-hosted"
  && env.HC_ORDINARY_PRODUCTION_RUN_ENABLED!=="true");
 const raw=env.HC_D5_PRODUCTION_FIXTURE_RUN_PERMIT??"";
 let p;try{p=JSON.parse(raw)}catch{throw Error("Exact production fixture held")}
 const keys=["run_id","sha","fixture_id","owner_id","request_id","expires_utc","quota_checked_utc"];
 need(p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===keys.length
  && keys.every(k=>Object.hasOwn(p,k)&&typeof p[k]==="string")&&JSON.stringify(p)===raw);
 need(/^[1-9][0-9]{5,}$/.test(p.run_id)&&p.run_id===env.GITHUB_RUN_ID
  && /^[a-f0-9]{40}$/.test(p.sha)&&p.sha===env.GITHUB_SHA
  && uuid4.test(p.fixture_id)&&uuid.test(p.owner_id)&&uuid.test(p.request_id));
 need(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.expires_utc)
  && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.quota_checked_utc));
 const now=Date.now(), end=Date.parse(p.expires_utc), quota=Date.parse(p.quota_checked_utc);
 need(end>now&&end-now<=900000&&quota<=now&&now-quota<=1800000);
 return Object.freeze(p);
}
async function run(p){
 need(env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF===ref && env.NEXT_PUBLIC_SUPABASE_URL==="https://"+ref+".supabase.co"
  && env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION===policy
  && ["ACCOUNT_DELETION_WORKER_ENABLED","ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED","ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED","ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED","ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED","HOOPCHECK_D5_SIGNED_DELIVERY_WORKER_ENABLED"].every(k=>env[k]==="true")
  && ["ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED","ACCOUNT_DELETION_APPLE_REMOTE_ENABLED","ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED","HOOPREELS_PROVIDER_CLEANUP_ENABLED","HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED"].every(k=>env[k]==="false"));
 const service=env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY??"";
 let claims;try{const pieces=service.split(".");need(pieces.length===3&&pieces.every(v=>/^[A-Za-z0-9_-]+$/.test(v)));claims=JSON.parse(Buffer.from(pieces[1],"base64url").toString("utf8"))}catch{throw Error("Exact production fixture held")}
 need(claims?.role==="service_role"&&claims?.ref===ref&&claims?.iss==="supabase");
 const encryption=env.ACCOUNT_DELETION_COMPLETION_ENCRYPTION_KEY??"",b=Buffer.from(encryption,"base64");
 need(b.length===32&&b.toString("base64")===encryption&&Boolean(env.ACCOUNT_DELETION_COMPLETION_API_KEY));
 const recipient="delivered+"+p.fixture_id+"@resend.dev";
 const {createProductionDeletionTick}=await import("../../lib/server/account-deletion-production-adapter.ts");
 const {productionDeletionScope:scope}=await import("../../lib/server/account-deletion-production-scope.ts");
 const exact=l=>need(Date.now()<Date.parse(p.expires_utc)&&l?.requestId===p.request_id&&l?.ownerId===p.owner_id&&l?.policyVersion===policy);
 const wrap=fn=>async(l,...args)=>{exact(l);return fn(l,...args)};
 let attempted=false;
 const scoped={...scope,
  approveScope:wrap(scope.approveScope),freezeAllWrites:wrap(scope.freezeAllWrites),preserveBilling:wrap(scope.preserveBilling),
  removeProviderMedia:wrap(scope.removeProviderMedia),removeRemainingRows:wrap(scope.removeRemainingRows),verifyFullErasure:wrap(scope.verifyFullErasure),
  guards:{...scope.guards,assertLease:wrap(scope.guards.assertLease),assertFrozen:wrap(scope.guards.assertFrozen),assertReadyForAuthDeletion:wrap(scope.guards.assertReadyForAuthDeletion)},
  readUser:async id=>{need(id===p.owner_id);const user=await scope.readUser(id);need(user.id===id&&user.email===recipient&&Boolean(user.email_confirmed_at));return user;},
  reelCleanupProvider:{remove:async()=>{throw Error("Unexpected provider media: fixture held")}},
  // No third-party request except this one real Resend simulated address.
  // The existing signed delivery intent prohibits repeated POSTs across runs.
  completionFetcher:async(url,init)=>{
   need(!attempted&&Date.now()<Date.parse(p.expires_utc)&&url==="https://api.resend.com/emails"
    && init?.method==="POST"&&init.redirect==="error"&&typeof init.body==="string");
   const h=new Headers(init.headers), body=JSON.parse(init.body);
   need(h.get("Idempotency-Key")==="deletion-complete/"+p.request_id
    &&body.from==="privacy@hoopcheck.online"&&Array.isArray(body.to)&&body.to.length===1&&body.to[0]===recipient
    &&body.subject==="An update on your HoopCheck account deletion"&&Array.isArray(body.tags)&&body.tags.length===1
    &&body.tags[0]?.name==="hoopcheck_deletion_delivery"&&uuid.test(body.tags[0]?.value??""));
   attempted=true;return fetch(url,init);
  }
 };
 const tick=createProductionDeletionTick(scoped);
 const result=await tick(AbortSignal.timeout(300000));
 need(result&&["disabled","idle","completed","retry","busy","aborted","error","limit"].includes(result.status)
  &&Number.isSafeInteger(result.completed)&&result.completed>=0&&result.completed<=1);
 console.log("Scoped production fixture: "+result.status);
 if(result.completed!==1)process.exitCode=1;
}
try{
 const args=process.argv.slice(2);need(args.length===1&&["preflight","run"].includes(args[0]));
 const p=permit();
 if(args[0]==="preflight")console.log("Exact protected production fixture preflight passed.");
 else await run(p);
}catch{console.error("Production fixture held; no retry authorized by this run.");process.exitCode=1;}
