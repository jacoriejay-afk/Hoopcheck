// SOURCE REVIEW ONLY: canonical #1992 signed Home/Feed qualification orchestration.
// No hosted entry point. The protected, separately reviewed database adapter and
// one-use owner-approved permit are required. This module cannot arm Test by itself.
import { createHash } from 'node:crypto';

const PROJECT = 'oibsppyngtbfaitlxlvl';
const ORIGIN = 'https://' + PROJECT + '.supabase.co';
const REPO = 'jacoriejay-afk/Hoopcheck';
const REPO_ID = '1398296057';
const OWNER = '336123767';
const ENVIRONMENT_ID = '32702899597';
const SQL_BLOB = '7759e322cd5664921f5023abc9e3af6aa402cba7';
const SHA = /^[a-f0-9]{40}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const POSITIVE = '/rest/v1/rpc/app_review_home_text_feed_read';
const RAW = '/rest/v1/feed_posts';
const check = (v) => { if (!v) throw Error('App Review qualification held'); };
const hash = s => createHash('sha256').update(s).digest('hex');
const keys = (v, list) => check(v && Object.keys(v).sort().join(',') === list.slice().sort().join(','));
function jwt(token) {
  check(typeof token === 'string' && token.length < 16384 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token));
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}
function actorClaims(actor, now) {
  keys(actor, ['owner', 'session', 'accessToken']);
  const c = jwt(actor.accessToken);
  check(UUID.test(actor.owner) && UUID.test(actor.session) && c.sub === actor.owner &&
    c.session_id === actor.session && c.iss === ORIGIN + '/auth/v1' &&
    c.aud === 'authenticated' && c.role === 'authenticated' && c.is_anonymous === false &&
    ['aal1','aal2'].includes(c.aal) && !Object.hasOwn(c,'client_id') &&
    Number.isSafeInteger(c.exp) && c.exp * 1000 > now());
  return c;
}
export function admitHomeFeedReview({env, permit, expiresAt, manifest, anonKey, now = Date.now}) {
  check(env?.GITHUB_REPOSITORY === REPO && env.GITHUB_REPOSITORY_ID === REPO_ID &&
    env.GITHUB_ACTOR_ID === OWNER && env.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
    env.GITHUB_REF === 'refs/heads/main' && env.GITHUB_RUN_ATTEMPT === '1' &&
    env.HC_APP_REVIEW_PROJECT_REF === PROJECT && env.HC_APP_REVIEW_QUALIFICATION_ENABLED === 'true' &&
    env.HC_APP_REVIEW_ENVIRONMENT === 'hoopcheck-app-review-isolated' &&
    env.HC_APP_REVIEW_ENVIRONMENT_ID === ENVIRONMENT_ID &&
    SHA.test(env.GITHUB_SHA ?? '') && /^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID ?? '') &&
    !env.HC_APP_REVIEW_PRODUCTION_FALLBACK);
  check(UUID.test(permit) && typeof expiresAt === 'string' && new Date(expiresAt).toISOString() === expiresAt &&
    Date.parse(expiresAt) > now() && Date.parse(expiresAt) - now() <= 5 * 60000);
  keys(manifest, ['owner','observer','peer','club','review','post','postBodySha256','provenanceSha256','restorationSha256']);
  const ids = [manifest.owner,manifest.peer,manifest.club,manifest.review,manifest.post];
  // The already-approved synthetic peer doubles as the signed negative caller.
  // Do not require or create a third Test account.
  check(manifest.observer===manifest.peer && ids.every(id => UUID.test(id)) && new Set(ids).size === ids.length &&
    [manifest.postBodySha256,manifest.provenanceSha256,manifest.restorationSha256].every(x=>SHA256.test(x)));
  const p = jwt(anonKey);
  check(p.role === 'anon' && p.ref === PROJECT);
  // The owner-reviewed permit must bind this exact manifest digest, not an
  // arbitrary list of resource IDs supplied by an operator at execution time.
  const manifestSha256 = hash(JSON.stringify(Object.fromEntries(Object.entries(manifest).sort(([a],[b])=>a.localeCompare(b)))));
  return Object.freeze({project:PROJECT,sqlBlob:SQL_BLOB,permit,expiresAt,run:env.GITHUB_RUN_ID,
    revision:env.GITHUB_SHA,environmentId:env.HC_APP_REVIEW_ENVIRONMENT_ID,manifestSha256});
}
const status = state => Object.freeze({state});
function echo(r,i,state) {
  return r?.state===state && ['project','sqlBlob','permit','expiresAt','run','revision','environmentId','manifestSha256'].every(k=>r[k]===i[k]);
}
async function boundedJson(res) {
  const reader=res.body?.getReader(); check(reader);
  let size=0; const chunks=[];
  try { for (;;) { const {done,value}=await reader.read(); if(done)break; size+=value.length; check(size<=32768);chunks.push(Buffer.from(value)); } }
  finally { await reader.cancel().catch(()=>{}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function runHomeFeedReviewQualification({env,permit,expiresAt,manifest,anonKey,actors,adapter,fetchImpl,now=Date.now}) {
  let identity;
  try {
    identity=admitHomeFeedReview({env,permit,expiresAt,manifest,anonKey,now});
    keys(actors,['reviewer','observer']);
    const reviewer=actorClaims(actors.reviewer,now),observer=actorClaims(actors.observer,now);
    check(reviewer.sub===manifest.owner && observer.sub===manifest.observer && reviewer.session_id!==observer.session_id);
    check(typeof fetchImpl==='function');
    for(const name of ['preflight','reserve','arm','restoreOrReconcile','inspectRestoration'])check(typeof adapter?.[name]==='function');
  } catch {return status('held_admission');}
  const request=async(actor,path,method,expectDenied=false) => {
    check(Date.parse(identity.expiresAt)>now());
    if(actor) actorClaims(actor,now);
    const u=new URL(path,ORIGIN);
    check(u.origin===ORIGIN && !u.username && !u.password && !u.hash &&
      ((u.pathname==='/auth/v1/user'&&method==='GET'&&!u.search&&actor) ||
       (u.pathname===POSITIVE&&method==='POST'&&!u.search) ||
       (u.pathname===RAW&&method==='GET'&&actor===actors.reviewer&&u.searchParams.get('select')==='id'&&u.searchParams.get('id')==='eq.'+manifest.post&&Array.from(u.searchParams).length===2)));
    const res=await fetchImpl(u,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
      headers:{apikey:anonKey,Authorization:'Bearer '+(actor?.accessToken??anonKey),'Accept-Profile':'public',
        ...(method==='POST'?{'Content-Type':'application/json','Content-Profile':'public'}:{})},...(method==='POST'?{body:'{}'}:{})});
    check(!res.redirected&&(!res.url||new URL(res.url).origin===ORIGIN));
    const data=await boundedJson(res);
    if(expectDenied){check([401,403].includes(res.status)&&data?.code==='42501');return null;}
    check(res.status===200); return data;
  };
  let attempted=false,passed=false,phase='preflight',scopeSha256=null;
  try {
    // Before write authority is reserved: independently verify the current
    // protected environment/reviewer approval, Test cluster, owner provenance,
    // exact live Auth/session/MFA/nonstaff checks, matching genuine Sandbox Apple
    // membership and the complete restoration plan. No new purchase/fixture.
    const pre=await adapter.preflight(identity,{manifest,reviewerSession:actors.reviewer.session,observerSession:actors.observer.session});
    check(echo(pre,identity,'preflight')&&pre.ownerReviewVerified===true&&pre.exclusiveWriterWindow===true&&
      pre.registryDarkAndEmpty===true&&pre.exactCatalogVerified===true&&pre.syntheticProvenanceVerified===true&&
      pre.ownerHasVerifiedSandboxMembership===true&&pre.reviewerLiveNonStaffMfa===true&&pre.observerLiveNonStaffMfa===true&&
      pre.restorePlanSha256===manifest.restorationSha256&&pre.restorationIndependentlyReviewed===true);
    for(const actor of [actors.reviewer,actors.observer]){const a=await request(actor,'/auth/v1/user','GET');check(a.id===actor.owner&&a.role==='authenticated'&&a.is_anonymous===false&&a.email_confirmed_at);}
    phase='reserve'; attempted=true;
    const reserved=await adapter.reserve(identity,{manifest});
    check(echo(reserved,identity,'reserved')&&reserved.oneUseBurned===true&&reserved.durableRecovery===true);
    phase='arm';
    const armed=await adapter.arm(identity,{manifest,reviewerSession:actors.reviewer.session,observerSession:actors.observer.session});
    check(echo(armed,identity,'armed')&&SHA256.test(armed.scopeSha256)&&armed.exactReviewedSql===true&&
      armed.exactSignedLeaseBound===true&&armed.onlyApprovedResources===true&&armed.expiryFenceVerified===true&&
      armed.restorePlanSha256===manifest.restorationSha256);
    scopeSha256=armed.scopeSha256;
    phase='signed_reads';
    const result=await request(actors.reviewer,POSITIVE,'POST');
    keys(result,['club','post']);
    check(result.club?.id===manifest.club && result.post?.id===manifest.post &&
      result.post.author_id===manifest.peer && typeof result.post.body==='string' &&
      hash(result.post.body)===manifest.postBodySha256);
    await request(actors.observer,POSITIVE,'POST',true);
    await request(null,POSITIVE,'POST',true);
    await request(actors.reviewer,RAW+'?'+new URLSearchParams({select:'id',id:'eq.'+manifest.post}),'GET',true);
    phase='recheck';
    const a=await request(actors.reviewer,'/auth/v1/user','GET');
    check(a.id===manifest.owner&&a.role==='authenticated'&&a.is_anonymous===false&&a.email_confirmed_at);
    passed=true;
  } catch {
    // Neither an ambiguous reserve nor a failed postimage may be retried.
    // The exact durable ledger must reconcile whether a mutation occurred.
  } finally {
    if(attempted) {
      try {
        const restored=await adapter.restoreOrReconcile(identity,{phase,scopeSha256,expectedProof:passed,restorationSha256:manifest.restorationSha256});
        check(echo(restored,identity,'restored')&&restored.durablePermitSealed===true&&restored.allTemporaryPermissionsRemoved===true&&
          restored.reviewerAccessDisabled===true&&restored.terminalHistoryPreserved===true&&restored.otherAccountsUnchanged===true&&
          restored.restorationSha256===manifest.restorationSha256);
        const verify=await adapter.inspectRestoration(identity,{restorationSha256:manifest.restorationSha256});
        check(echo(verify,identity,'restored')&&verify.catalogVerified===true&&verify.noActiveReviewLeases===true&&
          verify.noActiveWriter===true&&verify.terminalHistoryPreserved===true&&verify.restorationSha256===manifest.restorationSha256);
      } catch {return status('held_recovery_required');}
    }
  }
  return status(passed?'signed_home_feed_pass_restored':'held_no_qualification');
}
