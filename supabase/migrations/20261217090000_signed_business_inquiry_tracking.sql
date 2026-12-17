-- Expose only bounded owner status; leave raw sponsor_inquiries RLS and delivery intact.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';

-- The hosted baseline lacks both fields; some development databases already
-- have them. Add the legacy-compatible defaults without rewriting statuses
-- or changing any grants/policies on the underlying inquiry table.
ALTER TABLE public.sponsor_inquiries
 ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open',
 ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $compat$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_catalog.pg_attribute a
   WHERE a.attrelid='public.sponsor_inquiries'::regclass AND a.attname='status'
     AND a.atttypid='text'::regtype AND a.attnotnull AND NOT a.attisdropped)
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_attribute a
   WHERE a.attrelid='public.sponsor_inquiries'::regclass AND a.attname='updated_at'
     AND a.atttypid='timestamptz'::regtype AND a.attnotnull AND NOT a.attisdropped)
 THEN RAISE EXCEPTION 'Business inquiry status schema differs from the reviewed baseline'; END IF;
END $compat$;

CREATE FUNCTION public.my_business_inquiries()
RETURNS TABLE(id uuid, type text, created_at timestamptz, inbox_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_owner uuid := auth.uid();
BEGIN
 IF v_owner IS NULL
 OR NOT coalesce(hoopcheck_security.mfa_satisfied(),false)
 OR NOT coalesce(hoopcheck_deletion_private.active_caller_session(),false)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v_owner)
 THEN RAISE EXCEPTION 'Verified active account required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT i.id,i.type,i.created_at,
   CASE WHEN i.status IN ('in_progress','closed') THEN i.status
        WHEN i.status IN ('open','new') THEN 'new' ELSE NULL END
  FROM public.sponsor_inquiries i WHERE i.user_id=v_owner
  ORDER BY i.created_at DESC,i.id DESC LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.my_business_inquiries() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_business_inquiries() TO authenticated;

CREATE FUNCTION public.admin_list_signed_business_inquiries(p_limit integer DEFAULT 50)
RETURNS TABLE(id uuid,type text,message text,created_at timestamptz,updated_at timestamptz,inbox_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 PERFORM hoopcheck_security.require_business_inquiry_owner();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
 THEN RAISE EXCEPTION 'Invalid inbox filter' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT i.id,i.type,i.message,i.created_at,i.updated_at,
   CASE WHEN i.status IN ('in_progress','closed') THEN i.status
        WHEN i.status IN ('open','new') THEN 'new' ELSE NULL END
  FROM public.sponsor_inquiries i
  WHERE i.user_id IS NOT NULL AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=i.user_id)
  ORDER BY i.created_at DESC,i.id DESC LIMIT p_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_list_signed_business_inquiries(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_signed_business_inquiries(integer) TO authenticated;

CREATE FUNCTION public.admin_set_signed_business_inquiry_status(p_id uuid,p_expected_updated_at timestamptz,p_status text)
RETURNS TABLE(id uuid,updated_at timestamptz,inbox_status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_owner uuid;
BEGIN
 PERFORM hoopcheck_security.require_business_inquiry_owner();
 IF p_id IS NULL OR p_expected_updated_at IS NULL OR p_status IS NULL OR p_status NOT IN ('new','in_progress','closed')
 THEN RAISE EXCEPTION 'Invalid inquiry update' USING ERRCODE='22023'; END IF;
 SELECT i.user_id INTO v_owner FROM public.sponsor_inquiries i WHERE i.id=p_id;
 IF v_owner IS NULL THEN RETURN; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text,17001));
 PERFORM hoopcheck_security.require_business_inquiry_owner();
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v_owner) THEN RETURN; END IF;
 RETURN QUERY UPDATE public.sponsor_inquiries i
  SET status=CASE WHEN p_status='new' THEN 'open' ELSE p_status END,
      updated_at=greatest(clock_timestamp(),i.updated_at+interval '1 microsecond')
  WHERE i.id=p_id AND i.user_id=v_owner AND i.updated_at=p_expected_updated_at
  RETURNING i.id,i.updated_at,p_status;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_signed_business_inquiry_status(uuid,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_signed_business_inquiry_status(uuid,timestamptz,text) TO authenticated;
COMMIT;
