-- Fresh-chain review notification convergence only; no function/body, review,
-- preference, existing notification, role or policy changes.
-- 20261005233000 creates reviews_create_notifications; 20261019140000
-- creates reviews_create_watch_notifications without removing the first.
-- 20261225220000 restores the common actual function body, so a fresh chain
-- would invoke it twice. Each verified live project has ONE trigger already:
-- Production the unconditional legacy trigger; Test the approved-WHEN one.
-- No-op either reviewed singleton. Only remove the exact redundant second
-- trigger on the exact restored-source dual-trigger state. Any drift holds.
DO $review_notification_convergence$
DECLARE
  reviews_oid oid := to_regclass('public.reviews');
  notify_oid oid := to_regprocedure('public.create_review_notifications()');
  service_oid oid := to_regrole('service_role');
  status_attnum smallint;
  body_hash text;
  bound_count integer;
  named_count integer;
  legacy_exact boolean;
  alternate_exact boolean;
  table_locked boolean := false;
BEGIN
  IF current_user <> 'postgres' OR reviews_oid IS NULL OR notify_oid IS NULL OR service_oid IS NULL
     OR NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=reviews_oid
                   AND c.relkind='r' AND pg_get_userbyid(c.relowner)='postgres') THEN
    RAISE EXCEPTION 'Review notification convergence prerequisite drift';
  END IF;
  SELECT a.attnum INTO status_attnum FROM pg_attribute a WHERE a.attrelid=reviews_oid
    AND a.attname='status' AND a.atttypid='text'::regtype AND a.attnum>0 AND NOT a.attisdropped;
  IF status_attnum IS NULL THEN RAISE EXCEPTION 'Review notification status column drift'; END IF;

  LOOP
    -- Exact observed body variants (whitespace only): Production, Test, and
    -- tracked restored source. Do not rewrite the independently verified body.
    SELECT md5(p.prosrc) INTO body_hash FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang
    WHERE p.oid=notify_oid AND p.prokind='f' AND p.prorettype='trigger'::regtype AND l.lanname='plpgsql'
      AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.provolatile='v'
      AND p.proconfig=ARRAY['search_path=public'] AND p.proacl IS NOT NULL
      AND (SELECT count(*) FROM aclexplode(p.proacl))=2
      AND NOT EXISTS(SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantor<>p.proowner
        OR a.grantee NOT IN (p.proowner,service_oid) OR a.privilege_type<>'EXECUTE' OR a.is_grantable)
      AND EXISTS(SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee=service_oid);
    IF body_hash IS NULL OR body_hash NOT IN ('a012d1631ea9b9858793cb263530f0bd',
        '7d6abf7b31f282efb773b070707c5283','14416c3cedb276040dd523fd2385875f') THEN
      RAISE EXCEPTION 'Review notification function body or ACL drift';
    END IF;

    SELECT count(*) INTO bound_count FROM pg_trigger t WHERE t.tgfoid=notify_oid;
    SELECT count(*) INTO named_count FROM pg_trigger t WHERE t.tgrelid=reviews_oid
      AND t.tgname IN ('reviews_create_notifications','reviews_create_watch_notifications');

    -- Trigger definitions are pinned independently of search_path's optional
    -- qualification of the function name. Validate exact attachment, event,
    -- status column, enabled state, row semantics, condition and no arguments.
    SELECT
      count(*) FILTER (WHERE t.tgname='reviews_create_notifications' AND t.tgqual IS NULL
        AND pg_get_triggerdef(t.oid,false) IN (
          'CREATE TRIGGER reviews_create_notifications AFTER INSERT OR UPDATE OF status ON public.reviews FOR EACH ROW EXECUTE FUNCTION create_review_notifications()',
          'CREATE TRIGGER reviews_create_notifications AFTER INSERT OR UPDATE OF status ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.create_review_notifications()'))=1,
      count(*) FILTER (WHERE t.tgname='reviews_create_watch_notifications' AND t.tgqual IS NOT NULL
        AND pg_get_triggerdef(t.oid,false) IN (
          'CREATE TRIGGER reviews_create_watch_notifications AFTER INSERT OR UPDATE OF status ON public.reviews FOR EACH ROW WHEN ((new.status = ''approved''::text)) EXECUTE FUNCTION create_review_notifications()',
          'CREATE TRIGGER reviews_create_watch_notifications AFTER INSERT OR UPDATE OF status ON public.reviews FOR EACH ROW WHEN ((new.status = ''approved''::text)) EXECUTE FUNCTION public.create_review_notifications()'))=1
    INTO legacy_exact,alternate_exact
    FROM pg_trigger t WHERE t.tgfoid=notify_oid AND t.tgrelid=reviews_oid AND NOT t.tgisinternal
      AND t.tgtype=21 AND t.tgenabled='O' AND t.tgnargs=0 AND t.tgattr::text=status_attnum::text
      AND t.tgconstraint=0 AND t.tgparentid=0 AND NOT t.tgdeferrable AND NOT t.tginitdeferred
      AND t.tgoldtable IS NULL AND t.tgnewtable IS NULL;

    IF bound_count<>named_count OR bound_count NOT IN (1,2)
       OR legacy_exact::integer+alternate_exact::integer<>bound_count THEN
      RAISE EXCEPTION 'Review notification trigger inventory drift';
    END IF;
    -- Actual Production/Test singleton and already-reconciled source states:
    -- leave the exact existing trigger and function completely untouched.
    IF bound_count=1 THEN RETURN; END IF;

    -- Only the known source chain can legitimately present both definitions.
    IF body_hash<>'14416c3cedb276040dd523fd2385875f' OR NOT legacy_exact OR NOT alternate_exact THEN
      RAISE EXCEPTION 'Review notification dual-trigger origin drift';
    END IF;
    IF NOT table_locked THEN
      PERFORM set_config('lock_timeout','3s',true);
      LOCK TABLE public.reviews IN SHARE ROW EXCLUSIVE MODE;
      table_locked := true;
      -- Re-read every provenance/shape guard with the table write lock held.
      CONTINUE;
    END IF;
    DROP TRIGGER reviews_create_watch_notifications ON public.reviews;
    -- The next loop independently verifies the retained canonical singleton
    -- and unchanged common function/ACL before this migration can complete.
  END LOOP;
END
$review_notification_convergence$;
