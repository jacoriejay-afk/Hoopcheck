-- REVIEW-ONLY, ROLLBACK-ONLY candidate. No public RPC, no worker/service-role
-- grant, no actual attestation, no activation, no live install authorized.
-- One exclusive Reel profile only. Other org writers must be held/drained.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='20s';
CREATE SCHEMA hoopcheck_mux_free_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_mux_free_private FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_mux_free_private.table_digest(p_oid oid) RETURNS text
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT md5(jsonb_build_object('owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'acl',c.relacl::text,
 'columns',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'notnull',a.attnotnull,'acl',a.attacl::text) ORDER BY a.attnum),'[]') FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',con.conname,'def',pg_get_constraintdef(con.oid)) ORDER BY con.conname),'[]') FROM pg_constraint con WHERE con.conrelid=c.oid))::text)
 FROM pg_catalog.pg_class c WHERE c.oid=p_oid
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.catalog_ok() RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT
 (SELECT count(*) FROM (VALUES
  ('current_source(uuid)','b7d1307e8aab0c954ada4c8d340ec554','a8724a992614856c28ad093f58833373',false,'s','{postgres=X/postgres}'),
  ('source(uuid,uuid)','c665a1019ea208eea52ea632936a16a0','786ec34a26758eb0247313a54092360d',false,'s','{postgres=X/postgres}'),
  ('worker(text,uuid,uuid,text,text,text,text)','9b797445d6f9ff9562fe2971b9f3f496','58d4955807210c0ef20d634861e6c230',true,'v','{postgres=X/postgres,service_role=X/postgres}')
 ) v(sig,body,def,definer,vol,acl)
 JOIN pg_catalog.pg_proc p ON p.oid=to_regprocedure('hoopcheck_reel_submission_private.'||v.sig)
 WHERE md5(p.prosrc)=v.body AND md5(pg_get_functiondef(p.oid))=v.def AND pg_get_userbyid(p.proowner)='postgres'
 AND p.prosecdef=v.definer AND p.provolatile::text=v.vol AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text=v.acl)=3
 AND
 (SELECT count(*) FROM (VALUES
 ('approved_sources','69b35de2532fc682360e2651768ba154'),('config','2a34c13f9536ee2eb5bd74a9164cc39b'),
 ('owner_pilot_intake','6536aa15d02fe738607283901ab97eaf'),('requests','b32d367694bf68b1abc9f3ba91de2b88'),
 ('work','9cc09572859d86e969d8b5372ed1bcf1'),('creator_intake','e050dcf504736f7ca1cba674d0299963')
 ) v(rel,digest)
 JOIN pg_catalog.pg_class c ON c.oid=to_regclass('hoopcheck_reel_submission_private.'||v.rel)
 WHERE hoopcheck_mux_free_private.table_digest(c.oid)=v.digest
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_policy p WHERE p.polrelid=c.oid))=6
$f$;

CREATE TABLE hoopcheck_mux_free_private.plan (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 organization_id text NOT NULL DEFAULT '02ggfl' CHECK(organization_id='02ggfl'),
 environment_id text NOT NULL DEFAULT '82rt25' CHECK(environment_id='82rt25'),
 project_ref text NOT NULL DEFAULT 'ucbdceaieyenljcwlhnj' CHECK(project_ref='ucbdceaieyenljcwlhnj'),
 generation uuid, environment_name text, permissions jsonb, source_revision text,
 evidence_sha256 text, writer_fence_sha256 text, provider_contract_sha256 text,
 protected_workflow_ref text, protected_environment_id bigint, protected_host_reviewed boolean NOT NULL DEFAULT false,
 retention_reviewed boolean NOT NULL DEFAULT false, publication_current boolean NOT NULL DEFAULT false,
 plan_kind text, payment_present boolean, provider_caps_verified boolean, complete_org_inventory boolean,
 writers_exclusive_drained boolean, directives_drained boolean,
 observed_ms bigint, expires_ms bigint, cycle_start_ms bigint, cycle_end_ms bigint,
 provider_assets integer, provider_robots_units integer, provider_delivery_minutes integer
);
INSERT INTO hoopcheck_mux_free_private.plan DEFAULT VALUES;
CREATE TABLE hoopcheck_mux_free_private.approval (
 authorization_id uuid PRIMARY KEY,reservation_id uuid NOT NULL,
 generation uuid NOT NULL,mode text NOT NULL CHECK(mode IN('upload','moderation')),
 post_id uuid NOT NULL,owner_id uuid NOT NULL,source_id uuid NOT NULL,source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),
 revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),
 run_id text NOT NULL UNIQUE CHECK(run_id ~ '^[1-9][0-9]{0,19}$'),run_attempt int NOT NULL CHECK(run_attempt=1),
 actor_id bigint NOT NULL CHECK(actor_id=336123767),reviewer_id bigint NOT NULL CHECK(reviewer_id=336123767),
 repository_id bigint NOT NULL CHECK(repository_id=1398296057),
 environment_id bigint NOT NULL CHECK(environment_id>0),workflow_ref text NOT NULL,
 approval_sha256 text NOT NULL CHECK(approval_sha256 ~ '^[a-f0-9]{64}$'),
 protected_review_sha256 text NOT NULL CHECK(protected_review_sha256 ~ '^[a-f0-9]{64}$'),
 plan_evidence_sha256 text NOT NULL CHECK(plan_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 plan_writer_fence_sha256 text NOT NULL CHECK(plan_writer_fence_sha256 ~ '^[a-f0-9]{64}$'),
 plan_provider_contract_sha256 text NOT NULL CHECK(plan_provider_contract_sha256 ~ '^[a-f0-9]{64}$'),
 plan_observed_ms bigint NOT NULL,plan_cycle_start_ms bigint NOT NULL,
 prior_authorization_id uuid,prior_retirement_sha256 text,
 nonce_sha256 text NOT NULL CHECK(nonce_sha256 ~ '^[a-f0-9]{64}$'),
 not_before_ms bigint NOT NULL,expires_ms bigint NOT NULL CHECK(expires_ms>not_before_ms AND expires_ms-not_before_ms<=300000),
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN('prepared','active','revoked','retired')),invocation_id uuid UNIQUE,
 retired_ms bigint,retirement_sha256 text CHECK(retirement_sha256 ~ '^[a-f0-9]{64}$'),
 expected_phase text,expected_fence uuid,expected_upload_id text,expected_asset_id text,expected_playback_id text,expected_job_id text,
 CHECK((mode='upload' AND prior_authorization_id IS NULL AND prior_retirement_sha256 IS NULL AND expected_phase IS NULL AND expected_fence IS NULL AND expected_upload_id IS NULL AND expected_asset_id IS NULL AND expected_playback_id IS NULL AND expected_job_id IS NULL)
 OR (mode='moderation' AND prior_authorization_id IS NOT NULL AND prior_retirement_sha256 IS NOT NULL AND prior_retirement_sha256 ~ '^[a-f0-9]{64}$' AND expected_phase IS NOT NULL AND expected_phase IN('transferring','transferred','asset_confirmed','job_acknowledged') AND expected_fence IS NOT NULL AND expected_upload_id IS NOT NULL)),
 CHECK(state<>'active' OR invocation_id IS NOT NULL),
 CHECK((state='retired' AND retired_ms IS NOT NULL AND retirement_sha256 IS NOT NULL) OR (state<>'retired' AND retired_ms IS NULL AND retirement_sha256 IS NULL))
);
-- No FK to a member/post: cleanup evidence must not silently cascade.
-- D5/V9 erasure/retention must reconcile these operational identifiers
-- before any live activation; no new retention disposition is granted here.
CREATE TABLE hoopcheck_mux_free_private.reservation (
 reservation_id uuid PRIMARY KEY,post_id uuid NOT NULL UNIQUE,owner_id uuid NOT NULL,source_id uuid NOT NULL,
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),
 original_generation uuid NOT NULL,original_cycle_start_ms bigint NOT NULL,
 authorization_id uuid NOT NULL UNIQUE,invocation_id uuid NOT NULL UNIQUE,app_fence uuid UNIQUE,
 phase text NOT NULL DEFAULT 'reserved' CHECK(phase IN('reserved','bound','creating','issued','transferring','transferred','asset_confirmed','moderating','job_acknowledged','no_effect_released')),
 slot_held boolean NOT NULL DEFAULT true,robots_units_held int NOT NULL DEFAULT 1300 CHECK(robots_units_held IN(0,1300)),
 upload_id text UNIQUE CHECK(upload_id ~ '^[A-Za-z0-9_-]{8,120}$'),asset_id text UNIQUE CHECK(asset_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 playback_id text UNIQUE CHECK(playback_id ~ '^[A-Za-z0-9_-]{8,120}$'),job_id text UNIQUE CHECK(job_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 CHECK((phase='no_effect_released' AND NOT slot_held AND robots_units_held=0) OR (phase<>'no_effect_released' AND slot_held AND robots_units_held=1300)),
 CHECK((phase IN('reserved','no_effect_released'))=(app_fence IS NULL)),
 CHECK((phase IN('reserved','bound','creating','no_effect_released'))=(upload_id IS NULL)),
 CHECK((phase IN('reserved','bound','creating','issued','transferring','transferred','no_effect_released') AND asset_id IS NULL AND playback_id IS NULL)
 OR (phase IN('asset_confirmed','moderating','job_acknowledged') AND asset_id IS NOT NULL AND playback_id IS NOT NULL)),
 CHECK((phase='job_acknowledged')=(job_id IS NOT NULL))
);
-- Exact provider evidence receipts retained as accounting-only private data.
-- A digest is not proof authenticity; future trusted host must verify genuine
-- provider response and same-credential identity before supplying one.
CREATE TABLE hoopcheck_mux_free_private.event (
 reservation_id uuid NOT NULL REFERENCES hoopcheck_mux_free_private.reservation,
 event_kind text NOT NULL,authorization_id uuid NOT NULL,invocation_id uuid NOT NULL,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(reservation_id,event_kind),UNIQUE(reservation_id,evidence_sha256)
);
ALTER TABLE hoopcheck_mux_free_private.plan ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_mux_free_private.plan FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_mux_free_private.approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_mux_free_private.approval FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_mux_free_private.reservation ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_mux_free_private.reservation FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_mux_free_private.event ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_mux_free_private.event FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_mux_free_private FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_mux_free_private.now_ms() RETURNS bigint LANGUAGE sql VOLATILE SET search_path='' AS $f$
 SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.plan_ready(p hoopcheck_mux_free_private.plan)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE t bigint:=hoopcheck_mux_free_private.now_ms();
BEGIN
 RETURN coalesce(p.enabled AND p.generation IS NOT NULL AND p.plan_kind='free' AND p.payment_present IS FALSE
 AND p.complete_org_inventory IS TRUE AND p.writers_exclusive_drained IS TRUE AND p.directives_drained IS TRUE AND p.provider_caps_verified IS TRUE
 AND p.protected_host_reviewed AND p.retention_reviewed AND p.publication_current
 AND p.environment_name IS NOT NULL AND length(p.environment_name) BETWEEN 1 AND 159 AND p.environment_name<>'HoopCheck Test'
 AND p.environment_name=btrim(p.environment_name) AND jsonb_typeof(p.permissions)='array' AND jsonb_array_length(p.permissions) BETWEEN 4 AND 16
 AND p.permissions ?& ARRAY['video:read','video:write','robots:read','robots:write']
 AND (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(p.permissions) x)=jsonb_array_length(p.permissions)
 AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(p.permissions) x WHERE x !~ '^[a-z]+:(read|write)$')
 AND p.source_revision ~ '^[a-f0-9]{40}$' AND p.evidence_sha256 ~ '^[a-f0-9]{64}$' AND p.writer_fence_sha256 ~ '^[a-f0-9]{64}$' AND p.provider_contract_sha256 ~ '^[a-f0-9]{64}$'
 AND p.protected_workflow_ref ~ '^jacoriejay-afk/Hoopcheck/[.]github/workflows/[A-Za-z0-9_.-]+[.]yml@refs/heads/main$' AND p.protected_environment_id>0
 AND p.cycle_start_ms<=p.observed_ms AND p.observed_ms<=t AND p.expires_ms>t AND p.expires_ms-p.observed_ms BETWEEN 1 AND 300000 AND p.expires_ms<=p.cycle_end_ms
 AND p.provider_assets BETWEEN 0 AND 10 AND p.provider_robots_units BETWEEN 0 AND 100000 AND p.provider_delivery_minutes BETWEEN 0 AND 99999
 AND hoopcheck_mux_free_private.catalog_ok(),false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.pin(a hoopcheck_mux_free_private.approval) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT jsonb_build_object('reservation_id',a.reservation_id,'authorization_id',a.authorization_id,'run_id',a.run_id,'revision',a.revision,
 'post_id',a.post_id,'owner_id',a.owner_id,'source_id',a.source_id,'source_sha256',a.source_sha256,'mode',a.mode)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.proof_pin(a hoopcheck_mux_free_private.approval,p_invocation uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoopcheck_mux_free_private.pin(a)||jsonb_build_object('invocation_id',p_invocation,'actor_id',a.actor_id,'reviewer_id',a.reviewer_id,
 'repository_id',a.repository_id,'environment_id',a.environment_id,'workflow_ref',a.workflow_ref,'run_attempt',a.run_attempt,'protected_review_sha256',a.protected_review_sha256)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.nonce_digest(a hoopcheck_mux_free_private.approval,p_nonce text) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT encode(sha256(convert_to(jsonb_build_array('hoopcheck/mux-free-approval/v1',a.authorization_id,a.reservation_id,a.generation,a.run_id,a.run_attempt,a.revision,
 a.actor_id,a.reviewer_id,a.repository_id,a.environment_id,a.workflow_ref,a.protected_review_sha256,a.approval_sha256,
 a.plan_evidence_sha256,a.plan_writer_fence_sha256,a.plan_provider_contract_sha256,a.plan_observed_ms,a.plan_cycle_start_ms,a.prior_authorization_id,a.prior_retirement_sha256,a.post_id,a.owner_id,a.source_id,a.source_sha256,a.mode,
 a.not_before_ms,a.expires_ms,a.expected_phase,a.expected_fence,a.expected_upload_id,a.expected_asset_id,a.expected_playback_id,a.expected_job_id,p_nonce)::text,'UTF8')),'hex')
$f$;
-- Exact reviewed scope and non-replayable holder. A raw opaque nonce is
-- supplied only by the future trusted owner/OIDC backend, never worker or
-- user; the owner stores only the domain-separated digest in approval.
CREATE FUNCTION hoopcheck_mux_free_private.auth_scope(p_ctx jsonb,p_nonce text,p_require_active boolean,p_terminal boolean DEFAULT false)
RETURNS hoopcheck_mux_free_private.approval LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE a hoopcheck_mux_free_private.approval; inv uuid;
BEGIN
 IF current_user<>'postgres' OR p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{43}$'
 OR jsonb_typeof(p_ctx) IS DISTINCT FROM 'object' OR coalesce(p_ctx->>'authorization_id','') !~ '^[a-f0-9-]{36}$' OR coalesce(p_ctx->>'invocation_id','') !~ '^[a-f0-9-]{36}$' THEN RETURN NULL;END IF;
 inv:=(p_ctx->>'invocation_id')::uuid;
 SELECT * INTO a FROM hoopcheck_mux_free_private.approval WHERE authorization_id=(p_ctx->>'authorization_id')::uuid FOR UPDATE;
 IF NOT FOUND OR p_ctx IS DISTINCT FROM hoopcheck_mux_free_private.proof_pin(a,inv)
 OR a.nonce_sha256 IS DISTINCT FROM hoopcheck_mux_free_private.nonce_digest(a,p_nonce)
 OR (p_terminal AND (a.state NOT IN('active','revoked','retired') OR a.invocation_id IS DISTINCT FROM inv))
 OR (NOT p_terminal AND p_require_active AND (a.state<>'active' OR a.invocation_id IS DISTINCT FROM inv))
 OR (NOT p_terminal AND NOT p_require_active AND NOT(a.state='prepared' OR (a.state='active' AND a.invocation_id=inv)))
 THEN RETURN NULL;END IF;
 RETURN a;
EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.approval_ready(a hoopcheck_mux_free_private.approval,p hoopcheck_mux_free_private.plan)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path='' AS $f$
 SELECT coalesce(a.authorization_id IS NOT NULL AND hoopcheck_mux_free_private.plan_ready(p) AND a.generation=p.generation AND a.revision=p.source_revision
 AND a.workflow_ref=p.protected_workflow_ref AND a.environment_id=p.protected_environment_id
 AND (a.plan_evidence_sha256,a.plan_writer_fence_sha256,a.plan_provider_contract_sha256,a.plan_observed_ms,a.plan_cycle_start_ms)
 IS NOT DISTINCT FROM (p.evidence_sha256,p.writer_fence_sha256,p.provider_contract_sha256,p.observed_ms,p.cycle_start_ms)
 AND a.not_before_ms>=p.observed_ms AND a.expires_ms<=p.expires_ms
 AND a.not_before_ms<=hoopcheck_mux_free_private.now_ms() AND a.expires_ms>hoopcheck_mux_free_private.now_ms(),false)
$f$;
-- Same owner advisory lock as existing app worker/consent, non-waiting to
-- avoid lock-order cycles; all caller functions first lock org singleton.
-- No lock remains across provider calls. Actual D5/withdrawal writer-drain
-- integration still required: this source is not a provider erasure proof.
CREATE FUNCTION hoopcheck_mux_free_private.app_ok(a hoopcheck_mux_free_private.approval,r hoopcheck_mux_free_private.reservation,p_stage text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE cfg hoopcheck_reel_submission_private.config; req hoopcheck_reel_submission_private.requests; w hoopcheck_reel_submission_private.work; app_exists boolean;
BEGIN
 IF a.authorization_id IS NULL OR NOT hoopcheck_mux_free_private.catalog_ok()
 OR NOT pg_try_advisory_xact_lock(pg_catalog.hashtextextended(a.owner_id::text,17001)) THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE NOWAIT;
 IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_enabled OR NOT cfg.review_enabled OR NOT cfg.publication_enabled OR NOT cfg.auto_publish_enabled
 OR cfg.lifetime_budget NOT BETWEEN 1 AND 10 OR cfg.lifetime_used>cfg.lifetime_budget THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake i WHERE i.singleton AND i.enabled AND i.owner_id=a.owner_id AND i.accepted_count BETWEEN 1 AND 10 AND NOT i.direct_draft_enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.creator_intake i WHERE i.singleton AND NOT i.enabled)
 THEN RETURN false;END IF;
 SELECT * INTO req FROM hoopcheck_reel_submission_private.requests WHERE post_id=a.post_id;
 IF NOT FOUND OR (req.owner_id,req.source_id) IS DISTINCT FROM (a.owner_id,a.source_id)
 OR req.state<>'pending_review' OR req.consent_version<>'reel-processing-v1' OR req.source_version IS NULL OR NOT hoopcheck_reel_submission_private.current_source(a.post_id)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources s WHERE s.post_id=a.post_id AND s.approved_sha256=a.source_sha256 AND s.machine_rights_verified)
 THEN RETURN false;END IF;
 SELECT * INTO w FROM hoopcheck_reel_submission_private.work WHERE post_id=a.post_id FOR UPDATE NOWAIT;
 app_exists:=FOUND;
 IF p_stage='preclaim' THEN RETURN NOT app_exists AND cfg.lifetime_used<cfg.lifetime_budget;END IF;
 IF r.reservation_id IS NULL THEN RETURN false;END IF;
 IF p_stage='scope' AND r.phase='reserved' AND NOT app_exists THEN RETURN cfg.lifetime_used<cfg.lifetime_budget;END IF;
 IF NOT app_exists OR w.owner_id IS DISTINCT FROM a.owner_id OR w.approved_sha256 IS DISTINCT FROM a.source_sha256 THEN RETURN false;END IF;
 IF r.app_fence IS NULL THEN RETURN r.phase='reserved' AND w.state='claimed' AND w.upload_id IS NULL AND w.asset_id IS NULL AND w.playback_id IS NULL AND w.moderation_id IS NULL AND p_stage IN('scope','bind');END IF;
 IF w.fence IS DISTINCT FROM r.app_fence THEN RETURN false;END IF;
 IF p_stage='create_upload' THEN RETURN r.phase='bound' AND w.state='creating' AND w.upload_id IS NULL AND w.asset_id IS NULL AND w.moderation_id IS NULL;
 ELSIF p_stage='transfer_upload' THEN RETURN r.phase='issued' AND w.state='transferring' AND w.upload_id=r.upload_id AND w.asset_id IS NULL AND w.moderation_id IS NULL;
 ELSIF p_stage='create_moderation' THEN RETURN r.phase='asset_confirmed' AND w.state='moderation_creating' AND w.upload_id=r.upload_id AND w.asset_id=r.asset_id AND w.playback_id=r.playback_id AND w.moderation_id IS NULL;
 ELSIF p_stage='scope' THEN
  RETURN coalesce((w.upload_id IS NULL OR w.upload_id=r.upload_id) AND (w.asset_id IS NULL OR w.asset_id=r.asset_id)
   AND (w.playback_id IS NULL OR w.playback_id=r.playback_id) AND (w.moderation_id IS NULL OR w.moderation_id=r.job_id)
   AND CASE r.phase
    WHEN 'bound' THEN w.state IN('claimed','creating')
    WHEN 'creating' THEN w.state='creating'
    WHEN 'issued' THEN w.state IN('creating','issued','transferring')
    WHEN 'transferring' THEN w.state='transferring' AND w.upload_id=r.upload_id
    WHEN 'transferred' THEN w.state IN('transferring','transferred') AND w.upload_id=r.upload_id
    WHEN 'asset_confirmed' THEN w.state IN('transferring','transferred','moderation_creating') AND w.upload_id=r.upload_id
    WHEN 'moderating' THEN w.state='moderation_creating' AND w.upload_id=r.upload_id AND w.asset_id=r.asset_id AND w.playback_id=r.playback_id
    WHEN 'job_acknowledged' THEN w.state IN('moderation_creating','moderation_submitted','human_review','flagged') AND w.upload_id=r.upload_id AND w.asset_id=r.asset_id AND w.playback_id=r.playback_id
    ELSE false END,false);
 END IF;
 RETURN false;
EXCEPTION WHEN lock_not_available THEN RETURN false;
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.row_json(a hoopcheck_mux_free_private.approval,r hoopcheck_mux_free_private.reservation) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoopcheck_mux_free_private.pin(a)||jsonb_build_object('invocation_id',a.invocation_id,'generation',a.generation,'fence',r.app_fence,'phase',r.phase,
 'upload_id',r.upload_id,'asset_id',r.asset_id,'playback_id',r.playback_id,'job_id',r.job_id,'slot_held',r.slot_held,'robots_units_held',r.robots_units_held)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.same_reservation(a hoopcheck_mux_free_private.approval,r hoopcheck_mux_free_private.reservation) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce(r.reservation_id=a.reservation_id AND (r.post_id,r.owner_id,r.source_id,r.source_sha256,r.revision)=(a.post_id,a.owner_id,a.source_id,a.source_sha256,a.revision),false)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.same_holder(a hoopcheck_mux_free_private.approval,r hoopcheck_mux_free_private.reservation) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_mux_free_private.same_reservation(a,r) AND r.authorization_id=a.authorization_id AND r.invocation_id=a.invocation_id AND r.slot_held AND r.robots_units_held=1300,false)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.expected_continuation(a hoopcheck_mux_free_private.approval,r hoopcheck_mux_free_private.reservation) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_mux_free_private.same_reservation(a,r) AND r.slot_held AND r.robots_units_held=1300 AND a.prior_authorization_id=r.authorization_id AND
  (a.expected_phase,a.expected_fence,a.expected_upload_id,a.expected_asset_id,a.expected_playback_id,a.expected_job_id) IS NOT DISTINCT FROM
  (r.phase,r.app_fence,r.upload_id,r.asset_id,r.playback_id,r.job_id),false)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.prior_retired(a hoopcheck_mux_free_private.approval,p hoopcheck_mux_free_private.plan,r hoopcheck_mux_free_private.reservation) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_mux_free_private.approval prior WHERE prior.authorization_id=r.authorization_id AND prior.authorization_id=a.prior_authorization_id
 AND prior.state='retired' AND prior.retired_ms IS NOT NULL AND prior.retirement_sha256=a.prior_retirement_sha256
 AND prior.retired_ms<=p.observed_ms AND prior.generation<>a.generation)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.capacity(p hoopcheck_mux_free_private.plan,p_new boolean) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce(p.provider_assets+count(*) FILTER(WHERE slot_held)+(CASE WHEN p_new THEN 1 ELSE 0 END)<=10
 AND p.provider_robots_units+coalesce(sum(robots_units_held),0)+(CASE WHEN p_new THEN 1300 ELSE 0 END)<=100000,false)
 FROM hoopcheck_mux_free_private.reservation
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.read_approval(p_ctx jsonb,p_nonce text) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval; r hoopcheck_mux_free_private.reservation; scope_ok boolean;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,false);
 IF NOT hoopcheck_mux_free_private.approval_ready(a,p) THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_mux_free_private.reservation WHERE reservation_id=a.reservation_id FOR UPDATE;
 IF a.state='prepared' AND a.mode='upload' THEN scope_ok:=r.reservation_id IS NULL AND hoopcheck_mux_free_private.app_ok(a,r,'preclaim');
 ELSIF a.state='prepared' AND a.mode='moderation' THEN scope_ok:=hoopcheck_mux_free_private.expected_continuation(a,r) AND hoopcheck_mux_free_private.prior_retired(a,p,r) AND hoopcheck_mux_free_private.app_ok(a,r,'scope');
 ELSE scope_ok:=hoopcheck_mux_free_private.same_holder(a,r) AND hoopcheck_mux_free_private.app_ok(a,r,'scope');END IF;
 IF NOT coalesce(scope_ok,false) THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('pin',hoopcheck_mux_free_private.pin(a),'organization_id',p.organization_id,'environment_id',p.environment_id,'environment_name',p.environment_name,
 'permissions',p.permissions,'project_ref',p.project_ref,'generation',p.generation,'evidence_sha256',p.evidence_sha256,'approval_sha256',a.approval_sha256,'writer_fence_sha256',p.writer_fence_sha256,
 'observed_ms',p.observed_ms,'expires_ms',a.expires_ms,'cycle_start_ms',p.cycle_start_ms,'cycle_end_ms',p.cycle_end_ms,'provider_assets',p.provider_assets,'provider_robots_units',p.provider_robots_units,
 'provider_delivery_minutes',p.provider_delivery_minutes,'plan','free','payment_present',false,'provider_caps_verified',true,'complete_org_inventory',true,'writers_exclusive_drained',true,'directives_drained',true,
 'owner_reviewed',true,'app_source_current',true,'privacy_current',true,'auto_publish',true,'publication_current',true);
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.open_authorization(p_ctx jsonb,p_nonce text) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval; r hoopcheck_mux_free_private.reservation; inv uuid;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,false);
 IF NOT hoopcheck_mux_free_private.approval_ready(a,p) OR a.state<>'prepared' OR a.invocation_id IS NOT NULL THEN RETURN NULL;END IF;
 inv:=(p_ctx->>'invocation_id')::uuid;
 SELECT * INTO r FROM hoopcheck_mux_free_private.reservation WHERE reservation_id=a.reservation_id FOR UPDATE;
 IF a.mode='upload' THEN
  IF r.reservation_id IS NOT NULL OR EXISTS(SELECT FROM hoopcheck_mux_free_private.reservation WHERE slot_held OR robots_units_held>0 OR post_id=a.post_id)
  OR NOT hoopcheck_mux_free_private.capacity(p,true) OR NOT hoopcheck_mux_free_private.app_ok(a,r,'preclaim') THEN RETURN NULL;END IF;
  INSERT INTO hoopcheck_mux_free_private.reservation(reservation_id,post_id,owner_id,source_id,source_sha256,revision,original_generation,original_cycle_start_ms,authorization_id,invocation_id)
  VALUES(a.reservation_id,a.post_id,a.owner_id,a.source_id,a.source_sha256,a.revision,a.generation,p.cycle_start_ms,a.authorization_id,inv) RETURNING * INTO r;
 ELSE
  IF NOT hoopcheck_mux_free_private.expected_continuation(a,r) OR NOT hoopcheck_mux_free_private.prior_retired(a,p,r)
   OR NOT hoopcheck_mux_free_private.app_ok(a,r,'scope') THEN RETURN NULL;END IF;
  UPDATE hoopcheck_mux_free_private.reservation SET authorization_id=a.authorization_id,invocation_id=inv WHERE reservation_id=r.reservation_id RETURNING * INTO r;
 END IF;
 UPDATE hoopcheck_mux_free_private.approval SET state='active',invocation_id=inv WHERE authorization_id=a.authorization_id AND state='prepared' RETURNING * INTO a;
 RETURN hoopcheck_mux_free_private.row_json(a,r);
EXCEPTION WHEN unique_violation OR lock_not_available THEN RETURN NULL;
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.read_reservation(p_ctx jsonb,p_nonce text) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval; r hoopcheck_mux_free_private.reservation;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,true);
 IF a.authorization_id IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_mux_free_private.reservation WHERE reservation_id=a.reservation_id FOR UPDATE;
 IF NOT hoopcheck_mux_free_private.same_holder(a,r) THEN RETURN NULL;END IF;RETURN hoopcheck_mux_free_private.row_json(a,r);
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.bind_claim(p_ctx jsonb,p_nonce text,p_fence uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval; r hoopcheck_mux_free_private.reservation;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,true);
 IF NOT hoopcheck_mux_free_private.approval_ready(a,p) OR a.mode<>'upload' OR p_fence IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_mux_free_private.reservation WHERE reservation_id=a.reservation_id FOR UPDATE;
 IF NOT hoopcheck_mux_free_private.same_holder(a,r) OR r.phase<>'reserved' OR r.app_fence IS NOT NULL OR NOT hoopcheck_mux_free_private.app_ok(a,r,'bind')
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work w WHERE w.post_id=a.post_id AND w.fence=p_fence AND w.owner_id=a.owner_id AND w.approved_sha256=a.source_sha256 AND w.state='claimed')
 THEN RETURN NULL;END IF;
 UPDATE hoopcheck_mux_free_private.reservation SET phase='bound',app_fence=p_fence WHERE reservation_id=r.reservation_id RETURNING * INTO r;
 RETURN hoopcheck_mux_free_private.row_json(a,r);
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.burn(p_ctx jsonb,p_nonce text,p_fence uuid,p_action text,p_identity jsonb,p_identity_sha256 text,p_identity_ms bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval; r hoopcheck_mux_free_private.reservation;t bigint;before_phase text;after_phase text;minimum bigint;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,true);
 IF NOT hoopcheck_mux_free_private.approval_ready(a,p) OR p_fence IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_mux_free_private.reservation WHERE reservation_id=a.reservation_id FOR UPDATE;
 t:=hoopcheck_mux_free_private.now_ms();
 IF NOT hoopcheck_mux_free_private.same_holder(a,r) OR r.app_fence IS DISTINCT FROM p_fence OR NOT hoopcheck_mux_free_private.capacity(p,false)
 OR p_identity_sha256 IS NULL OR p_identity_sha256 !~ '^[a-f0-9]{64}$' OR p_identity_ms IS NULL OR p_identity_ms<p.observed_ms OR p_identity_ms>t OR t-p_identity_ms>30000
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(p_identity))<>6 OR p_identity->>'organization_id' IS DISTINCT FROM p.organization_id OR p_identity->>'organization_name' IS DISTINCT FROM 'HoopCheck'
 OR p_identity->>'environment_id' IS DISTINCT FROM p.environment_id OR p_identity->>'environment_name' IS DISTINCT FROM p.environment_name OR p_identity->>'environment_type' IS DISTINCT FROM 'production'
 OR jsonb_typeof(p_identity->'permissions') IS DISTINCT FROM 'array'
 OR (SELECT coalesce(jsonb_agg(x ORDER BY x),'[]') FROM jsonb_array_elements_text(p_identity->'permissions') x)
 IS DISTINCT FROM (SELECT coalesce(jsonb_agg(x ORDER BY x),'[]') FROM jsonb_array_elements_text(p.permissions) x)
 THEN RETURN NULL;END IF;
 CASE p_action
 WHEN 'create_upload' THEN before_phase='bound';after_phase='creating';minimum=30000;IF a.mode<>'upload' THEN RETURN NULL;END IF;
 WHEN 'transfer_upload' THEN before_phase='issued';after_phase='transferring';minimum=150000;IF a.mode<>'upload' THEN RETURN NULL;END IF;
 WHEN 'create_moderation' THEN before_phase='asset_confirmed';after_phase='moderating';minimum=30000;IF a.mode<>'moderation' THEN RETURN NULL;END IF;
 ELSE RETURN NULL;END CASE;
 IF r.phase<>before_phase OR a.expires_ms-t<=minimum OR NOT hoopcheck_mux_free_private.app_ok(a,r,p_action) THEN RETURN NULL;END IF;
 INSERT INTO hoopcheck_mux_free_private.event(reservation_id,event_kind,authorization_id,invocation_id,evidence_sha256)
 VALUES(r.reservation_id,'burn_'||p_action,a.authorization_id,a.invocation_id,p_identity_sha256);
 UPDATE hoopcheck_mux_free_private.reservation SET phase=after_phase WHERE reservation_id=r.reservation_id RETURNING * INTO r;
 RETURN hoopcheck_mux_free_private.row_json(a,r);
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END
$f$;
-- Internal owner-only receipt recorder. Normal active holder accounting may
-- outlive plan expiry/disablement. A revoked holder cannot use that path.
-- Terminal reconciliation requires exact stored terminal proof and an original
-- matching effect burn; no new effect/read adoption or successor holder write.
-- This is not proof authentication: future trusted host must independently
-- verify same-token provider request/response, event time, identity and drain.
CREATE FUNCTION hoopcheck_mux_free_private.record_receipt(p_ctx jsonb,p_nonce text,p_fence uuid,p_kind text,p_upload text,p_asset text,p_playback text,p_job text,p_receipt_sha256 text,p_terminal_sha256 text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval; r hoopcheck_mux_free_private.reservation; next_phase text;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,true,p_terminal_sha256 IS NOT NULL);
 IF a.authorization_id IS NULL OR p_fence IS NULL OR p_receipt_sha256 IS NULL OR p_receipt_sha256 !~ '^[a-f0-9]{64}$' THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_mux_free_private.reservation WHERE reservation_id=a.reservation_id FOR UPDATE;
 IF NOT hoopcheck_mux_free_private.same_holder(a,r) OR r.app_fence IS DISTINCT FROM p_fence THEN RETURN NULL;END IF;
 IF p_terminal_sha256 IS NOT NULL THEN
  IF a.state<>'retired' OR p_terminal_sha256 IS DISTINCT FROM a.retirement_sha256
   OR p_kind NOT IN('upload_issued','transfer_confirmed','job_acknowledged')
   OR NOT EXISTS(SELECT FROM hoopcheck_mux_free_private.event e WHERE e.reservation_id=r.reservation_id
    AND e.authorization_id=a.authorization_id AND e.invocation_id=a.invocation_id
    AND e.event_kind=CASE p_kind WHEN 'upload_issued' THEN 'burn_create_upload' WHEN 'transfer_confirmed' THEN 'burn_transfer_upload' WHEN 'job_acknowledged' THEN 'burn_create_moderation' END)
  THEN RETURN NULL;END IF;
 END IF;
 IF p_kind='upload_issued' AND a.mode='upload' AND r.phase='creating' AND p_upload ~ '^[A-Za-z0-9_-]{8,120}$' AND p_asset IS NULL AND p_playback IS NULL AND p_job IS NULL THEN
  next_phase='issued';r.upload_id:=p_upload;
 ELSIF p_kind='transfer_confirmed' AND a.mode='upload' AND r.phase='transferring' AND p_upload=r.upload_id AND p_asset IS NULL AND p_playback IS NULL AND p_job IS NULL THEN
  next_phase='transferred';
 ELSIF p_kind IN('asset_confirmed','reconcile_exact_ready_asset') AND a.mode='moderation'
 AND ((p_kind='asset_confirmed' AND r.phase='transferred') OR (p_kind='reconcile_exact_ready_asset' AND r.phase='transferring'))
 AND p_upload=r.upload_id AND p_asset ~ '^[A-Za-z0-9_-]{8,120}$' AND p_playback ~ '^[A-Za-z0-9_-]{8,120}$' AND p_job IS NULL THEN
  next_phase='asset_confirmed';r.asset_id:=p_asset;r.playback_id:=p_playback;
 ELSIF p_kind='job_acknowledged' AND a.mode='moderation' AND r.phase='moderating' AND p_upload=r.upload_id AND p_asset=r.asset_id AND p_playback=r.playback_id AND p_job ~ '^[A-Za-z0-9_-]{8,120}$' THEN
  next_phase='job_acknowledged';r.job_id:=p_job;
 ELSE RETURN NULL;END IF;
 INSERT INTO hoopcheck_mux_free_private.event(reservation_id,event_kind,authorization_id,invocation_id,evidence_sha256)
 VALUES(r.reservation_id,'receipt_'||p_kind,a.authorization_id,a.invocation_id,p_receipt_sha256);
 UPDATE hoopcheck_mux_free_private.reservation SET phase=next_phase,upload_id=r.upload_id,asset_id=r.asset_id,playback_id=r.playback_id,job_id=r.job_id
 WHERE reservation_id=r.reservation_id RETURNING * INTO r;
 RETURN hoopcheck_mux_free_private.row_json(a,r);
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.record(p_ctx jsonb,p_nonce text,p_fence uuid,p_kind text,p_upload text,p_asset text,p_playback text,p_job text,p_receipt_sha256 text)
RETURNS jsonb LANGUAGE sql VOLATILE SET search_path='' AS $f$
 SELECT hoopcheck_mux_free_private.record_receipt(p_ctx,p_nonce,p_fence,p_kind,p_upload,p_asset,p_playback,p_job,p_receipt_sha256,NULL)
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.reconcile_accounting(p_ctx jsonb,p_nonce text,p_fence uuid,p_kind text,p_upload text,p_asset text,p_playback text,p_job text,p_receipt_sha256 text,p_terminal_sha256 text)
RETURNS jsonb LANGUAGE sql VOLATILE SET search_path='' AS $f$
 SELECT CASE WHEN p_terminal_sha256 ~ '^[a-f0-9]{64}$' THEN
  hoopcheck_mux_free_private.record_receipt(p_ctx,p_nonce,p_fence,p_kind,p_upload,p_asset,p_playback,p_job,p_receipt_sha256,p_terminal_sha256)
 ELSE NULL END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.release_no_effect(p_ctx jsonb,p_nonce text,p_reason text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval; r hoopcheck_mux_free_private.reservation;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,true);
 IF a.authorization_id IS NULL OR a.mode<>'upload' OR p_reason IS DISTINCT FROM 'claim_returned_null' OR NOT hoopcheck_mux_free_private.catalog_ok()
 OR NOT pg_try_advisory_xact_lock(pg_catalog.hashtextextended(a.owner_id::text,17001)) THEN RETURN false;END IF;
 SELECT * INTO r FROM hoopcheck_mux_free_private.reservation WHERE reservation_id=a.reservation_id FOR UPDATE;
 IF NOT hoopcheck_mux_free_private.same_holder(a,r) OR r.phase<>'reserved' OR r.app_fence IS NOT NULL
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE post_id=a.post_id)
 OR EXISTS(SELECT FROM hoopcheck_mux_free_private.event WHERE reservation_id=r.reservation_id) THEN RETURN false;END IF;
 UPDATE hoopcheck_mux_free_private.reservation SET phase='no_effect_released',slot_held=false,robots_units_held=0 WHERE reservation_id=r.reservation_id;
 RETURN true;
END
$f$;
CREATE FUNCTION hoopcheck_mux_free_private.retire_authorization(p_ctx jsonb,p_nonce text,p_retirement_sha256 text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hoopcheck_mux_free_private.plan; a hoopcheck_mux_free_private.approval;
BEGIN
 SELECT * INTO p FROM hoopcheck_mux_free_private.plan WHERE singleton FOR UPDATE;
 a:=hoopcheck_mux_free_private.auth_scope(p_ctx,p_nonce,true,true);
 IF a.authorization_id IS NULL OR p_retirement_sha256 IS NULL OR p_retirement_sha256 !~ '^[a-f0-9]{64}$' THEN RETURN false;END IF;
 IF a.state='retired' THEN RETURN a.retirement_sha256 IS NOT DISTINCT FROM p_retirement_sha256;END IF;
 -- Revocation blocks every effect immediately, but cannot prove process drain.
 -- Only future trusted terminal proof may permanently retire an exact holder.
 UPDATE hoopcheck_mux_free_private.approval SET state='retired',retired_ms=hoopcheck_mux_free_private.now_ms(),retirement_sha256=p_retirement_sha256 WHERE authorization_id=a.authorization_id AND state IN('active','revoked') AND invocation_id=a.invocation_id;
 RETURN FOUND;
END
$f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_mux_free_private FROM PUBLIC,anon,authenticated,service_role;
-- Exact production fingerprint gate. Do not weaken it in review source.
DO $guard$ BEGIN IF hoopcheck_mux_free_private.catalog_ok() IS NOT TRUE THEN RAISE EXCEPTION 'Free Reel app catalog drift; hold';END IF;END $guard$;
ROLLBACK;
