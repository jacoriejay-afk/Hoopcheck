-- SOURCE REVIEW ONLY. No installation authorization. Exact Test cluster only,
-- independent protected owner review and guarded persistent install required.
-- One durable permit, no caller grant, no automatic task, no live enrollment.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regnamespace('hoopcheck_app_review_qualification') IS NOT NULL
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_security.require_mfa_and_deletion_access()'))) IS DISTINCT FROM '8da58c8031c69fbb733eb2d804921bb0'
 OR to_regprocedure('public.app_review_home_text_feed_read()') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_home_reader')
 OR NOT pg_has_role(current_user,'hoopcheck_app_review_broker','SET')
 THEN RAISE EXCEPTION 'Exact Test ledger preimage held'; END IF;
END $guard$;
SET LOCAL ROLE hoopcheck_app_review_broker;
DO $registry$
BEGIN
 IF (SELECT count(*) FROM hoopcheck_app_review_private.settings)<>1
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 THEN RAISE EXCEPTION 'Review registry must be dark and empty'; END IF;
END $registry$;
RESET ROLE;
CREATE SCHEMA hoopcheck_app_review_qualification AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_app_review_qualification FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_app_review_qualification.permit(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 permit uuid UNIQUE NOT NULL,
 project text NOT NULL CHECK(project='oibsppyngtbfaitlxlvl'),
 sql_blob text NOT NULL CHECK(sql_blob='7759e322cd5664921f5023abc9e3af6aa402cba7'),
 run_id text NOT NULL CHECK(run_id~'^[1-9][0-9]{0,19}$'),
 revision text NOT NULL CHECK(revision~'^[a-f0-9]{40}$'),
 environment_id text NOT NULL CHECK(environment_id='32702899597'),
 expires_at timestamptz NOT NULL,
 issued_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes'),
 manifest jsonb NOT NULL CHECK(jsonb_typeof(manifest)='object' AND octet_length(manifest::text)<=4096
   AND manifest ?& ARRAY['owner','observer','peer','club','review','post','postBodySha256','provenanceSha256','restorationSha256']
   AND manifest - ARRAY['owner','observer','peer','club','review','post','postBodySha256','provenanceSha256','restorationSha256']='{}'::jsonb),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256~'^[a-f0-9]{64}$'),
 restoration_sha256 text NOT NULL CHECK(restoration_sha256~'^[a-f0-9]{64}$'),
 owner_approval_sha256 text NOT NULL CHECK(owner_approval_sha256~'^[a-f0-9]{64}$'),
 owner_approved_dormant boolean NOT NULL CHECK(owner_approved_dormant),
 restoration_reviewed boolean NOT NULL CHECK(restoration_reviewed),
 restoration_mode text NOT NULL CHECK(restoration_mode='dormant_exact_cohort'),
 reviewer_session uuid NOT NULL,
 observer_session uuid NOT NULL CHECK(observer_session<>reviewer_session),
 key_isolation_reviewed boolean NOT NULL CHECK(key_isolation_reviewed),
 key_isolation_sha256 text NOT NULL CHECK(key_isolation_sha256~'^[a-f0-9]{64}$'),
 generation_key_sha256 text NOT NULL CHECK(generation_key_sha256~'^[a-f0-9]{64}$'),
 generation text NOT NULL CHECK(generation~'^[A-Za-z0-9_-]{16,128}$'),
 api_origin text NOT NULL CHECK(api_origin~'^https://[a-z0-9.-]+$' AND api_origin NOT IN ('https://hoopcheck.online','https://hoopcheck-nine.vercel.app','https://ucbdceaieyenljcwlhnj.supabase.co')),
 origin_reviewed boolean NOT NULL CHECK(origin_reviewed),
 origin_approval_sha256 text NOT NULL CHECK(origin_approval_sha256~'^[a-f0-9]{64}$'),
 enrollment_expires_at timestamptz NOT NULL CHECK(enrollment_expires_at>expires_at AND enrollment_expires_at<=issued_at+interval '14 days'),
 stage text NOT NULL DEFAULT 'approved' CHECK(stage IN ('approved','reserved','armed','darkened','restored')),
 ordinary_before_sha256 text CHECK(ordinary_before_sha256~'^[a-f0-9]{64}$'),
 registry_before_sha256 text CHECK(registry_before_sha256~'^[a-f0-9]{64}$'),
 ordinary_armed_sha256 text CHECK(ordinary_armed_sha256~'^[a-f0-9]{64}$'),
 registry_armed_sha256 text CHECK(registry_armed_sha256~'^[a-f0-9]{64}$'),
 reserved_at timestamptz,
 armed_at timestamptz,
 darkened_at timestamptz,
 restored_at timestamptz,
 restored_kind text CHECK(restored_kind IN ('no_arm','dormant')),
 CHECK((reserved_at IS NULL)=(ordinary_before_sha256 IS NULL) AND (reserved_at IS NULL)=(registry_before_sha256 IS NULL)),
 CHECK((armed_at IS NULL)=(ordinary_armed_sha256 IS NULL) AND (armed_at IS NULL)=(registry_armed_sha256 IS NULL)),
 CHECK((restored_at IS NULL)=(restored_kind IS NULL)),
 CHECK((stage='approved' AND reserved_at IS NULL AND armed_at IS NULL AND darkened_at IS NULL AND restored_at IS NULL)
 OR (stage='reserved' AND reserved_at IS NOT NULL AND armed_at IS NULL AND darkened_at IS NULL AND restored_at IS NULL)
 OR (stage='armed' AND reserved_at IS NOT NULL AND armed_at IS NOT NULL AND darkened_at IS NULL AND restored_at IS NULL)
 OR (stage='darkened' AND reserved_at IS NOT NULL AND armed_at IS NOT NULL AND darkened_at IS NOT NULL AND restored_at IS NULL)
 OR (stage='restored' AND reserved_at IS NOT NULL AND restored_at IS NOT NULL AND
   ((restored_kind='no_arm' AND armed_at IS NULL AND darkened_at IS NULL) OR (restored_kind='dormant' AND armed_at IS NOT NULL AND darkened_at IS NOT NULL))))
);
ALTER TABLE hoopcheck_app_review_qualification.permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_app_review_qualification.permit FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_app_review_qualification.terminal()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $body$
BEGIN
 IF TG_OP IN ('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'Review permit is terminal'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.stage<>'approved' OR NEW.issued_at>clock_timestamp() OR NEW.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Review permit is not an exact fresh approval'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(OLD)-ARRAY['stage','ordinary_before_sha256','registry_before_sha256','ordinary_armed_sha256','registry_armed_sha256','reserved_at','armed_at','darkened_at','restored_at','restored_kind'])
 IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['stage','ordinary_before_sha256','registry_before_sha256','ordinary_armed_sha256','registry_armed_sha256','reserved_at','armed_at','darkened_at','restored_at','restored_kind'])
 THEN RAISE EXCEPTION 'Review permit binding is immutable'; END IF;
 IF (OLD.reserved_at IS NOT NULL AND (OLD.reserved_at,OLD.ordinary_before_sha256,OLD.registry_before_sha256) IS DISTINCT FROM (NEW.reserved_at,NEW.ordinary_before_sha256,NEW.registry_before_sha256))
 OR (OLD.armed_at IS NOT NULL AND (OLD.armed_at,OLD.ordinary_armed_sha256,OLD.registry_armed_sha256) IS DISTINCT FROM (NEW.armed_at,NEW.ordinary_armed_sha256,NEW.registry_armed_sha256))
 OR (OLD.darkened_at IS NOT NULL AND OLD.darkened_at IS DISTINCT FROM NEW.darkened_at)
 THEN RAISE EXCEPTION 'Review permit phase evidence is immutable'; END IF;
 IF NOT ((OLD.stage='approved' AND NEW.stage='reserved' AND OLD.expires_at>clock_timestamp() AND NEW.reserved_at>=OLD.issued_at AND NEW.reserved_at<OLD.expires_at)
 OR (OLD.stage='reserved' AND NEW.stage='armed' AND OLD.expires_at>clock_timestamp() AND NEW.armed_at>=OLD.reserved_at AND NEW.armed_at<OLD.expires_at)
 OR (OLD.stage='reserved' AND NEW.stage='restored' AND NEW.restored_kind='no_arm' AND NEW.restored_at>=OLD.reserved_at)
 OR (OLD.stage='armed' AND NEW.stage='darkened' AND NEW.darkened_at>=OLD.armed_at)
 OR (OLD.stage='darkened' AND NEW.stage='restored' AND NEW.restored_kind='dormant' AND NEW.restored_at>=OLD.darkened_at))
 THEN RAISE EXCEPTION 'Review permit phase transition held'; END IF;
 RETURN NEW;
END $body$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_qualification.terminal() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER permit_terminal BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_app_review_qualification.permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_qualification.terminal();
CREATE TRIGGER permit_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_qualification.permit FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_qualification.terminal();
DO $post$
BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_app_review_qualification.permit) OR EXISTS(SELECT 1 FROM (VALUES('anon'),('authenticated'),('service_role')) v(role)
 WHERE has_schema_privilege(v.role,'hoopcheck_app_review_qualification','USAGE,CREATE')
 OR has_table_privilege(v.role,'hoopcheck_app_review_qualification.permit','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_function_privilege(v.role,'hoopcheck_app_review_qualification.terminal()','EXECUTE'))
 THEN RAISE EXCEPTION 'Review permit ledger is not empty/private'; END IF;
END $post$;
ROLLBACK;
