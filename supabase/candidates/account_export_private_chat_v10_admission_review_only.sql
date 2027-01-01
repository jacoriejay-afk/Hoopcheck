-- REVIEW ONLY. Install only after the V10 worker candidate and the separate
-- private-media lifecycle qualification. This stages a disabled admission lane.
-- No policy is enabled by this script.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_export_private.policy IN ACCESS EXCLUSIVE MODE;
DO $guard$
DECLARE fenced_test boolean:=false;
BEGIN
 IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NOT NULL
 OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NOT NULL THEN
  IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NULL
  OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NULL THEN
   RAISE EXCEPTION 'Private chat export Test fence incomplete';
  END IF;
  EXECUTE 'SELECT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state=''released'') AND NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>''sealed'')'
   INTO fenced_test;
 END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND scope_version='owned-records-v5-comment-checks'
   AND (enabled OR (NOT enabled AND fenced_test)))
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()')
   AND md5(prosrc)='92764299e9e4c8c5dce07060c5086826' AND prosecdef
   AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('public.account_export_job(text,uuid,bigint)')
   AND md5(prosrc)='822550b4020f83483bc780fe041bd401' AND NOT prosecdef
   AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.owner_action(text,uuid,bigint)')
   AND md5(prosrc)='81485c8022914260ed76c429b8cd5af1')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.account_records_v10_owned(text,uuid)')
   AND md5(prosrc)='5ffa94c3b30fdb94c222852abf2f70ee' AND NOT prosecdef
   AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.private_chat_v10_owned(text,uuid)')
   AND md5(prosrc)='6d177368b7785ac24bd2df683035ce95' AND NOT prosecdef
   AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'])
 OR to_regclass('hoopcheck_export_private.private_chat_v10_policy') IS NOT NULL
 THEN RAISE EXCEPTION 'Private chat export admission baseline changed'; END IF;
END $guard$;

CREATE TABLE hoopcheck_export_private.private_chat_v10_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_export_private.private_chat_v10_policy VALUES(true,false);
ALTER TABLE hoopcheck_export_private.private_chat_v10_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_export_private.private_chat_v10_policy FROM PUBLIC,anon,authenticated,service_role;

-- Worker already enforces the separately locked V10 gate and Test fence.

-- Legacy clients can only receive their original scope. Any changes made by
-- owner_action before a scope mismatch are rolled back with the exception.
CREATE OR REPLACE FUNCTION public.account_export_job(p_action text,p_job uuid,p_after bigint DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $legacy$
DECLARE result jsonb;
BEGIN
 result:=hoopcheck_export_private.owner_action(p_action,p_job,p_after);
 IF result->>'scope' IS DISTINCT FROM 'owned-records-v5-comment-checks'
 THEN RAISE EXCEPTION 'Compatible export client required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $legacy$;

CREATE FUNCTION public.account_export_job_v10(p_action text,p_job uuid,p_after bigint,p_supported_scope text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $v10$
DECLARE uid uuid; pol hoopcheck_export_private.policy%ROWTYPE;
 j hoopcheck_export_private.jobs%ROWTYPE; old_job uuid; v10_on boolean; page jsonb; last_ordinal bigint;
BEGIN
 IF p_supported_scope IS DISTINCT FROM 'owned-records-v10-private-chat'
 THEN RAISE EXCEPTION 'Compatible export client required' USING ERRCODE='42501'; END IF;
 IF p_job IS NULL OR p_after IS NULL OR p_after<0 OR p_action IS NULL OR p_action NOT IN ('request','status','cancel','download') OR (p_action<>'download' AND p_after<>0)
 THEN RAISE EXCEPTION 'Invalid export action'; END IF;
 uid:=hoopcheck_export_private.verified_owner();
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 IF pol.scope_version IS DISTINCT FROM 'owned-records-v5-comment-checks'
 THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 SELECT enabled INTO v10_on FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton FOR SHARE;
 IF NOT pol.enabled AND v10_on IS NOT TRUE
 THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,771));
 IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
 THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
 -- Clear expired owner jobs before checking the single-active-job constraint.
 FOR j IN SELECT * FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND state='ready' AND expires_at<=clock_timestamp() LOOP
  PERFORM hoopcheck_export_private.expire_job(j.id);
 END LOOP;
 -- Drain existing V5 jobs through their original implementation.
 SELECT id INTO old_job FROM hoopcheck_export_private.jobs WHERE owner_id=uid
 AND scope_version='owned-records-v5-comment-checks'
 AND ((p_action='request' AND (state='queued' OR (state='ready' AND expires_at>clock_timestamp())))
 OR (p_action<>'request' AND id=p_job)) LIMIT 1;
 IF FOUND THEN RETURN hoopcheck_export_private.owner_action(p_action,old_job,p_after); END IF;
 IF v10_on IS NOT TRUE THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE id=p_job AND owner_id=uid AND scope_version='owned-records-v10-private-chat' FOR UPDATE;
 IF NOT FOUND AND p_action='request' THEN
  SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND state IN ('queued','ready') FOR UPDATE;
  IF FOUND AND j.scope_version IS DISTINCT FROM 'owned-records-v10-private-chat'
  THEN RAISE EXCEPTION 'Finish the existing export first' USING ERRCODE='42501'; END IF;
  IF NOT FOUND THEN
   IF EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND created_at>clock_timestamp()-pol.request_interval)
   THEN RAISE EXCEPTION 'Export request unavailable' USING ERRCODE='42501'; END IF;
   INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state)
    VALUES(p_job,uid,'owned-records-v10-private-chat','queued') ON CONFLICT(id) DO NOTHING RETURNING * INTO j;
   IF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
   INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'queued');
  END IF;
 ELSIF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501';
 END IF;
 IF p_action='cancel' AND j.state IN ('queued','ready') THEN
  UPDATE hoopcheck_export_private.jobs SET state='cancelled',finished_at=clock_timestamp(),row_count=0 WHERE id=j.id RETURNING * INTO j;
  DELETE FROM hoopcheck_export_private.records WHERE job_id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'cancelled');
 END IF;
 IF p_action='download' THEN
  IF j.state<>'ready' OR j.expires_at<=clock_timestamp() OR p_after>j.row_count
  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',r.ordinal,'section',r.section,'data',r.payload) ORDER BY r.ordinal),'[]'::jsonb),max(r.ordinal)
  INTO page,last_ordinal FROM (SELECT ordinal,section,payload FROM hoopcheck_export_private.records WHERE job_id=j.id AND ordinal>p_after ORDER BY ordinal LIMIT 50) r;
  IF jsonb_array_length(page)<>least(50,j.row_count-p_after) OR (last_ordinal IS NOT NULL AND last_ordinal<>p_after+jsonb_array_length(page))
  THEN RAISE EXCEPTION 'Export integrity check failed'; END IF;
  IF j.expires_at<=clock_timestamp() OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_export_private.events WHERE job_id=j.id AND event='download') THEN
   INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'download');
  END IF;
  RETURN jsonb_build_object('id',j.id,'scope',j.scope_version,'complete',false,'rows',page,'next_after',CASE WHEN last_ordinal<j.row_count THEN last_ordinal ELSE NULL END,'row_count',j.row_count,'expires_at',j.expires_at);
 END IF;
 RETURN jsonb_build_object('id',j.id,'state',j.state,'scope',j.scope_version,'complete',false,'row_count',j.row_count,'expires_at',j.expires_at);
END $v10$;
REVOKE ALL ON FUNCTION public.account_export_job_v10(text,uuid,bigint,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.account_export_job_v10(text,uuid,bigint,text) TO authenticated;
COMMIT;
