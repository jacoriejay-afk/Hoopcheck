-- Isolated review-only submission queue. No legacy writes, public visibility,
-- moderation bypass, delivery, or new client grants.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regprocedure('private.fan_group_scoped_history_group(text,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Only isolated submission rehearsal permitted'; END IF;
END $guard$;
CREATE TABLE private.fan_group_scoped_submissions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE RESTRICT,
 author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('post','comment')),
 parent_post_id uuid,
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 2000 AND body=btrim(body)),
 status text NOT NULL DEFAULT 'pending' CHECK(status='pending'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(group_id,author_id,request_id),
 CHECK((kind='comment')=(parent_post_id IS NOT NULL)),
 -- Preserve the wire parent ID; bind it to exactly one typed source.
 -- Default legacy only for a comment without a scoped-parent reference.
 scoped_parent_id uuid,
 legacy_parent_id uuid GENERATED ALWAYS AS (CASE WHEN scoped_parent_id IS NULL THEN parent_post_id END) STORED,
 scoped_parent_kind text GENERATED ALWAYS AS (CASE WHEN scoped_parent_id IS NOT NULL THEN 'post'::text END) STORED,
 CHECK(scoped_parent_id IS NULL OR (parent_post_id IS NOT NULL AND scoped_parent_id=parent_post_id AND kind='comment')),
 UNIQUE(id,group_id,kind),
 FOREIGN KEY(legacy_parent_id,group_id) REFERENCES private.fan_group_scoped_post_map(legacy_id,group_id) ON DELETE CASCADE,
 FOREIGN KEY(scoped_parent_id,group_id,scoped_parent_kind) REFERENCES private.fan_group_scoped_submissions(id,group_id,kind) ON DELETE CASCADE
);
CREATE INDEX fan_group_scoped_submissions_legacy_parent_idx ON private.fan_group_scoped_submissions(legacy_parent_id,group_id) WHERE legacy_parent_id IS NOT NULL;
CREATE INDEX fan_group_scoped_submissions_scoped_parent_idx ON private.fan_group_scoped_submissions(scoped_parent_id,group_id) WHERE scoped_parent_id IS NOT NULL;
CREATE INDEX fan_group_scoped_submissions_actor_time_idx ON private.fan_group_scoped_submissions(group_id,author_id,created_at DESC);
ALTER TABLE private.fan_group_scoped_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_submissions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_submissions FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.fan_group_scoped_submit_text(p_directory text,p_club uuid,p_group uuid,p_kind text,p_parent uuid,p_request uuid,p_body text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); existing private.fan_group_scoped_submissions%ROWTYPE; normalized text; g uuid; source_kind text;
BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('post','comment') OR p_request IS NULL OR p_body IS NULL
 OR ((p_kind='comment')<>(p_parent IS NOT NULL)) OR char_length(p_body)>2000
 OR p_body !~ '[^[:space:]]' OR p_body ~ '[[:cntrl:]]'
 THEN RAISE EXCEPTION 'Invalid submission' USING ERRCODE='22023'; END IF;
 normalized:=btrim(p_body);
 -- Serialize membership changes and submissions on the exact group identity.
 -- Use the common actor fence as well; no legacy writer or public post is invoked.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=p_group AND migration_state IN ('mapped','new') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 IF p_kind='comment' THEN
  SELECT x.source_kind INTO STRICT source_kind FROM private.fan_group_scoped_comment_parent(g,p_parent,a,true) x;
 END IF;
 SELECT * INTO existing FROM private.fan_group_scoped_submissions WHERE group_id=g AND author_id=a AND request_id=p_request;
 IF FOUND THEN
  IF existing.kind IS DISTINCT FROM p_kind OR existing.parent_post_id IS DISTINCT FROM p_parent OR existing.body IS DISTINCT FROM normalized OR existing.scoped_parent_id IS DISTINCT FROM (CASE WHEN source_kind='scoped' THEN p_parent END) THEN RAISE EXCEPTION 'Request already used' USING ERRCODE='22023'; END IF;
 ELSE
  IF (SELECT count(*) FROM private.fan_group_scoped_submissions WHERE group_id=g AND author_id=a AND created_at>=clock_timestamp()-interval '1 hour')>=12
  THEN RAISE EXCEPTION 'Submission limit reached' USING ERRCODE='54000'; END IF;
  INSERT INTO private.fan_group_scoped_submissions(group_id,author_id,request_id,kind,parent_post_id,body,scoped_parent_id)
  VALUES(g,a,p_request,p_kind,p_parent,normalized,CASE WHEN source_kind='scoped' THEN p_parent END) RETURNING * INTO existing;
 END IF;
 IF private.fan_group_scoped_history_group(p_directory,p_club,p_group) IS DISTINCT FROM g THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'requestId',p_request,'submissionId',existing.id,'kind',p_kind,'status','pending','parentPostId',p_parent);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_submit_text(p_directory text,p_club uuid,p_group uuid,p_kind text,p_parent uuid,p_request uuid,p_body text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_submit_text($1,$2,$3,$4,$5,$6,$7)
$fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_submit_text(text,uuid,uuid,text,uuid,uuid,text),public.fan_group_scoped_submit_text(text,uuid,uuid,text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
