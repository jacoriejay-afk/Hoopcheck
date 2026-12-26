-- Review-only; not a deployment or an issuer. Core registry must be installed
-- first in the SAME reviewed database transaction; permissions are pinned.
BEGIN;
DO $$
BEGIN
 IF to_regprocedure('hoopcheck_follow_private.lock_graph()') IS NULL OR
    to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NULL OR
    to_regclass('hoopcheck_follow_private.account_modes') IS NULL THEN
   RAISE EXCEPTION 'Account privacy core prerequisites unavailable';
 END IF;
END $$;
CREATE TABLE hoopcheck_follow_private.media_transition_proofs(
 owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
 proof_id uuid UNIQUE NOT NULL,
 inventory_sha256 text NOT NULL CHECK (inventory_sha256 ~ '^[0-9a-f]{64}$'),
 verified_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 old_lease_deadline timestamptz NOT NULL,
 public_bytes_absent boolean NOT NULL CHECK (public_bytes_absent),
 legacy_carriers_fenced boolean NOT NULL CHECK (legacy_carriers_fenced),
 media_writers_fenced boolean NOT NULL CHECK (media_writers_fenced),
 exact_versions_checked boolean NOT NULL CHECK (exact_versions_checked),
 consumed_at timestamptz,
 revoked_at timestamptz,
 CHECK (verified_at <= expires_at AND expires_at <= verified_at + interval '10 minutes'),
 CHECK (old_lease_deadline <= verified_at)
);
ALTER TABLE hoopcheck_follow_private.media_transition_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_follow_private.media_transition_proofs FROM PUBLIC,anon,authenticated,service_role;
-- No app/service issuer, direct grants, automatic registration, or synthetic
-- proof issuance. Protected independent exact-inventory/absence/lease/writer
-- fencing must be designed and approved before any real row can be inserted.
CREATE FUNCTION hoopcheck_follow_private.consume_private_transition_media(p_owner uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE used_id uuid;
BEGIN
 IF p_owner IS NULL THEN RETURN false; END IF;
 PERFORM hoopcheck_follow_private.lock_graph();
 UPDATE hoopcheck_follow_private.media_transition_proofs
 SET consumed_at=clock_timestamp()
 WHERE owner_id=p_owner
 AND consumed_at IS NULL AND revoked_at IS NULL
 AND verified_at<=clock_timestamp()
 AND expires_at>clock_timestamp()
 AND old_lease_deadline<=clock_timestamp()
 AND public_bytes_absent AND legacy_carriers_fenced AND media_writers_fenced AND exact_versions_checked
 RETURNING proof_id INTO used_id;
 RETURN used_id IS NOT NULL;
END;
$fn$;
ALTER FUNCTION hoopcheck_follow_private.consume_private_transition_media(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION hoopcheck_follow_private.consume_private_transition_media(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- A service signer may check the exact RLS-verified owner and approved carrier
-- only; this is a deny-only boundary, not authorization to sign arbitrary IDs.
CREATE FUNCTION public.hoopcheck_media_issue_allowed(p_owner uuid,p_legacy boolean)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE mode_value text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_legacy IS NULL
 THEN RETURN false; END IF;
 PERFORM hoopcheck_follow_private.lock_graph();
 IF public.hoopcheck_account_privacy_policy_active() IS FALSE THEN RETURN true; END IF;
 IF public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM true OR NOT hoopcheck_follow_private.available(p_owner) THEN RETURN false; END IF;
 SELECT mode INTO mode_value FROM hoopcheck_follow_private.account_modes WHERE owner_id=p_owner;
 IF mode_value IS NOT NULL AND mode_value NOT IN ('public','private') THEN RETURN false; END IF;
 IF COALESCE(mode_value,'public')='private' AND p_legacy THEN RETURN false; END IF;
 -- Active proof means the owner is in a fenced transition until expiry/revoke.
 IF EXISTS (SELECT 1 FROM hoopcheck_follow_private.media_transition_proofs
 WHERE owner_id=p_owner AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp())
 THEN RETURN false; END IF;
 RETURN true;
END;
$fn$;
ALTER FUNCTION public.hoopcheck_media_issue_allowed(uuid,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopcheck_media_issue_allowed(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopcheck_media_issue_allowed(uuid,boolean) TO service_role;
ROLLBACK;
