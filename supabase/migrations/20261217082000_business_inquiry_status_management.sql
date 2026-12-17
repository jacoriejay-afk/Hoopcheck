-- Additive: guest INSERT and the legacy read-only inbox RPC remain unchanged.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';

ALTER TABLE public.public_business_inquiries
  ADD COLUMN inbox_status text NOT NULL DEFAULT 'new' CHECK (inbox_status IN ('new', 'in_progress', 'closed')),
  ADD COLUMN inbox_version integer NOT NULL DEFAULT 0 CHECK (inbox_version >= 0);

CREATE FUNCTION hoopcheck_security.require_business_inquiry_owner()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
    OR NOT coalesce(hoopcheck_security.is_approved_owner(), false)
    OR NOT coalesce(hoopcheck_security.mfa_satisfied(), false)
    OR NOT coalesce(hoopcheck_deletion_private.active_caller_session(), false)
    OR NOT EXISTS (
      SELECT 1 FROM public.admin_roles ar
      WHERE ar.user_id = (SELECT auth.uid())
        AND lower(trim(coalesce(ar.role, ''))) = 'admin'
    )
  THEN
    RAISE EXCEPTION 'Approved owner admin access required' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION hoopcheck_security.require_business_inquiry_owner() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.admin_list_public_business_inquiries_v2(p_status text DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS TABLE(id uuid, name text, email text, type text, message text, created_at timestamptz, inbox_status text, inbox_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM hoopcheck_security.require_business_inquiry_owner();
  IF (p_status IS NOT NULL AND p_status NOT IN ('new', 'in_progress', 'closed'))
    OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid inbox filter' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY SELECT i.id, i.name, i.email, i.type, i.message, i.created_at, i.inbox_status, i.inbox_version
    FROM public.public_business_inquiries i
    WHERE (p_status IS NULL OR i.inbox_status = p_status)
    ORDER BY i.created_at DESC, i.id DESC LIMIT p_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_list_public_business_inquiries_v2(text,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_public_business_inquiries_v2(text,integer) TO authenticated;

CREATE FUNCTION public.admin_set_public_business_inquiry_status(p_id uuid, p_expected_version integer, p_status text)
RETURNS TABLE(id uuid, inbox_status text, inbox_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM hoopcheck_security.require_business_inquiry_owner();
  IF p_id IS NULL OR p_expected_version IS NULL OR p_expected_version NOT BETWEEN 0 AND 2147483646
    OR p_status IS NULL OR p_status NOT IN ('new', 'in_progress', 'closed') THEN
    RAISE EXCEPTION 'Invalid inquiry status change' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,17001));
  PERFORM hoopcheck_security.require_business_inquiry_owner();
  RETURN QUERY UPDATE public.public_business_inquiries i
    SET inbox_status = p_status, inbox_version = i.inbox_version + 1
    WHERE i.id = p_id AND i.inbox_version = p_expected_version AND i.inbox_status <> p_status
    RETURNING i.id, i.inbox_status, i.inbox_version;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_public_business_inquiry_status(uuid,integer,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_public_business_inquiry_status(uuid,integer,text) TO authenticated;

COMMIT;
