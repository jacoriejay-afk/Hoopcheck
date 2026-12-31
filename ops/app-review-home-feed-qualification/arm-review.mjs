// Exact source-only protected setup adapter. No CLI/environment creation,
// account creation, purchases, deployments, or credential lookup.
// Use only with the separately approved ledger, protected workflow and
// owner-approved exact Test DB connection. No default production path.
import {createHash,createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {exactHomeFeedLedger as ledger} from './ledger.mjs';
import {readHomeFeedCatalog,createDormantRestoration} from './dormant-restore.mjs';
import {requireExactApprovedOrigin} from './immutable-origin-pin.mjs';
const PROJECT='oibsppyngtbfaitlxlvl',ORIGIN='https://'+PROJECT+'.supabase.co',ISSUER=ORIGIN+'/auth/v1';
const BLOB='7759e322cd5664921f5023abc9e3af6aa402cba7',CLUSTER='7720368535670470033';
const OWNER='336123767',SHA256=/^[a-f0-9]{64}$/;
const check=v=>{if(!v)throw Error('Protected reviewer setup held');};
const digest=s=>createHash('sha256').update(s).digest('hex');
const source=readFileSync(new URL('../../supabase/candidates/appstore_review_home_text_feed_privacy_overlay_rehearsal_only.sql',import.meta.url),'utf8');
check(createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex')===BLOB);
check((source.match(/^BEGIN;$/gm)||[]).length===1&&(source.match(/^ROLLBACK;$/gm)||[]).length===1&&source.endsWith('ROLLBACK;\n')&&!/^COMMIT;$/m.test(source));
// Omit ONLY the outer BEGIN/ROLLBACK from the exact pinned source inside
// our own transaction. The reviewed catalog and ACL guard bodies are intact.
const body=source.replace(/^BEGIN;$/m,'').slice(0,-'ROLLBACK;\n'.length);
const preimage=body.slice(0,body.indexOf('CREATE TEMP TABLE review_home_preimage'));
check(preimage.includes('END $preimage$;')&&!preimage.includes('CREATE ROLE'));
const q=async(tx,text,args=[])=>tx.unsafe(text,args);
const one=async(tx,text,args=[])=>{const r=await q(tx,text,args);check(r.length===1);return r[0];};
const receipt=(i,state,fields={})=>Object.freeze({...i,state,...fields});
const jwt=t=>JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString('utf8'));
async function pin(tx){
 await q(tx,"SET LOCAL lock_timeout='2s'");await q(tx,"SET LOCAL statement_timeout='35s'");
 check((await one(tx,"SELECT current_user='postgres' AND current_database()='postgres' AND (SELECT system_identifier::text FROM pg_control_system())=$1 AND pg_has_role(current_user,'hoopcheck_app_review_broker','SET') AS ok",[CLUSTER])).ok===true);
}
// Read only the exact approved actor and fixture facts. The independent
// approval packet must pin their provenance hash, not infer from names.
// Do not copy a provider membership or fabricate one for the reviewer.
async function facts(tx,r,actors){
 const m=r.manifest, a=jwt(actors.reviewer.accessToken),b=jwt(actors.observer.accessToken);
 check(a.sub===m.owner&&b.sub===m.peer&&a.session_id===r.reviewerSession&&b.session_id===r.observerSession&&a.iss===ISSUER&&b.iss===ISSUER);
 const x=await one(tx,`
 WITH who(role,owner,session,aal) AS (VALUES ('reviewer',$1::uuid,$6::uuid,$8::text),('peer',$2::uuid,$7::uuid,$9::text)),
 users AS(
 SELECT w.role,w.owner,encode(extensions.digest(convert_to(lower(u.email),'UTF8'),'sha256'),'hex') email_sha,u.created_at
 FROM who w JOIN auth.users u ON u.id=w.owner JOIN auth.sessions s ON s.id=w.session AND s.user_id=u.id
 JOIN public.profiles p ON p.id=u.id
 WHERE u.role='authenticated' AND u.email_confirmed_at IS NOT NULL AND NOT coalesce(u.is_anonymous,true)
 AND NOT coalesce(u.is_super_admin,false) AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
 AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND s.oauth_client_id IS NULL
 AND (NOT EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=u.id AND f.status='verified') OR (w.aal='aal2' AND s.aal::text='aal2'))
 AND NOT EXISTS(SELECT 1 FROM public.admin_roles z WHERE z.user_id=u.id)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=u.id)
 AND p.account_type='player' AND p.is_adult IS TRUE AND p.moderation_status='normal'
 ), club AS(SELECT id,created_at,source,external_id FROM public.teams WHERE id=$3::uuid AND active IS TRUE),
 review AS(SELECT id,author_id,team_id,created_at,status,encode(extensions.digest(convert_to(coalesce(body,''),'UTF8'),'sha256'),'hex') body_sha FROM public.reviews WHERE id=$4::uuid AND author_id=$2::uuid AND team_id=$3::uuid AND status='approved' AND legal_review_required IS FALSE),
 post AS(SELECT id,author_id,created_at,encode(extensions.digest(convert_to(body,'UTF8'),'sha256'),'hex') body_sha FROM public.feed_posts WHERE id=$5::uuid AND author_id=$2::uuid AND status='approved' AND post_kind='discussion' AND expires_at IS NULL AND shared_post_id IS NULL AND length(btrim(body)) BETWEEN 1 AND 2000 AND image_url IS NULL AND image_urls='[]'::jsonb AND video_url IS NULL AND poll_options IS NULL AND post_location IS NULL AND location_country IS NULL AND topic_tag IS NULL AND club_id IS NULL AND womens_club_id IS NULL AND league_id IS NULL AND womens_league_id IS NULL AND team_tag_id IS NULL AND game_day_team IS NULL AND game_day_opponent IS NULL AND game_day_score_for IS NULL AND game_day_score_against IS NULL AND community_pinned_at IS NULL AND NOT community_visible)
 SELECT (SELECT count(*) FROM users)=2 AS actors_ok,
        (SELECT count(*) FROM club)=1 AND (SELECT count(*) FROM review)=1 AND (SELECT count(*) FROM post)=1
        AND EXISTS(SELECT 1 FROM public.follow_relationships WHERE follower_id=$1::uuid AND target_type='team' AND target_id=$3::uuid)
        AND EXISTS(SELECT 1 FROM public.follow_relationships WHERE follower_id=$1::uuid AND target_type='player' AND target_id=$2::uuid)
        AND NOT EXISTS(SELECT 1 FROM public.feed_post_archives WHERE user_id=$1::uuid AND post_id=$5::uuid)
        AND NOT EXISTS(SELECT 1 FROM public.user_blocks WHERE (blocker_id=$1::uuid AND blocked_id=$2::uuid) OR (blocker_id=$2::uuid AND blocked_id=$1::uuid))
        AND private.hoopcheck_follow_owner_is_public($2::uuid) IS TRUE AS resources_ok,
        (SELECT body_sha FROM post) AS body_sha,
        encode(extensions.digest(convert_to(jsonb_build_object('users',(SELECT jsonb_agg(to_jsonb(users) ORDER BY role) FROM users),'club',(SELECT to_jsonb(club) FROM club),'review',(SELECT to_jsonb(review) FROM review),'post',(SELECT to_jsonb(post) FROM post))::text,'UTF8'),'sha256'),'hex') AS provenance_sha,
        EXISTS(SELECT 1 FROM public.apple_billing_config WHERE singleton AND enabled AND environment='Sandbox') AND
        EXISTS(SELECT 1 FROM public.apple_memberships am JOIN public.membership_authorizations a ON a.user_id=am.user_id AND a.provider='apple' AND a.plan=am.plan
         WHERE am.user_id=$1::uuid AND am.environment='Sandbox' AND am.plan IN ('pro','premium') AND am.status IN ('active','trialing') AND am.current_period_end>clock_timestamp() AND am.verified_at>clock_timestamp()-interval '36 hours'
         AND a.status IN ('active','trialing') AND a.current_period_end>clock_timestamp() AND coalesce(a.access_status,'active') IN ('active','trialing','pro','premium')
         AND EXISTS(SELECT 1 FROM hoopcheck_billing.apple_transactions t WHERE t.user_id=am.user_id AND t.environment=am.environment AND t.original_transaction_id=am.original_transaction_id AND t.product_id=am.product_id AND t.revoked_at IS NULL)) AS paid
 `,[m.owner,m.peer,m.club,m.review,m.post,r.reviewerSession,r.observerSession,a.aal,b.aal]);
 // No raw user or payment rows leave the database.
 check(x.actors_ok===true&&x.resources_ok===true&&x.body_sha===m.postBodySha256&&x.provenance_sha===m.provenanceSha256&&x.paid===true);
}
async function emptyRegistry(tx){
 await q(tx,'SET LOCAL ROLE hoopcheck_app_review_broker');
 try{
  await q(tx,'LOCK TABLE hoopcheck_app_review_private.settings,hoopcheck_app_review_private.subjects,hoopcheck_app_review_private.enrollments,hoopcheck_app_review_private.resources,hoopcheck_app_review_private.sessions,hoopcheck_app_review_private.lease_keys,hoopcheck_app_review_private.apple_operations IN SHARE ROW EXCLUSIVE MODE NOWAIT');
  const a=await one(tx,`SELECT (SELECT count(*) FROM hoopcheck_app_review_private.settings)=1 AND EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled) AND ${['subjects','enrollments','resources','sessions','lease_keys','apple_operations'].map(n=>'NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.'+n+')').join(' AND ')} AS ok`);
  check(a.ok===true);
 }finally{await q(tx,'RESET ROLE');}
}
async function drain(tx){
 const a=await one(tx,`SELECT (SELECT count(*) FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND backend_type='client backend' AND state IN ('active','idle in transaction','idle in transaction (aborted)') AND xact_start IS NOT NULL)=0
 AND (SELECT count(*) FROM cron.job WHERE active AND (command~*'(deletion|reel|stor(y|ies)|notification|privacy|qualification)' OR jobname~*'(deletion|reel|stor(y|ies)|notification|privacy|qualification)'))=0
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hc_account_deletion_acceptance_20261221.worker_state WHERE lease_until>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_notification_qualification_private.permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_notification_retry_private.permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_notification_web_compat_private.permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoop_dm_private.isolated_signed_privacy_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoop_dm_private.machine_scans WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit WHERE intake_expires>clock_timestamp() OR prep_expires>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit WHERE intake_expires>clock_timestamp() OR prep_expires>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.apple_step6_preparation_permit WHERE intake_expires>clock_timestamp() OR prep_expires>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.apple_step6_fresh_qualification_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.apple_step6_qualification_permits WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.isolated_exact_completion_grants WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.isolated_exact_step8_grant WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.isolated_exact_step910_grant WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.isolated_residual_profile_grant WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.isolated_restricted_remaining_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.ordinary_test_qualification_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_dm_provider_fixture_private.held_recovery WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_dm_provider_fixture_private.permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.v5_qualification_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_feed_media_cleanup.isolated_fixture_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_feed_media_cleanup.test_cleanup_window_v2 WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_feed_media_cleanup.test_video_window_v3 WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_group_signed_fixture.permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_notification_qualification_private.recovery_approval WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_push_signed_fixture.permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.direct_mux_launch_permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_story_inspection.machine_scans WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_story_inspection.mux_test_permits WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_story_inspection.supplemental_permits WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_story_inspection.transcodes WHERE lease_until>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_v9_provision_private.cleanup_approval WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_v9_provision_private.manual_entitlement_approval WHERE revoke_expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_v9_provision_private.permit WHERE expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_v9_qualification_private.permits WHERE expires_at>clock_timestamp()) AS ok`);
 check(a.ok===true);
}
async function enroll(tx,r,key,originPin){
 const m=r.manifest;requireExactApprovedOrigin(r,originPin);
 const exp=new Date(r.enrollmentExpiresAt).toISOString();
 await q(tx,'SET LOCAL ROLE hoopcheck_app_review_broker');
 try{
  await q(tx,'INSERT INTO hoopcheck_app_review_private.subjects(owner_id) VALUES($1::uuid)',[m.owner]);
  await q(tx,"INSERT INTO hoopcheck_app_review_private.enrollments(owner_id,generation,issuer,created_at,expires_at) VALUES($1::uuid,$2,$3,clock_timestamp(),$4::timestamptz)",[m.owner,r.generation,ISSUER,exp]);
  await q(tx,'INSERT INTO hoopcheck_app_review_private.lease_keys(owner_id,generation,api_origin,signing_key) VALUES($1::uuid,$2,$3,$4::bytea)',[m.owner,r.generation,r.apiOrigin,key]);
  for(const [kind,id,owner] of [['own-profile',m.owner,m.owner],['own-membership',m.owner,m.owner],['demo-club',m.club,m.owner],['demo-peer',m.peer,m.peer],['demo-review',m.review,m.peer],['demo-feed-post',m.post,m.peer]])
    await q(tx,'INSERT INTO hoopcheck_app_review_private.resources(owner_id,generation,kind,resource_id,resource_owner,expires_at) VALUES($1::uuid,$2,$3,$4::uuid,$5::uuid,$6::timestamptz)',[m.owner,r.generation,kind,id,owner,exp]);
  const a=await q(tx,'UPDATE hoopcheck_app_review_private.settings SET enabled=true WHERE singleton AND NOT enabled RETURNING singleton');
  check(a.length===1);
 }finally{await q(tx,'RESET ROLE');}
}
async function lease(i,r,actors,key,anonKey,fetchImpl,originPin){
 requireExactApprovedOrigin(r,originPin);
 const a=jwt(actors.reviewer.accessToken);
 const ms=Math.min(Date.parse(i.expiresAt)-1000,Date.parse(r.enrollmentExpiresAt)-1000,a.exp*1000-1000,Date.now()+240000);
 check(ms>Date.now()+1000&&a.sub===r.manifest.owner&&a.session_id===r.reviewerSession);
 const encoded=Buffer.from(JSON.stringify([1,ISSUER,r.apiOrigin,a.sub,a.session_id,r.generation,ms])).toString('base64url');
 const proof=encoded+'.'+createHmac('sha256',key).update('hoopcheck/apple-review/cohort/v1\0').update(encoded).digest('base64url');
 const u=new URL('/rest/v1/rpc/app_review_bind_session_lease',ORIGIN);
 const res=await fetchImpl(u,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{apikey:anonKey,Authorization:'Bearer '+actors.reviewer.accessToken,'Content-Type':'application/json','Accept-Profile':'public','Content-Profile':'public'},body:JSON.stringify({p_proof:proof})});
 check(res.status===200&&!res.redirected&&res.url===u.href&&(await res.text()).trim()==='true');
}
export function createProtectedReviewAdapter({db,actors,anonKey,fetchImpl,verifyProtectedReview,ownerApprovalSha256,generationKey}){
 check(typeof db?.begin==='function'&&typeof fetchImpl==='function'&&typeof verifyProtectedReview==='function'&&SHA256.test(ownerApprovalSha256)&&typeof generationKey==='string'&&/^[A-Za-z0-9_-]{43}$/.test(generationKey));
 const keyDigest=digest(Buffer.from(generationKey,'base64url'));
 const recovery=createDormantRestoration({db,ledger});
 async function verify(i){
  check(i.project===PROJECT&&i.sqlBlob===BLOB&&Date.parse(i.expiresAt)>Date.now());
  const v=await verifyProtectedReview(i,{qualification:true});
  check(v?.run===i.run&&v.sha===i.revision&&v.environmentId===i.environmentId&&v.actor===OWNER&&v.approved===true&&v.adminBypass===false&&v.originPin);
  return v.originPin;
 }
 async function ready(tx,i,stage,originPin){
  await pin(tx);const r=await ledger.lockExact(tx,i);
  check(r.stage===stage&&r.keyIsolationReviewed===true&&r.generationKeySha256===keyDigest&&r.ownerApprovalSha256===ownerApprovalSha256&&r.reviewerSession===actors.reviewer.session&&r.observerSession===actors.observer.session&&Date.parse(i.expiresAt)>Date.now());
  requireExactApprovedOrigin(r,originPin);
  await drain(tx);await emptyRegistry(tx);await facts(tx,r,actors);
  check(Date.parse(r.enrollmentExpiresAt)>Date.parse(i.expiresAt));
  return r;
 }
 return Object.freeze({
  ...recovery,
  async preflight(i){
   const originPin=await verify(i);
   return db.begin(async tx=>{
    const r=await ready(tx,i,'approved',originPin);
    await q(tx,preimage);
    const s=await readHomeFeedCatalog(tx);check(!s.homeRpc&&!s.homeRole&&s.hookMd5==='8da58c8031c69fbb733eb2d804921bb0');
    return receipt(i,'preflight',{ownerReviewVerified:true,exclusiveWriterWindow:true,registryDarkAndEmpty:true,exactCatalogVerified:true,syntheticProvenanceVerified:true,ownerHasVerifiedSandboxMembership:true,reviewerLiveNonStaffMfa:true,observerLiveNonStaffMfa:true,restorePlanSha256:r.restorationSha256,restorationIndependentlyReviewed:true});
   });
  },
  async reserve(i){
   const originPin=await verify(i);
   return db.begin(async tx=>{
    const r=await ready(tx,i,'approved',originPin);await q(tx,preimage);const baseline=await readHomeFeedCatalog(tx);
    check(await ledger.reserve(tx,i,{ownerApprovalSha256,baseline,reviewerSession:r.reviewerSession,observerSession:r.observerSession})===true);
    return receipt(i,'reserved',{oneUseBurned:true,durableRecovery:true});
   });
  },
  async arm(i){
   const originPin=await verify(i);const key=Buffer.from(generationKey,'base64url');check(key.length===32&&key.toString('base64url')===generationKey);
   try{
    const {r,armed}=await db.begin(async tx=>{
     const r=await ready(tx,i,'reserved',originPin);
     check((await readHomeFeedCatalog(tx)).ordinarySha256===r.ordinaryBeforeSha256);
     // Pinned #1992 DDL and actual exact signed resource fixture. No new
     // auth account, billing row, provider or content creation.
     await q(tx,body);
     await facts(tx,r,actors);
     await enroll(tx,r,key,originPin);
     const armed=await readHomeFeedCatalog(tx);
     check(await ledger.markArmed(tx,i,{armed})===true);
     return {r,armed};
    });
    // The database transaction is committed before actual PostgREST lease
    // binding; on ambiguity runner finally uses the durable armed record.
    // Reread the environment-scoped pin before signing; drift triggers finally restoration.
    const currentPin=await verify(i);
    check(currentPin.deploymentId===originPin.deploymentId&&currentPin.preapprovalSha256===originPin.preapprovalSha256&&currentPin.approvalSha256===originPin.approvalSha256);
    await lease(i,r,actors,key,anonKey,fetchImpl,currentPin);
    return receipt(i,'armed',{scopeSha256:armed.ordinarySha256,exactReviewedSql:true,exactSignedLeaseBound:true,onlyApprovedResources:true,expiryFenceVerified:true,restorePlanSha256:r.restorationSha256});
   }finally{key.fill(0);}
  }
 });
}
