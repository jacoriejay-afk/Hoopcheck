-- REVIEW ONLY: R2 step 8 schema reconciliation; isolated project only after review.
-- Does not approve a review retention scope, alter any flag, or execute deletion.
-- Review source: appstore_deletion_review_retention_review_only.sql.
BEGIN;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.retain_approved_reviews(p_request uuid,p_owner uuid,p_fence uuid,p_apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $r$
DECLARE ver text; scope jsonb; digest text; verified boolean; n integer; rec record;
 approval hoopcheck_deletion_private.review_retention_approvals%ROWTYPE;
 receipt hoopcheck_deletion_private.review_retention_receipts%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_apply IS NULL THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO ver FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.next_step=8 AND w.fence=p_fence FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.review_retention_config WHERE singleton AND enabled)
 THEN RAISE EXCEPTION 'Review retention unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.review_retention_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Review retention unavailable' USING ERRCODE='42501'; END IF;
 -- Exact schema dependencies, then stable scope locks before digest or write.
 -- Unknown incoming FKs or polymorphic content reports require a new reviewed adapter.
 LOCK TABLE public.reviews,public.womens_team_reviews,public.review_comments,public.review_likes,
 public.review_reports,public.review_moderation_events,public.review_official_responses,
 public.moderation_risk_flags,hoopcheck_deletion_private.retained_review_facts,
 hoopcheck_deletion_private.retained_womens_review_facts IN SHARE ROW EXCLUSIVE MODE;
 -- Pin the reviewed incoming FK inventory by exact child/parent/columns and actions;
 -- an additional, missing, or substituted relationship still refuses the batch.
 IF EXISTS (
  WITH expected(child,parent) AS (VALUES
   ('public.review_comments'::regclass,'public.reviews'::regclass),
   ('public.review_likes'::regclass,'public.reviews'::regclass),
   ('public.review_reports'::regclass,'public.reviews'::regclass),
   ('public.review_moderation_events'::regclass,'public.reviews'::regclass),
   ('public.review_official_responses'::regclass,'public.reviews'::regclass),
   ('hoopcheck_deletion_private.retained_review_facts'::regclass,'public.reviews'::regclass),
   ('hoopcheck_deletion_private.retained_womens_review_facts'::regclass,'public.womens_team_reviews'::regclass)
  ), actual AS (
   SELECT c.conrelid::regclass AS child,c.confrelid::regclass AS parent,
    c.convalidated AND c.confdeltype='c' AND c.confupdtype='a'
    AND c.conkey=ARRAY[(SELECT a.attnum FROM pg_attribute a WHERE a.attrelid=c.conrelid AND a.attname='review_id' AND NOT a.attisdropped)]
    AND c.confkey=ARRAY[(SELECT a.attnum FROM pg_attribute a WHERE a.attrelid=c.confrelid AND a.attname='id' AND NOT a.attisdropped)] AS exact
   FROM pg_constraint c WHERE c.contype='f'
   AND c.confrelid IN ('public.reviews'::regclass,'public.womens_team_reviews'::regclass)
  )
  SELECT 1 FROM expected e FULL JOIN actual a USING(child,parent)
  GROUP BY e.child,e.parent,a.child,a.parent
  HAVING e.child IS NULL OR a.child IS NULL OR count(*)<>1 OR bool_and(a.exact) IS DISTINCT FROM true
 )
 OR to_regclass('public.content_reports') IS NOT NULL
 THEN RAISE EXCEPTION 'Review retention dependency drift'; END IF;
 SELECT * INTO receipt FROM hoopcheck_deletion_private.review_retention_receipts WHERE request_id=p_request;
 IF FOUND THEN
  IF receipt.policy_version IS DISTINCT FROM ver OR EXISTS(SELECT 1 FROM public.reviews WHERE author_id=p_owner)
  OR EXISTS(SELECT 1 FROM public.womens_team_reviews WHERE author_id=p_owner)
  THEN RAISE EXCEPTION 'Review retention receipt inconsistent'; END IF;
  RETURN jsonb_build_object('ok',true,'retained_count',receipt.retained_count);
 END IF;
 SELECT player_verified IS TRUE INTO verified FROM public.profiles WHERE id=p_owner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Review owner unavailable'; END IF;
 -- Ineligible and unresolved records stop the entire batch. No deletion or
 -- partial retention is permitted. Moderation/history are not silently erased.
 IF EXISTS(SELECT 1 FROM public.reviews WHERE author_id=p_owner AND (status<>'approved' OR legal_review_required))
 OR EXISTS(SELECT 1 FROM public.womens_team_reviews WHERE author_id=p_owner AND status<>'approved')
 OR EXISTS(SELECT 1 FROM public.review_comments c JOIN public.reviews r ON r.id=c.review_id WHERE r.author_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.review_likes c JOIN public.reviews r ON r.id=c.review_id WHERE r.author_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.review_reports c JOIN public.reviews r ON r.id=c.review_id WHERE r.author_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.review_moderation_events c JOIN public.reviews r ON r.id=c.review_id WHERE r.author_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.review_official_responses c JOIN public.reviews r ON r.id=c.review_id WHERE r.author_id=p_owner)
 OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.retained_review_facts c JOIN public.reviews r ON r.id=c.review_id WHERE r.author_id=p_owner)
 OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.retained_womens_review_facts c JOIN public.womens_team_reviews r ON r.id=c.review_id WHERE r.author_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.moderation_risk_flags f WHERE f.content_type='review' AND
  (EXISTS(SELECT 1 FROM public.reviews r WHERE r.id=f.content_id AND r.author_id=p_owner)
   OR EXISTS(SELECT 1 FROM public.womens_team_reviews r WHERE r.id=f.content_id AND r.author_id=p_owner)))
 THEN RAISE EXCEPTION 'Review history requires separately approved disposition'; END IF;
 SELECT jsonb_build_array(p_request,p_owner,ver,verified,
  coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.reviews r WHERE author_id=p_owner),'[]'::jsonb),
  coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.womens_team_reviews r WHERE author_id=p_owner),'[]'::jsonb)) INTO scope;
 digest:=encode(sha256(convert_to(scope::text,'UTF8')),'hex');
 n:=jsonb_array_length(scope->4)+jsonb_array_length(scope->5);
 IF NOT p_apply THEN RETURN jsonb_build_object('scope_digest',digest,'eligible_count',n); END IF;
 SELECT * INTO approval FROM hoopcheck_deletion_private.review_retention_approvals WHERE request_id=p_request FOR UPDATE;
 IF NOT FOUND OR approval.policy_version IS DISTINCT FROM ver OR approval.scope_digest IS DISTINCT FROM digest
 OR NOT approval.legal_hold_cleared OR NOT approval.historical_linkage_cleared
 OR approval.retention_until<=(clock_timestamp() AT TIME ZONE 'UTC')::date
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Exact retention approval required' USING ERRCODE='42501'; END IF;
 -- Update in place (one contribution per existing row), rotate its identifier,
 -- strip free text, author and season; never copy a rating into a second row.
 FOR rec IN UPDATE public.reviews SET id=gen_random_uuid(),author_id=NULL,is_anonymous=true,title=NULL,
  body='Rating retained after account deletion.',player_season='Season not recorded',
  created_at=date_trunc('month',created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
  updated_at=date_trunc('month',created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
  WHERE author_id=p_owner RETURNING id
 LOOP
  INSERT INTO hoopcheck_deletion_private.retained_review_facts(review_id,reviewer_verified,retention_until,expiry_erase_authorized)
  VALUES(rec.id,verified,approval.retention_until,approval.expiry_erase_authorized);
 END LOOP;
 FOR rec IN UPDATE public.womens_team_reviews SET id=gen_random_uuid(),author_id=NULL,is_anonymous=true,title=NULL,
  body='Rating retained after account deletion.',
  created_at=date_trunc('month',created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
  WHERE author_id=p_owner RETURNING id
 LOOP
  INSERT INTO hoopcheck_deletion_private.retained_womens_review_facts(review_id,reviewer_verified,retention_until,expiry_erase_authorized)
  VALUES(rec.id,verified,approval.retention_until,approval.expiry_erase_authorized);
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.reviews WHERE author_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.womens_team_reviews WHERE author_id=p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Review retention not confirmed'; END IF;
 INSERT INTO hoopcheck_deletion_private.review_retention_receipts VALUES(p_request,ver,n);
 DELETE FROM hoopcheck_deletion_private.review_retention_approvals WHERE request_id=p_request;
 RETURN jsonb_build_object('ok',true,'retained_count',n);
END $r$;

COMMIT;
