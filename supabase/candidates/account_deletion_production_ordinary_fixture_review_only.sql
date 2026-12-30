-- REVIEW ONLY / ROLLBACK ONLY. Exact production synthetic fixture, not ordinary rollout.
-- No account, request, approval, provider action, worker flag or intake flag is created here.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user <> 'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR to_regclass('hoopcheck_deletion_private.production_ordinary_qualification_permit') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled AND policy_version='hoopcheck-deletion-v1-owner-approved')
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.completion_delivery)
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%deletion%' OR command ILIKE '%account_deletion%'))
 OR EXISTS(SELECT FROM (VALUES
   ('hoopcheck_deletion_private.verify_request_owner()','a2c39263c2e68a12ffbb82a9767b18f9',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.claim_account_deletion_worker()','3e2790c106144b251e00c30b69087df4',true,'{postgres=X/postgres,service_role=X/postgres}'),
   ('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)','d7f86e9e4d6240bee08ccc56ad319d8d',true,'{postgres=X/postgres,service_role=X/postgres}'),
   ('hoopcheck_deletion_private.record_request(text,text)','72fcfe094cdb6b0d515bb12445148c07',true,'{postgres=X/postgres,authenticated=X/postgres}')
 )g(sig,pin,definer,acl)
 WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(g.sig) AND md5(p.prosrc)=g.pin AND p.proowner='postgres'::regrole
 AND p.prosecdef=g.definer AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=g.acl))
 THEN RAISE EXCEPTION 'Exact production ordinary dormant preimage held'; END IF;
END $pre$;
LOCK TABLE public.account_deletion_requests,hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_receipts,
 hoopcheck_deletion_private.frozen_accounts,hoopcheck_deletion_private.config,hoopcheck_deletion_private.worker_config
 IN SHARE ROW EXCLUSIVE MODE NOWAIT;
CREATE TABLE hoopcheck_deletion_private.production_ordinary_qualification_permit(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 permit_id uuid NOT NULL UNIQUE, owner_id uuid NOT NULL UNIQUE, request_id uuid UNIQUE,
 issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 owner_approval_sha256 text NOT NULL CHECK(owner_approval_sha256 ~ '^[0-9a-f]{64}$'),
 intake_evidence_sha256 text CHECK(intake_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 closed_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '4 hours'),
 CHECK((request_id IS NULL)=(intake_evidence_sha256 IS NULL)),
 CHECK(closed_at IS NULL OR closed_at>=issued_at)
);
ALTER TABLE hoopcheck_deletion_private.production_ordinary_qualification_permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.production_ordinary_qualification_permit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.production_ordinary_qualification_permit FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.production_fixture_open()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit WHERE singleton AND closed_at IS NULL)
$f$;
CREATE FUNCTION hoopcheck_deletion_private.production_fixture_settings_ok()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled AND policy_version='hoopcheck-deletion-v1-owner-approved')
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.stripe_checkout_fence_policy WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled AND producer_coverage_sha256 IS NOT NULL)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_policy WHERE singleton AND enabled AND project_ref='ucbdceaieyenljcwlhnj')
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_policy WHERE singleton AND enabled AND project_ref='ucbdceaieyenljcwlhnj')
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.auth_revocation_config WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_config WHERE singleton AND NOT enabled AND NOT expiry_enabled)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.completion_signed_delivery_config WHERE singleton AND enabled AND project_ref='ucbdceaieyenljcwlhnj' AND octet_length(attestation_key)=32)
 AND EXISTS(SELECT FROM public.apple_billing_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM public.play_billing_config WHERE singleton AND NOT enabled AND environment='production')
 AND EXISTS(SELECT FROM public.play_production_notification_config WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_billing.apple_notifications)
 AND NOT EXISTS(SELECT FROM public.play_production_notifications)
 AND NOT EXISTS(SELECT FROM public.play_purchase_claims)
$f$;
CREATE FUNCTION hoopcheck_deletion_private.production_fixture_owner_ok(p_owner uuid,p_permit uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND u.role='authenticated'
  AND u.email='delivered+'||p_permit::text||'@resend.dev'
  AND u.email_confirmed_at IS NOT NULL AND u.raw_app_meta_data->>'provider'='email'
  AND u.raw_app_meta_data->>'d5_production_fixture'=p_permit::text
  AND (SELECT count(*) FROM auth.identities i WHERE i.user_id=p_owner AND i.provider='email')=1
  AND NOT EXISTS(SELECT FROM auth.identities i WHERE i.user_id=p_owner AND i.provider<>'email'))
$f$;

-- An unbound fixture is allowed to request only with the real signed AAL2 session.
-- The existing verified-owner function still checks role, expiry, session and recent auth.
CREATE FUNCTION hoopcheck_deletion_private.production_fixture_intake_ok(p_owner uuid,p_claims jsonb)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_deletion_private.production_ordinary_qualification_permit%rowtype;
BEGIN
 IF p_owner IS NULL OR p_claims->>'role' IS DISTINCT FROM 'authenticated'
 OR p_claims->>'sub' IS DISTINCT FROM p_owner::text OR p_claims->>'aal' IS DISTINCT FROM 'aal2'
 OR NOT EXISTS(SELECT FROM auth.mfa_factors f WHERE f.user_id=p_owner AND f.status::text='verified')
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok() THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_deletion_private.production_ordinary_qualification_permit
 WHERE singleton AND owner_id=p_owner AND request_id IS NULL AND closed_at IS NULL AND expires_at>clock_timestamp() FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN hoopcheck_deletion_private.production_fixture_owner_ok(p_owner,p.permit_id)
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state);
END $f$;

-- The immutable permit is the only exception to the disabled worker switch.
-- No JWT needed here: existing lease/fence/ACL checks still protect all effects
-- including Auth parent triggers executing in their database context.
CREATE FUNCTION hoopcheck_deletion_private.production_fixture_worker_ok(p_request uuid,p_owner uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_deletion_private.production_ordinary_qualification_permit%rowtype;
BEGIN
 IF p_request IS NULL OR p_owner IS NULL OR NOT hoopcheck_deletion_private.production_fixture_settings_ok() THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_deletion_private.production_ordinary_qualification_permit
 WHERE singleton AND request_id=p_request AND owner_id=p_owner AND intake_evidence_sha256 IS NOT NULL AND closed_at IS NULL AND expires_at>clock_timestamp() FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE id<>p_request)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE request_id<>p_request)
 AND EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
  WHERE r.id=p_request AND r.user_id=p_owner AND r.status IN ('pending','processing','failed')
  AND w.next_step BETWEEN 1 AND 13 AND w.approved_at IS NOT NULL AND w.policy_version='hoopcheck-deletion-v1-owner-approved');
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.production_fixture_claim_scope()
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_deletion_private.production_ordinary_qualification_permit%rowtype;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'ucbdceaieyenljcwlhnj'
 OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_deletion_private.production_ordinary_qualification_permit
 WHERE singleton AND closed_at IS NULL AND expires_at>clock_timestamp() FOR SHARE NOWAIT;
 IF NOT FOUND OR NOT hoopcheck_deletion_private.production_fixture_worker_ok(p.request_id,p.owner_id) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p.request_id
  AND (w.next_step>=10 OR hoopcheck_deletion_private.production_fixture_owner_ok(p.owner_id,p.permit_id))) THEN RETURN NULL; END IF;
 RETURN p.request_id;
END $f$;

CREATE FUNCTION hoopcheck_deletion_private.production_fixture_permit_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF current_user<>'postgres' OR TG_OP='DELETE' THEN RAISE EXCEPTION 'Exact production fixture immutable'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.closed_at IS NOT NULL THEN RAISE EXCEPTION 'Exact fixture terminal'; END IF;
  IF NEW.closed_at IS NOT NULL THEN
   IF NEW.closed_at>clock_timestamp() OR (to_jsonb(OLD)-'closed_at') IS DISTINCT FROM (to_jsonb(NEW)-'closed_at')
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND request_enabled)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
   THEN RAISE EXCEPTION 'Exact fixture close held'; END IF;
   RETURN NEW;
  END IF;
  IF OLD.request_id IS NOT NULL OR NEW.request_id IS NULL OR NEW.intake_evidence_sha256 IS NULL OR NEW.expires_at<=clock_timestamp()
  OR (to_jsonb(OLD)-'request_id'-'intake_evidence_sha256') IS DISTINCT FROM (to_jsonb(NEW)-'request_id'-'intake_evidence_sha256')
  OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
  OR NOT hoopcheck_deletion_private.production_fixture_owner_ok(NEW.owner_id,NEW.permit_id)
  OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(NEW.owner_id)
  OR EXISTS(SELECT FROM public.account_deletion_requests WHERE id<>NEW.request_id)
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE request_id<>NEW.request_id OR lease_until>clock_timestamp())
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts)
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts)
  OR NOT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
   WHERE r.id=NEW.request_id AND r.user_id=NEW.owner_id AND r.status='pending' AND w.next_step=1
    AND w.approved_at IS NOT NULL AND w.fence IS NULL AND w.lease_until IS NULL AND w.policy_version='hoopcheck-deletion-v1-owner-approved')
  THEN RAISE EXCEPTION 'Exact verified request/approval binding held'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.request_id IS NOT NULL OR NEW.intake_evidence_sha256 IS NOT NULL OR NEW.closed_at IS NOT NULL
 OR NEW.issued_at>clock_timestamp() OR NEW.expires_at<=clock_timestamp()
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit)
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR NOT hoopcheck_deletion_private.production_fixture_owner_ok(NEW.owner_id,NEW.permit_id)
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=NEW.owner_id AND u.created_at>=NEW.issued_at-interval '2 hours')
 OR EXISTS(SELECT FROM public.profiles p WHERE p.id=NEW.owner_id)
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=NEW.owner_id)
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts)
 OR NOT hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(NEW.owner_id,false)
 OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(NEW.owner_id)
 OR NOT hoopcheck_deletion_private.ordinary_zero_arena_subject_clear(NEW.owner_id,'ucbdceaieyenljcwlhnj')
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_subject_clear(NEW.owner_id,'ucbdceaieyenljcwlhnj')
 THEN RAISE EXCEPTION 'Exact sterile production fixture held'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER production_fixture_permit_guard BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_deletion_private.production_ordinary_qualification_permit
FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.production_fixture_permit_guard();
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.production_fixture_open(),hoopcheck_deletion_private.production_fixture_settings_ok(),
 hoopcheck_deletion_private.production_fixture_owner_ok(uuid,uuid),hoopcheck_deletion_private.production_fixture_intake_ok(uuid,jsonb),
 hoopcheck_deletion_private.production_fixture_worker_ok(uuid,uuid),hoopcheck_deletion_private.production_fixture_claim_scope(),
 hoopcheck_deletion_private.production_fixture_permit_guard() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_request_owner()
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  owner_id uuid:=auth.uid();
  claims jsonb:=auth.jwt();
  session_id uuid;
  now_epoch numeric:=extract(epoch from now());
begin
  if hoopcheck_deletion_private.production_fixture_open() then
    if not hoopcheck_deletion_private.production_fixture_intake_ok(owner_id,claims) then
      raise exception 'Deletion workflow unavailable' using errcode = '55000';
    end if;
  elsif not exists(select 1 from hoopcheck_deletion_private.config where singleton and request_enabled) then
    raise exception 'Deletion workflow unavailable' using errcode = '55000';
  end if;
  if owner_id is null or claims->>'sub' is distinct from owner_id::text or claims->>'role' is distinct from 'authenticated'
    or coalesce(claims->>'is_anonymous','false') <> 'false' or claims ? 'client_id'
    or coalesce(claims->>'session_id','') !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
    or coalesce(claims->>'exp','') !~ '^[0-9]{1,12}$'
  then raise exception 'Invalid session' using errcode = '42501'; end if;
  if (claims->>'exp')::numeric <= now_epoch then
    raise exception 'Session expired' using errcode = '42501';
  end if;
  session_id := (claims->>'session_id')::uuid;
  if not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=session_id and s.user_id=owner_id and (s.not_after is null or s.not_after>now())
      and u.email_confirmed_at is not null and u.role='authenticated') then
    raise exception 'Session no longer active' using errcode = '42501';
  end if;
  if exists(select 1 from auth.mfa_factors f where f.user_id=owner_id and f.status::text='verified')
    and claims->>'aal' is distinct from 'aal2' then
    raise exception 'Authenticator verification required' using errcode = '42501';
  end if;
  if jsonb_typeof(claims->'amr') is distinct from 'array' then
    raise exception 'Fresh authentication required' using errcode = '42501';
  end if;
  if not exists(select 1 from jsonb_array_elements(claims->'amr') e
    where e->>'method' in ('password','oauth')
      and case when coalesce(e->>'timestamp','') ~ '^[0-9]{1,12}$'
          then (e->>'timestamp')::numeric between now_epoch-300 and now_epoch+5 else false end)
  then raise exception 'Fresh authentication required' using errcode = '42501'; end if;
  return owner_id;
end $function$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker()
 RETURNS TABLE(request_id uuid, owner_id uuid, fence uuid, policy_version text, completed text[])
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare rid uuid; owner uuid; f uuid; version text; pos integer; scoped uuid;
begin
  if hoopcheck_deletion_private.production_fixture_open() then
    scoped:=hoopcheck_deletion_private.production_fixture_claim_scope();
    if scoped is null then return; end if;
  elsif not exists(select 1 from hoopcheck_deletion_private.worker_config c where c.singleton and c.worker_enabled and c.policy_version is not null) then return; end if;
  select r.id,r.user_id,w.policy_version,w.next_step into rid,owner,version,pos
  from public.account_deletion_requests r
  join hoopcheck_deletion_private.worker_state w on w.request_id=r.id
  join hoopcheck_deletion_private.worker_config c on c.singleton and c.policy_version=w.policy_version and ((scoped is null and c.worker_enabled) or (scoped is not null and r.id=scoped and not c.worker_enabled))
  where (scoped is null or r.id=scoped) and r.status in ('pending','processing','failed') and r.scheduled_for<=pg_catalog.clock_timestamp()
    and w.retry_after<=pg_catalog.clock_timestamp() and (w.lease_until is null or w.lease_until<=pg_catalog.clock_timestamp())
  order by r.scheduled_for,r.id
  limit 1 for update of r,w skip locked;
  if not found then return; end if;
  if (select count(*) from hoopcheck_deletion_private.worker_receipts v where v.request_id=rid)<>pos-1
    or exists(select 1 from hoopcheck_deletion_private.worker_receipts v where v.request_id=rid and v.step_number>=pos)
  then raise exception 'Deletion checkpoint sequence invalid'; end if;
  f:=gen_random_uuid();
  update hoopcheck_deletion_private.worker_state w set fence=f,lease_until=pg_catalog.clock_timestamp()+interval '5 minutes',failure_code=null where w.request_id=rid;
  update public.account_deletion_requests r set status='processing',updated_at=now() where r.id=rid;
  return query select rid,owner,f,version,coalesce((select array_agg((hoopcheck_deletion_private.step_names())[v.step_number] order by v.step_number) from hoopcheck_deletion_private.worker_receipts v where v.request_id=rid),array[]::text[]);
end $function$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.assert_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
select exists(select 1 from hoopcheck_deletion_private.worker_state w join public.account_deletion_requests r on r.id=w.request_id
 join hoopcheck_deletion_private.worker_config c on c.singleton and c.policy_version=w.policy_version
 and ((c.worker_enabled and not hoopcheck_deletion_private.production_fixture_open())
 or (not c.worker_enabled and hoopcheck_deletion_private.production_fixture_worker_ok(p_request,p_owner)))
 where w.request_id=p_request and r.user_id=p_owner and r.status='processing' and w.fence=p_fence and w.lease_until>pg_catalog.clock_timestamp()
 and (select count(*) from hoopcheck_deletion_private.worker_receipts v where v.request_id=w.request_id)=w.next_step-1
 and not exists(select 1 from hoopcheck_deletion_private.worker_receipts v where v.request_id=w.request_id and v.step_number>=w.next_step))
$function$;

DO $post$
BEGIN
 IF hoopcheck_deletion_private.production_fixture_open()
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR hoopcheck_deletion_private.production_fixture_worker_ok(NULL,NULL)
 OR hoopcheck_deletion_private.production_fixture_intake_ok(NULL,'{}'::jsonb)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit)
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role)
 WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.production_ordinary_qualification_permit','SELECT,INSERT,UPDATE,DELETE')
 OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_fixture_claim_scope()','EXECUTE')
 OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_fixture_worker_ok(uuid,uuid)','EXECUTE')
 OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_fixture_intake_ok(uuid,jsonb)','EXECUTE'))
 THEN RAISE EXCEPTION 'Production fixture dormant postimage held'; END IF;
END $post$;
ROLLBACK;
