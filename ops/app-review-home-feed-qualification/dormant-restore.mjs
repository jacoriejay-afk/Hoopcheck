// SOURCE REVIEW ONLY. The owner's authorized restoration is one dormant
// synthetic cohort, NOT an empty registry. No CLI or connection discovery.
// The protected operator must provide a pinned Test postgres.js connection
// and independently reviewed, transaction-bound durable permit ledger.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const PROJECT='oibsppyngtbfaitlxlvl';
const SQL_BLOB='7759e322cd5664921f5023abc9e3af6aa402cba7';
const CLUSTER='7720368535670470033';
const HOOK_MD5='8da58c8031c69fbb733eb2d804921bb0';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const SHA256=/^[a-f0-9]{64}$/;
const check=v=>{if(!v)throw Error('Dormant App Review restoration held');};
const sha=s=>createHash('sha256').update(s).digest('hex');
const hook=readFileSync(new URL('./original-hook.sql',import.meta.url),'utf8');
check(createHash('md5').update(hook).digest('hex')===HOOK_MD5);
const roles=['hoopcheck_app_review_home_reader'];
const relations=['feed_posts','feed_post_archives','follow_relationships'];
const selects={
 feed_posts:['id','author_id','body','status','created_at','expires_at','shared_post_id','post_kind','image_url','image_urls','video_url','poll_options','post_location','location_country','topic_tag','club_id','womens_club_id','league_id','womens_league_id','team_tag_id','game_day_team','game_day_opponent','game_day_score_for','game_day_score_against','community_pinned_at','community_visible'],
 feed_post_archives:['user_id','post_id'],
 follow_relationships:['follower_id','target_type','target_id']
};
const funcs=['public.app_review_home_text_feed_read()','hoopcheck_app_review_private.home_text_scope()','hoopcheck_app_review_private.home_text_paid()','public.app_review_directory_read(boolean)','hoopcheck_security.require_mfa_and_deletion_access()'];
const reg=['settings','subjects','enrollments','resources','sessions','lease_keys','apple_operations'];
const q=async(tx,sql,args=[])=>tx.unsafe(sql,args);
const one=async(tx,sql,args=[])=>{const rows=await q(tx,sql,args);check(rows.length===1);return rows[0];};

async function pinTest(tx){
 await q(tx,"SET LOCAL lock_timeout='2s'");
 await q(tx,"SET LOCAL statement_timeout='30s'");
 const r=await one(tx,"SELECT current_user='postgres' AND current_database()='postgres' AND (SELECT system_identifier::text FROM pg_control_system())=$1 AND pg_has_role(current_user,'hoopcheck_app_review_broker','SET') AS ok",[CLUSTER]);
 check(r.ok===true);
}

// Read catalog only, never raw rows, tokens or key bytes. Store both digests
// inside the same protected ledger transaction as the exact install.
// A postimage mismatch always holds before any DROP/REVOKE.
export async function readHomeFeedCatalog(tx){
 const r=await one(tx,`
 SELECT jsonb_build_object(
  'tables',(SELECT jsonb_agg(jsonb_build_object('name',c.relname,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'acl',c.relacl::text,'cols',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),'policies',(SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid)) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])),
  'functions',(SELECT jsonb_agg(jsonb_build_array(f.name,pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),p.proacl::text,p.prosecdef,p.proconfig) ORDER BY f.name) FROM unnest($2::text[]) f(name) LEFT JOIN pg_proc p ON p.oid=to_regprocedure(f.name)),
  'schemas',(SELECT jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),nspacl::text) ORDER BY nspname) FROM pg_namespace WHERE nspname IN ('public','hoopcheck_app_review_private')),
  'reader',(SELECT jsonb_agg(jsonb_build_array(rolname,rolcanlogin,rolinherit,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolconfig) ORDER BY rolname) FROM pg_roles WHERE rolname=ANY($3::text[])),
  'memberships',(SELECT jsonb_agg(jsonb_build_array(m.roleid::regrole::text,m.member::regrole::text,m.grantor::regrole::text,m.admin_option,m.inherit_option,m.set_option) ORDER BY m.roleid,m.member,m.grantor) FROM pg_auth_members m WHERE m.roleid IN (SELECT oid FROM pg_roles WHERE rolname=ANY($3::text[])) OR m.member IN (SELECT oid FROM pg_roles WHERE rolname=ANY($3::text[])))
 )::text AS ordinary,
 jsonb_build_object(
  'tables',(SELECT jsonb_agg(jsonb_build_object('name',c.relname,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'acl',c.relacl::text,'cols',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),'constraints',(SELECT jsonb_agg(jsonb_build_array(x.conname,x.convalidated,pg_get_constraintdef(x.oid)) ORDER BY x.conname) FROM pg_constraint x WHERE x.conrelid=c.oid),'triggers',(SELECT jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_app_review_private' AND c.relname=ANY($4::text[])),
  'terminal',md5(pg_get_functiondef(to_regprocedure('hoopcheck_app_review_private.registry_terminal()'))),
  'key_terminal',md5(pg_get_functiondef(to_regprocedure('hoopcheck_app_review_private.lease_key_terminal()')))
 )::text AS registry,
 md5(pg_get_functiondef(to_regprocedure('hoopcheck_security.require_mfa_and_deletion_access()'))) AS hook,
 to_regprocedure('public.app_review_home_text_feed_read()') IS NOT NULL AS home_rpc,
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_home_reader') AS home_role
 `,[relations,funcs,roles,reg]);
 return Object.freeze({ordinarySha256:sha(r.ordinary),registrySha256:sha(r.registry),hookMd5:r.hook,homeRpc:r.home_rpc,homeRole:r.home_role});
}

function lockedRecord(record,identity){
 check(record?.oneUseBurned===true&&record.restorationMode==='dormant_exact_cohort');
 for(const key of ['project','sqlBlob','permit','expiresAt','run','revision','environmentId','manifestSha256'])check(record[key]===identity[key]);
 check(identity.project===PROJECT&&identity.sqlBlob===SQL_BLOB&&identity.environmentId==='32702899597'&&UUID.test(identity.permit));
 check(SHA256.test(record.ordinaryBeforeSha256)&&SHA256.test(record.registryBeforeSha256)&&SHA256.test(record.restorationSha256));
 check(record.restorationReviewed===true&&record.ownerApprovedDormant===true&&['reserved','armed','darkened','restored'].includes(record.stage));
 if(record.stage!=='reserved'&&record.restoredKind!=='no_arm'){
  check(SHA256.test(record.ordinaryArmedSha256)&&SHA256.test(record.registryArmedSha256));
  const m=record.manifest;
  check(m&&sha(JSON.stringify(Object.fromEntries(Object.entries(m).sort(([a],[b])=>a.localeCompare(b)))))===identity.manifestSha256&&[m.owner,m.peer,m.club,m.review,m.post,record.reviewerSession].every(v=>UUID.test(v))&&m.observer===m.peer&&new Set([m.owner,m.peer,m.club,m.review,m.post]).size===5&&/^[A-Za-z0-9_-]{16,128}$/.test(record.generation));
 }
 return record;
}
async function lockRegistry(tx){
 await q(tx,'SET LOCAL ROLE hoopcheck_app_review_broker');
 await q(tx,'LOCK TABLE '+reg.map(n=>'hoopcheck_app_review_private.'+n).join(',')+' IN SHARE ROW EXCLUSIVE MODE NOWAIT');
}
async function exactRegistry(tx,r,{empty=false,dark=false}={}){
 await lockRegistry(tx);
 try {
  if(empty){
   const a=await one(tx,`SELECT (SELECT count(*) FROM hoopcheck_app_review_private.settings)=1 AND EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled) AND
   ${reg.filter(n=>n!=='settings').map(n=>'NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.'+n+')').join(' AND ')} AS ok`);
   check(a.ok===true); return;
  }
  const m=r.manifest;
  const a=await one(tx,`
   WITH expected(kind,resource_id,resource_owner) AS (VALUES
    ('own-profile',$1::uuid,$1::uuid),('own-membership',$1::uuid,$1::uuid),
    ('demo-peer',$2::uuid,$2::uuid),('demo-club',$3::uuid,$1::uuid),
    ('demo-review',$4::uuid,$2::uuid),('demo-feed-post',$5::uuid,$2::uuid))
   SELECT (SELECT count(*) FROM hoopcheck_app_review_private.settings)=1
     AND EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND (NOT $8::boolean OR NOT enabled))
     AND (SELECT count(*) FROM hoopcheck_app_review_private.subjects)=1
     AND EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects WHERE owner_id=$1 AND retired_at IS NULL)
     AND (SELECT count(*) FROM hoopcheck_app_review_private.enrollments)=1
     AND EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments WHERE owner_id=$1 AND generation=$6 AND revoked_at IS NULL)
     AND (SELECT count(*) FROM hoopcheck_app_review_private.lease_keys)=1
     AND EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys WHERE owner_id=$1 AND generation=$6 AND revoked_at IS NULL)
     AND (SELECT count(*) FROM hoopcheck_app_review_private.resources)=6
     AND (SELECT count(*) FROM hoopcheck_app_review_private.resources r JOIN expected e USING(kind,resource_id,resource_owner) WHERE r.owner_id=$1 AND r.generation=$6 AND r.revoked_at IS NULL)=6
     AND NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions WHERE owner_id<>$1 OR generation<>$6 OR session_id<>$7 OR ($8::boolean AND revoked_at IS NULL))
     AND NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations) AS ok
   `,[m.owner,m.peer,m.club,m.review,m.post,r.generation,r.reviewerSession,dark]);
  check(a.ok===true);
 }finally{await q(tx,'RESET ROLE');}
}
async function darken(tx,r){
 // The exact armed permit owns the singleton switch: its preimage was
 // dark and empty. Disable it and revoke only its reviewer lease FIRST,
 // even if unexpected cohort/catalog drift will prevent DDL restoration.
 // No Auth sign-out, other lease mutation, history deletion or trigger change.
 await q(tx,'SET LOCAL ROLE hoopcheck_app_review_broker');
 try{
  await q(tx,'LOCK TABLE hoopcheck_app_review_private.settings,hoopcheck_app_review_private.sessions IN SHARE ROW EXCLUSIVE MODE NOWAIT');
  const before=await one(tx,'SELECT (SELECT count(*) FROM hoopcheck_app_review_private.settings)=1 AND EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton) AS ok');
  check(before.ok===true);
  await q(tx,'UPDATE hoopcheck_app_review_private.settings SET enabled=false WHERE singleton AND enabled');
  await q(tx,'UPDATE hoopcheck_app_review_private.sessions SET revoked_at=clock_timestamp() WHERE owner_id=$1 AND generation=$2 AND session_id=$3 AND revoked_at IS NULL',[r.manifest.owner,r.generation,r.reviewerSession]);
  const after=await one(tx,'SELECT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled) AND NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions WHERE owner_id=$1 AND generation=$2 AND session_id=$3 AND revoked_at IS NULL) AS ok',[r.manifest.owner,r.generation,r.reviewerSession]);
  check(after.ok===true);
 }finally{await q(tx,'RESET ROLE');}
 // Full exactRegistry verification intentionally occurs in stage two,
 // AFTER darkening commits; unexpected rows must never undo darkness.
}
function baselineOk(s,r,{dormant=false}={}){
 return s.ordinarySha256===r.ordinaryBeforeSha256&&s.registrySha256===(dormant?r.registryArmedSha256:r.registryBeforeSha256)&&s.hookMd5===HOOK_MD5&&!s.homeRpc&&!s.homeRole;
}
function restoredReceipt(identity,r){return Object.freeze({...identity,state:'restored',durablePermitSealed:true,allTemporaryPermissionsRemoved:true,reviewerAccessDisabled:true,terminalHistoryPreserved:true,otherAccountsUnchanged:true,restorationSha256:r.restorationSha256});}

// All DDL statements are fixed, not caller-provided. A strict postimage
// digest and exact cohort gate are mandatory before this is called.
async function removeScope(tx){
 await q(tx,'LOCK TABLE public.feed_posts,public.feed_post_archives,public.follow_relationships IN SHARE ROW EXCLUSIVE MODE NOWAIT');
 await q(tx,hook);
 for(const table of relations){
  await q(tx,'DROP POLICY app_review_home_exact_permit ON public.'+table);
  await q(tx,'DROP POLICY app_review_home_exact_limit ON public.'+table);
  await q(tx,'REVOKE SELECT ('+selects[table].join(',')+') ON public.'+table+' FROM hoopcheck_app_review_home_reader');
 }
 await q(tx,'SET LOCAL ROLE hoopcheck_app_review_home_reader');
 await q(tx,'DROP FUNCTION public.app_review_home_text_feed_read()');
 await q(tx,'RESET ROLE');
 await q(tx,'DROP FUNCTION hoopcheck_app_review_private.home_text_paid()');
 await q(tx,'SET LOCAL ROLE hoopcheck_app_review_directory_reader');
 await q(tx,'REVOKE EXECUTE ON FUNCTION public.app_review_directory_read(boolean) FROM hoopcheck_app_review_home_reader');
 await q(tx,'RESET ROLE');
 await q(tx,'SET LOCAL ROLE hoopcheck_app_review_broker');
 await q(tx,'DROP FUNCTION hoopcheck_app_review_private.home_text_scope()');
 await q(tx,'RESET ROLE');
 await q(tx,'REVOKE USAGE ON SCHEMA public,hoopcheck_app_review_private FROM hoopcheck_app_review_home_reader');
 await q(tx,'REVOKE hoopcheck_app_review_home_reader FROM postgres');
 await q(tx,'DROP ROLE hoopcheck_app_review_home_reader');
}

export function createDormantRestoration({db,ledger}){
 check(typeof db?.begin==='function'&&typeof ledger?.lockExact==='function'&&typeof ledger?.markDark==='function'&&typeof ledger?.sealRestored==='function');
 return Object.freeze({
  async restoreOrReconcile(identity,{restorationSha256}){
   // Stage one: after an ambiguous reserve, inspect exact durable state. If
   // arm never committed, prove empty preimage and seal without registry writes.
   // If arm committed, close access first, irrespective of qualification result.
   const first=await db.begin(async tx=>{
    await pinTest(tx); const r=lockedRecord(await ledger.lockExact(tx,identity),identity);
    check(r.restorationSha256===restorationSha256);
    if(r.stage==='restored'){
     const dormant=r.restoredKind==='dormant';check(dormant||r.restoredKind==='no_arm');
     await exactRegistry(tx,r,{empty:!dormant,dark:true});check(baselineOk(await readHomeFeedCatalog(tx),r,{dormant}));return restoredReceipt(identity,r);
    }
    if(r.stage==='reserved'){
     await exactRegistry(tx,r,{empty:true});check(baselineOk(await readHomeFeedCatalog(tx),r));
     check(await ledger.sealRestored(tx,identity,'no_arm')===true);return restoredReceipt(identity,r);
    }
    await darken(tx,r);
    if(r.stage==='armed')check(await ledger.markDark(tx,identity)===true);
    return null;
   });
   if(first)return first;
   // Stage two: exact removal of only #1992 role, ACLs, policies/functions
   // and hook change. The approved additional registry constraint and all
   // terminal reviewer records remain dormant for eventual App Review.
   return db.begin(async tx=>{
    await pinTest(tx);const r=lockedRecord(await ledger.lockExact(tx,identity),identity);
    check(r.stage==='darkened'&&r.restorationSha256===restorationSha256);
    await exactRegistry(tx,r,{dark:true});
    await q(tx,'LOCK TABLE public.feed_posts,public.feed_post_archives,public.follow_relationships IN SHARE ROW EXCLUSIVE MODE NOWAIT');
    const before=await readHomeFeedCatalog(tx);
    check(before.ordinarySha256===r.ordinaryArmedSha256&&before.registrySha256===r.registryArmedSha256&&before.homeRpc&&before.homeRole);
    await removeScope(tx);
    check(baselineOk(await readHomeFeedCatalog(tx),r,{dormant:true}));
    await exactRegistry(tx,r,{dark:true});
    check(await ledger.sealRestored(tx,identity,'dormant')===true);
    return restoredReceipt(identity,r);
   });
  },
  async inspectRestoration(identity,{restorationSha256}){
   return db.begin(async tx=>{
    await pinTest(tx);const r=lockedRecord(await ledger.lockExact(tx,identity),identity);
    check(r.stage==='restored'&&r.restorationSha256===restorationSha256);
    const dormant=r.restoredKind==='dormant';check(dormant||r.restoredKind==='no_arm');
    await exactRegistry(tx,r,{empty:!dormant,dark:true});
    check(baselineOk(await readHomeFeedCatalog(tx),r,{dormant}));
    const active=await one(tx,`SELECT count(*)::int AS n FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND backend_type='client backend' AND state IN ('active','idle in transaction','idle in transaction (aborted)') AND xact_start IS NOT NULL`);
    check(active.n===0);
    return Object.freeze({...identity,state:'restored',catalogVerified:true,noActiveReviewLeases:true,noActiveWriter:true,terminalHistoryPreserved:true,restorationSha256});
   });
  }
 });
}
