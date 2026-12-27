-- DISCONNECTED REVIEW FIXTURE ONLY. DO NOT INSTALL IN ANY HOSTED DATABASE.
-- Models the minimum organization-wide one-use allowance transaction and
-- transitions. Trusted provider and owner evidence must be verified OUTSIDE
-- this local fixture. No production table, permission, worker, route or key.
CREATE SCHEMA reel_free_fixture;
CREATE TABLE reel_free_fixture.org (
 org_id text PRIMARY KEY CHECK(org_id='02ggfl'), enabled boolean NOT NULL DEFAULT false,
 generation uuid NOT NULL, source_sha text NOT NULL CHECK(source_sha ~ '^[0-9a-f]{40}$'),
 evidence_sha text NOT NULL CHECK(evidence_sha ~ '^[0-9a-f]{64}$'),
 plan text NOT NULL CHECK(plan='free'), payment_present boolean NOT NULL,
 complete_org_inventory boolean NOT NULL, writer_fence_verified boolean NOT NULL, directives_drained boolean NOT NULL,
 provider_cap_verified boolean NOT NULL, exclusive_mode boolean NOT NULL DEFAULT true,
 observed_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 cycle_start timestamptz NOT NULL, cycle_end timestamptz NOT NULL,
 provider_assets integer NOT NULL CHECK(provider_assets BETWEEN 0 AND 10),
 provider_robot_units integer NOT NULL CHECK(provider_robot_units BETWEEN 0 AND 100000),
 provider_delivery_minutes integer NOT NULL CHECK(provider_delivery_minutes BETWEEN 0 AND 100000),
 CHECK(expires_at>observed_at AND expires_at<=observed_at+interval '5 minutes'),
 CHECK(cycle_start<cycle_end AND observed_at>=cycle_start AND expires_at<=cycle_end)
);
CREATE TABLE reel_free_fixture.writer (
 org_id text NOT NULL REFERENCES reel_free_fixture.org,
 feature text NOT NULL CHECK(feature IN('reel','story','group')),
 env_id text NOT NULL, coordinated boolean NOT NULL DEFAULT false,
 operation_profile text NOT NULL CHECK(operation_profile='fixed-60s-moderation'),
 PRIMARY KEY(org_id,feature,env_id)
);
-- Exact owner-approved operation pin, written by the trusted protected
-- authorization host only; caller cannot supply or change this evidence.
CREATE TABLE reel_free_fixture.approved_scope (
 permit uuid PRIMARY KEY, org_id text NOT NULL REFERENCES reel_free_fixture.org,
 generation uuid NOT NULL, feature text NOT NULL, env_id text NOT NULL,
 subject uuid NOT NULL, run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,19}$'),
 revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),
 source_sha text NOT NULL CHECK(source_sha ~ '^[0-9a-f]{64}$'),
 approval_sha text NOT NULL CHECK(approval_sha ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL, revoked boolean NOT NULL DEFAULT false
);
CREATE TABLE reel_free_fixture.reservation (
 permit uuid PRIMARY KEY, org_id text NOT NULL REFERENCES reel_free_fixture.org,
 generation uuid NOT NULL, feature text NOT NULL, env_id text NOT NULL,
 subject uuid NOT NULL, run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,19}$'),
 revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),
 source_sha text NOT NULL CHECK(source_sha ~ '^[0-9a-f]{64}$'),
 app_fence uuid, cycle_start timestamptz NOT NULL,
 phase text NOT NULL DEFAULT 'reserved' CHECK(phase IN('reserved','bound','creating','issued','transferring','transferred','asset_confirmed','moderating','job_acknowledged','no_effect_released')),
 slots int NOT NULL DEFAULT 1 CHECK(slots=1), robot_units int NOT NULL DEFAULT 1300 CHECK(robot_units=1300),
 slot_held boolean NOT NULL DEFAULT true, robots_held boolean NOT NULL DEFAULT true,
 upload_id text, asset_id text, job_id text,
 UNIQUE(org_id,feature,env_id,subject), UNIQUE(org_id,run_id),
 CHECK((phase='no_effect_released')=(NOT slot_held AND NOT robots_held))
);
REVOKE ALL ON SCHEMA reel_free_fixture FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA reel_free_fixture FROM PUBLIC;

CREATE FUNCTION reel_free_fixture.current_ok(o reel_free_fixture.org,p_generation uuid,p_revision text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(o.enabled AND o.generation=p_generation AND o.source_sha=p_revision AND o.plan='free' AND NOT o.payment_present
  AND o.complete_org_inventory AND o.writer_fence_verified AND o.directives_drained AND o.provider_cap_verified
  AND o.provider_delivery_minutes<100000 AND o.observed_at<=statement_timestamp()
  AND o.expires_at>statement_timestamp() AND o.cycle_start<=statement_timestamp() AND o.cycle_end>statement_timestamp(),false)
$$;

-- One row lock shared by EVERY authorized writer in the organization.
-- Fixture uses a single fixed-cost profile; do NOT use it for real Story
-- supplemental asks or any other unreviewed price model. Counts
-- all unreconciled reservations, not only the observed cycle/generation.
-- Double counting an already visible asset/job is conservative; omission
-- is unsafe. No automatic expiry refunds. Physical cleanup settlement is
-- intentionally absent from this fixture pending exact provider proof.
CREATE FUNCTION reel_free_fixture.reserve(p_org text,p_generation uuid,p_permit uuid,p_feature text,p_env text,
 p_subject uuid,p_run text,p_revision text,p_source text) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o reel_free_fixture.org; held_slots bigint; held_robots bigint;
BEGIN
 SELECT * INTO o FROM reel_free_fixture.org WHERE org_id=p_org FOR UPDATE;
 IF NOT FOUND OR NOT reel_free_fixture.current_ok(o,p_generation,p_revision) OR p_permit IS NULL OR p_subject IS NULL
  OR p_run IS NULL OR p_run !~ '^[1-9][0-9]{0,19}$' OR p_source IS NULL OR p_source !~ '^[0-9a-f]{64}$'
  OR NOT EXISTS(SELECT FROM reel_free_fixture.writer w WHERE w.org_id=p_org AND w.feature=p_feature AND w.env_id=p_env AND w.coordinated AND w.operation_profile='fixed-60s-moderation')
  OR (o.exclusive_mode AND (p_feature,p_env) IS DISTINCT FROM ('reel','82rt25'))
  OR NOT EXISTS(SELECT FROM reel_free_fixture.approved_scope a WHERE a.permit=p_permit AND NOT a.revoked
   AND (a.org_id,a.generation,a.feature,a.env_id,a.subject,a.run_id,a.revision,a.source_sha)=
       (p_org,p_generation,p_feature,p_env,p_subject,p_run,p_revision,p_source)
   AND a.expires_at>statement_timestamp() AND a.expires_at<=o.expires_at)
  OR EXISTS(SELECT FROM reel_free_fixture.reservation r WHERE r.permit=p_permit OR (r.org_id=p_org AND (r.run_id=p_run OR (r.feature,r.env_id,r.subject)=(p_feature,p_env,p_subject))))
 THEN RETURN false; END IF;
 SELECT coalesce(sum(CASE WHEN slot_held THEN slots ELSE 0 END),0),
        coalesce(sum(CASE WHEN robots_held THEN robot_units ELSE 0 END),0)
 INTO held_slots,held_robots FROM reel_free_fixture.reservation WHERE org_id=p_org;
 IF o.provider_assets+held_slots+1>10 OR o.provider_robot_units+held_robots+1300>100000 THEN RETURN false; END IF;
 -- Exclusive first-pilot lane permits only a single unretired reservation;
 -- a second distinct post cannot use a different worker/run.
 IF o.exclusive_mode AND held_slots>0 THEN RETURN false; END IF;
 INSERT INTO reel_free_fixture.reservation(permit,org_id,generation,feature,env_id,subject,run_id,revision,source_sha,cycle_start)
 VALUES(p_permit,p_org,p_generation,p_feature,p_env,p_subject,p_run,p_revision,p_source,o.cycle_start);
 RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END
$$;
CREATE FUNCTION reel_free_fixture.scope_ok(r reel_free_fixture.reservation,o reel_free_fixture.org)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM reel_free_fixture.approved_scope a WHERE a.permit=r.permit AND NOT a.revoked
   AND (a.org_id,a.generation,a.feature,a.env_id,a.subject,a.run_id,a.revision,a.source_sha)=
       (r.org_id,r.generation,r.feature,r.env_id,r.subject,r.run_id,r.revision,r.source_sha)
   AND a.expires_at>statement_timestamp() AND a.expires_at<=o.expires_at)
$$;
CREATE FUNCTION reel_free_fixture.bind(p_permit uuid,p_run text,p_subject uuid,p_source text,p_fence uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r reel_free_fixture.reservation; o reel_free_fixture.org;
BEGIN
 SELECT org_id INTO r.org_id FROM reel_free_fixture.reservation WHERE permit=p_permit;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO o FROM reel_free_fixture.org WHERE org_id=r.org_id FOR UPDATE;
 SELECT * INTO r FROM reel_free_fixture.reservation WHERE permit=p_permit FOR UPDATE;
 IF NOT reel_free_fixture.current_ok(o,r.generation,r.revision) OR NOT reel_free_fixture.scope_ok(r,o) OR r.run_id IS DISTINCT FROM p_run OR r.subject IS DISTINCT FROM p_subject
  OR r.source_sha IS DISTINCT FROM p_source OR p_fence IS NULL OR r.app_fence IS NOT NULL OR r.phase<>'reserved' THEN RETURN false; END IF;
 UPDATE reel_free_fixture.reservation SET app_fence=p_fence,phase='bound' WHERE permit=p_permit;
 RETURN true;
END
$$;

-- Only the exact same protected run and app work fence can burn a mutation;
-- not an HTTP endpoint. A lost outcome remains in its consumed phase.
CREATE FUNCTION reel_free_fixture.burn(p_permit uuid,p_run text,p_fence uuid,p_action text) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r reel_free_fixture.reservation; o reel_free_fixture.org; before_phase text; after_phase text;
BEGIN
 SELECT org_id INTO r.org_id FROM reel_free_fixture.reservation WHERE permit=p_permit;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO o FROM reel_free_fixture.org WHERE org_id=r.org_id FOR UPDATE;
 SELECT * INTO r FROM reel_free_fixture.reservation WHERE permit=p_permit FOR UPDATE;
 IF NOT reel_free_fixture.current_ok(o,r.generation,r.revision) OR NOT reel_free_fixture.scope_ok(r,o) OR r.run_id IS DISTINCT FROM p_run
  OR p_fence IS NULL OR r.app_fence IS DISTINCT FROM p_fence OR NOT r.slot_held OR NOT r.robots_held THEN RETURN false; END IF;
 CASE p_action
 WHEN 'create_upload' THEN before_phase='bound'; after_phase='creating';
 WHEN 'transfer_upload' THEN before_phase='issued'; after_phase='transferring';
 WHEN 'create_moderation' THEN before_phase='asset_confirmed'; after_phase='moderating';
 ELSE RETURN false;
 END CASE;
 IF r.phase<>before_phase THEN RETURN false; END IF;
 UPDATE reel_free_fixture.reservation SET phase=after_phase WHERE permit=p_permit;
 RETURN true;
END
$$;

-- Fixture-only acknowledgement model: actual application/media/provider
-- receipt verification and authorization are NOT supplied by this function.
-- An expired plan can still be accounted for without allowing another burn.
CREATE FUNCTION reel_free_fixture.ack(p_permit uuid,p_run text,p_fence uuid,p_phase text,p_receipt_id text) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r reel_free_fixture.reservation; o reel_free_fixture.org;
BEGIN
 SELECT org_id INTO r.org_id FROM reel_free_fixture.reservation WHERE permit=p_permit;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO o FROM reel_free_fixture.org WHERE org_id=r.org_id FOR UPDATE;
 SELECT * INTO r FROM reel_free_fixture.reservation WHERE permit=p_permit FOR UPDATE;
 IF r.run_id IS DISTINCT FROM p_run OR p_fence IS NULL OR r.app_fence IS DISTINCT FROM p_fence
  OR p_receipt_id IS NULL OR p_receipt_id !~ '^[A-Za-z0-9_-]{1,128}$' THEN RETURN false; END IF;
 IF r.phase='creating' AND p_phase='issued' THEN
  UPDATE reel_free_fixture.reservation SET phase='issued',upload_id=p_receipt_id WHERE permit=p_permit;
 ELSIF r.phase='transferring' AND p_phase='transferred' AND r.upload_id=p_receipt_id THEN
  UPDATE reel_free_fixture.reservation SET phase='transferred' WHERE permit=p_permit;
 ELSIF r.phase='transferred' AND p_phase='asset_confirmed' THEN
  UPDATE reel_free_fixture.reservation SET phase='asset_confirmed',asset_id=p_receipt_id WHERE permit=p_permit;
 ELSIF r.phase='moderating' AND p_phase='job_acknowledged' THEN
  UPDATE reel_free_fixture.reservation SET phase='job_acknowledged',job_id=p_receipt_id WHERE permit=p_permit;
 ELSE RETURN false; END IF;
 RETURN true;
END
$$;
-- Only local, independently proven no-effect pre-call outcome can release;
-- retain terminal permit+subject identity to deny replay. No ambiguous refund.
CREATE FUNCTION reel_free_fixture.release_no_effect(p_permit uuid,p_run text) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r reel_free_fixture.reservation; o reel_free_fixture.org;
BEGIN
 SELECT org_id INTO r.org_id FROM reel_free_fixture.reservation WHERE permit=p_permit;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO o FROM reel_free_fixture.org WHERE org_id=r.org_id FOR UPDATE;
 SELECT * INTO r FROM reel_free_fixture.reservation WHERE permit=p_permit FOR UPDATE;
 IF r.run_id IS DISTINCT FROM p_run OR r.phase NOT IN('reserved','bound') THEN RETURN false; END IF;
 UPDATE reel_free_fixture.reservation SET phase='no_effect_released',slot_held=false,robots_held=false WHERE permit=p_permit;
 RETURN true;
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA reel_free_fixture FROM PUBLIC;
