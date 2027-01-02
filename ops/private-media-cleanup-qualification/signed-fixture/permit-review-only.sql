-- Review-only. Install through the pinned materializer, never as a migration.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NULL
 OR to_regprocedure('extensions.gen_random_bytes(integer)') IS NULL
 OR to_regprocedure('extensions.digest(bytea,text)') IS NULL
 OR to_regnamespace('hc_fixture_private') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=to_regclass('hoopcheck_private_group.media')
  AND attname='object_version' AND atttypid='text'::regtype AND NOT attisdropped)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND NOT media_enabled)
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=to_regclass('storage.objects')
  AND attname='user_metadata' AND atttypid='jsonb'::regtype AND NOT attisdropped)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='storage.objects'::regclass AND relrowsecurity)
 OR to_regprocedure('public.hc_private_fixture_begin(uuid,uuid,text)') IS NOT NULL
 OR to_regprocedure('public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text)') IS NOT NULL
 OR to_regprocedure('public.hc_private_fixture_upload_ok(text,text,text)') IS NOT NULL
 OR to_regprocedure('public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)') IS NOT NULL
 OR to_regprocedure('public.hc_private_fixture_upload_ticket(uuid,uuid,integer)') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact isolated, disabled media baseline required'; END IF;
END $guard$;
LOCK TABLE storage.objects IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoopcheck_private_group.media_switch IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoop_dm_private.config IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA hc_fixture_private;
REVOKE ALL ON SCHEMA hc_fixture_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hc_fixture_private.installation(
 singleton boolean PRIMARY KEY CHECK(singleton), original_gate text NOT NULL,
 signing_key bytea DEFAULT extensions.gen_random_bytes(32), installed_gate text, original_dm_gate text NOT NULL, installed_dm_gate text, insert_gate text, capture_trigger text, hooks jsonb, auth_trigger text, auth_token_trigger text, policies jsonb, functions jsonb, removed boolean NOT NULL DEFAULT false
);
CREATE TABLE hc_fixture_private.runs(
 run_id uuid PRIMARY KEY, fence uuid NOT NULL UNIQUE, owner_id uuid NOT NULL UNIQUE,
 peer_id uuid NOT NULL UNIQUE, session_id uuid NOT NULL, revision text NOT NULL,
 github_run text NOT NULL, ids jsonb NOT NULL, expires_at timestamptz NOT NULL,
 phase text NOT NULL CHECK(phase IN ('prepared','active','sealed','rollback','retired')),
 started boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX hc_fixture_one_run ON hc_fixture_private.runs ((true));
CREATE TABLE hc_fixture_private.slots(
 run_id uuid NOT NULL REFERENCES hc_fixture_private.runs(run_id),
 slot integer NOT NULL CHECK(slot BETWEEN 1 AND 4), bucket text NOT NULL,
 path text NOT NULL, kind text NOT NULL CHECK(kind IN ('linked','orphan')),
 object_id uuid, version text, state text NOT NULL
 CHECK(state IN ('pending','uploaded','verified','deleting','absent')),
 PRIMARY KEY(run_id,slot), UNIQUE(run_id,bucket,path)
);
ALTER TABLE hc_fixture_private.installation ENABLE ROW LEVEL SECURITY;
ALTER TABLE hc_fixture_private.runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE hc_fixture_private.slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hc_fixture_private FROM PUBLIC,anon,authenticated,service_role;
DO $policy$
DECLARE expr text;
BEGIN
 SELECT pg_get_expr(polwithcheck,polrelid) INTO expr FROM pg_policy
 WHERE polrelid='storage.objects'::regclass AND polname='private_group_media_upload_gate'
 AND polcmd='a' AND NOT polpermissive AND polqual IS NULL
 AND polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')];
 IF expr IS DISTINCT FROM
  '((bucket_id <> ''hoopchat-group-private''::text) OR hoopchat_may_upload_private_group_media(name, owner_id))'
 THEN RAISE EXCEPTION 'Private group upload policy drift'; END IF;
 IF EXISTS(SELECT FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname='hc_fixture_exact_insert')
 THEN RAISE EXCEPTION 'Fixture policy already exists'; END IF;
 INSERT INTO hc_fixture_private.installation(singleton,original_gate,original_dm_gate)
 SELECT true,expr,pg_get_expr(polwithcheck,polrelid) FROM pg_policy
 WHERE polrelid='storage.objects'::regclass AND polname='hoop_dm_media_emergency_hold'
 AND polcmd='*' AND NOT polpermissive
 AND polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='anon'),(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
 AND pg_get_expr(polqual,polrelid)='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)'
 AND pg_get_expr(polwithcheck,polrelid)='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)';
 IF NOT FOUND THEN RAISE EXCEPTION 'Private DM hold policy drift'; END IF;
END $policy$;

CREATE FUNCTION hc_fixture_private.lock_run() RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Unsupported isolation'; END IF;
 PERFORM pg_advisory_xact_lock(781240,92);
END $f$;
-- All relevant writers take the shared side before reading permit state.
-- Admission takes the exclusive side and rechecks after in-flight writers drain.
CREATE FUNCTION hc_fixture_private.lock_writer() RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Unsupported fixture writer isolation'; END IF;
 PERFORM pg_advisory_xact_lock_shared(781240,92);
END $f$;
CREATE FUNCTION hc_fixture_private.baseline() RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id AND NOT enabled)
 AND EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND NOT media_enabled)
$f$;
CREATE FUNCTION hc_fixture_private.identities(r hc_fixture_private.runs) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT r.owner_id<>r.peer_id
 AND EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id
  WHERE u.id=r.owner_id AND u.email='hc-private-media-'||r.run_id::text||'@example.test'
  AND u.raw_app_meta_data->>'hc_fixture_run'=r.run_id::text
  AND u.raw_app_meta_data->>'hc_fixture_fence'=r.fence::text
  AND u.role='authenticated' AND coalesce(u.is_anonymous,false)=false AND u.deleted_at IS NULL
  AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
  AND u.raw_app_meta_data->>'hc_fixture_role'='owner'
  AND u.email_confirmed_at IS NOT NULL AND u.created_at>clock_timestamp()-interval '1 hour'
  AND p.is_adult IS TRUE AND p.moderation_status='normal')
 AND EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id
  WHERE u.id=r.peer_id AND u.email='hc-private-media-peer-'||r.run_id::text||'@example.test'
  AND u.raw_app_meta_data->>'hc_fixture_run'=r.run_id::text
  AND u.raw_app_meta_data->>'hc_fixture_fence'=r.fence::text
  AND u.role='authenticated' AND coalesce(u.is_anonymous,false)=false AND u.deleted_at IS NULL
  AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
  AND u.raw_app_meta_data->>'hc_fixture_role'='peer'
  AND u.email_confirmed_at IS NOT NULL AND u.created_at>clock_timestamp()-interval '1 hour'
  AND p.is_adult IS TRUE AND p.moderation_status='normal')
 AND EXISTS(SELECT FROM auth.sessions s WHERE s.id=r.session_id AND s.user_id=r.owner_id)
$f$;
CREATE FUNCTION hc_fixture_private.signed(r hc_fixture_private.runs) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.uid()=r.owner_id AND auth.jwt()->>'role'='authenticated'
 AND auth.jwt()->>'aal'='aal2' AND auth.jwt()->>'session_id'=r.session_id::text
 AND public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND hc_fixture_private.identities(r),false)
$f$;
-- The Storage final write may have no caller claims and its effective role
-- depends on the provider configuration. Bind each upload to a MAC issued
-- only to the genuine signed AAL2 caller. No provider role is trusted here.
CREATE FUNCTION hc_fixture_private.live_upload_session(r hc_fixture_private.runs) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(hc_fixture_private.identities(r)
  AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id IN (r.owner_id,r.peer_id))
  AND EXISTS(SELECT FROM auth.sessions s JOIN auth.mfa_factors f ON f.id=s.factor_id AND f.user_id=s.user_id
   JOIN auth.mfa_amr_claims a ON a.session_id=s.id
   WHERE s.id=r.session_id AND s.user_id=r.owner_id AND s.aal::text='aal2'
    AND s.oauth_client_id IS NULL AND (s.not_after IS NULL OR s.not_after>clock_timestamp())
    AND f.status::text='verified' AND f.factor_type::text='totp' AND a.authentication_method::text='totp'),false)
$f$;
CREATE FUNCTION hc_fixture_private.upload_ticket(r hc_fixture_private.runs,s hc_fixture_private.slots) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT encode(extensions.hmac(convert_to(jsonb_build_object(
  'purpose','hoopcheck-private-media-upload-v1','run',r.run_id,'fence',r.fence,
  'owner',r.owner_id,'session',r.session_id,'revision',r.revision,'githubRun',r.github_run,
  'expires',extract(epoch FROM r.expires_at),'slot',s.slot,'bucket',s.bucket,'path',s.path
 )::text,'UTF8'),i.signing_key,'sha256'),'hex')
 FROM hc_fixture_private.installation i WHERE i.singleton AND NOT i.removed AND i.signing_key IS NOT NULL
  AND s.run_id=r.run_id
$f$;
CREATE FUNCTION hc_fixture_private.ticket_ok(r hc_fixture_private.runs,s hc_fixture_private.slots,m jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(hc_fixture_private.live_upload_session(r)
  AND jsonb_typeof(m)='object' AND m ? 'hc_fixture_ticket'
  AND (m-'hc_fixture_ticket')='{}'::jsonb
  AND (m->>'hc_fixture_ticket') ~ '^[a-f0-9]{64}$'
  AND extensions.digest(convert_to(m->>'hc_fixture_ticket','UTF8'),'sha256')=
   extensions.digest(convert_to(hc_fixture_private.upload_ticket(r,s),'UTF8'),'sha256'),false)
$f$;
-- This is the only public mint. The signature is scoped to one exact slot and
-- expires with the run. It is consumed by the fenced upload transaction.
CREATE FUNCTION public.hc_private_fixture_upload_ticket(p_run uuid,p_fence uuid,p_slot integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hc_fixture_private.runs; s hc_fixture_private.slots;
BEGIN
 PERFORM hc_fixture_private.lock_writer();
 SELECT * INTO STRICT r FROM hc_fixture_private.runs WHERE run_id=p_run AND fence=p_fence FOR SHARE;
 SELECT * INTO STRICT s FROM hc_fixture_private.slots WHERE run_id=p_run AND slot=p_slot FOR SHARE;
 IF r.phase<>'active' OR r.expires_at<=clock_timestamp() OR s.state<>'pending'
  OR NOT hc_fixture_private.signed(r) OR NOT hc_fixture_private.live_upload_session(r)
  OR NOT hc_fixture_private.baseline()
 THEN RAISE EXCEPTION 'Exact signed upload session required'; END IF;
 RETURN hc_fixture_private.upload_ticket(r,s);
END $f$;
REVOKE ALL ON FUNCTION public.hc_private_fixture_upload_ticket(uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_private_fixture_upload_ticket(uuid,uuid,integer) TO authenticated;
DO $ticket_acl$
BEGIN
 IF has_function_privilege('service_role','public.hc_private_fixture_upload_ticket(uuid,uuid,integer)','EXECUTE')
 OR has_function_privilege('anon','public.hc_private_fixture_upload_ticket(uuid,uuid,integer)','EXECUTE')
 THEN RAISE EXCEPTION 'Upload ticket mint must be restricted to authenticated callers'; END IF;
END $ticket_acl$;
CREATE FUNCTION hc_fixture_private.clean_context(r hc_fixture_private.runs) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT NOT EXISTS(SELECT FROM hoop_dm_private.conversations c
  WHERE c.participant_a_id IN (r.owner_id,r.peer_id) OR c.participant_b_id IN (r.owner_id,r.peer_id))
 AND NOT EXISTS(SELECT FROM hoopcheck_private_group.groups g WHERE g.creator_id IN (r.owner_id,r.peer_id))
 AND NOT EXISTS(SELECT FROM hoopcheck_private_group.members m WHERE m.user_id IN (r.owner_id,r.peer_id))
 AND NOT EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id IN ('hoop-dm-media','hoopchat-group-private')
  AND (o.owner_id IN (r.owner_id::text,r.peer_id::text)
   OR split_part(o.name,'/',2)=r.owner_id::text OR split_part(o.name,'/',1)=r.owner_id::text))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE b.blocker_id IN (r.owner_id,r.peer_id)
  OR b.blocked_id IN (r.owner_id,r.peer_id))
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id IN (r.owner_id,r.peer_id)
  AND d.status IN ('pending','processing','failed','completed'))
$f$;
-- Sign the complete immutable binding, including the four derived paths and
-- expiry, with an installation-local key that never leaves the private schema.
CREATE FUNCTION hc_fixture_private.signature(p_run uuid) RETURNS text
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT encode(extensions.hmac(convert_to(jsonb_build_object(
  'binding',r.ids,'expires',extract(epoch FROM r.expires_at),
  'slots',(SELECT jsonb_agg(jsonb_build_object('slot',s.slot,'bucket',s.bucket,'path',s.path,
    'kind',s.kind) ORDER BY s.slot) FROM hc_fixture_private.slots s WHERE s.run_id=r.run_id)
 )::text,'UTF8'),i.signing_key,'sha256'),'hex')
 FROM hc_fixture_private.runs r CROSS JOIN hc_fixture_private.installation i
 WHERE r.run_id=p_run AND i.singleton AND NOT i.removed AND i.signing_key IS NOT NULL
$f$;
-- Operator-only. All identifiers are generated before approval and bound once.
CREATE FUNCTION hc_fixture_private.prepare(b jsonb) RETURNS text
LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE r hc_fixture_private.runs; k text; v text; seen uuid[]:=ARRAY[]::uuid[]; n integer;
BEGIN
 IF current_user<>'postgres' OR NOT hc_fixture_private.baseline()
 OR EXISTS(SELECT FROM hc_fixture_private.installation WHERE removed) THEN RAISE EXCEPTION 'Protected operator required'; END IF;
 PERFORM hc_fixture_private.lock_run();
 IF jsonb_typeof(b)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(b))<>16
 OR NOT (b ?& ARRAY['run','fence','owner','peer','session','revision','githubRun','conversation',
 'dmMessage','dmLink','dmOrphan','group','groupMessage','groupLink','groupOrphan','scope'])
 OR b->>'scope' IS DISTINCT FROM 'private-media-four-v1' OR b->>'revision' !~ '^[a-f0-9]{40}$'
 OR b->>'githubRun' !~ '^[1-9][0-9]{0,19}$'
 THEN RAISE EXCEPTION 'Invalid fixture binding'; END IF;
 FOREACH k IN ARRAY ARRAY['run','fence','owner','peer','session','conversation','dmMessage','dmLink',
 'dmOrphan','group','groupMessage','groupLink','groupOrphan'] LOOP
  v:=b->>k;
  IF v IS NULL OR v !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' OR v::uuid=ANY(seen)
  THEN RAISE EXCEPTION 'Invalid or duplicate fixture identity'; END IF;
  seen:=array_append(seen,v::uuid);
 END LOOP;
 r.run_id:=(b->>'run')::uuid;r.fence:=(b->>'fence')::uuid;r.owner_id:=(b->>'owner')::uuid;
 r.peer_id:=(b->>'peer')::uuid;r.session_id:=(b->>'session')::uuid;
 r.revision:=b->>'revision';r.github_run:=b->>'githubRun';r.ids:=b;
 IF NOT EXISTS(SELECT FROM hc_fixture_private.accounts a WHERE a.run_id=r.run_id AND a.fence=r.fence
  AND a.revision=r.revision AND a.github_run=r.github_run AND a.owner_id=r.owner_id
  AND a.peer_id=r.peer_id AND a.state='reserved' AND a.expires_at>clock_timestamp())
 OR NOT hc_fixture_private.identities(r) OR NOT hc_fixture_private.clean_context(r)
 THEN RAISE EXCEPTION 'Fresh marked synthetic identities required'; END IF;
 INSERT INTO hc_fixture_private.runs VALUES(r.run_id,r.fence,r.owner_id,r.peer_id,r.session_id,
  r.revision,r.github_run,b,clock_timestamp()+interval '10 minutes','prepared',false);
 INSERT INTO hc_fixture_private.slots(run_id,slot,bucket,path,kind,state) VALUES
 (r.run_id,1,'hoop-dm-media',concat_ws('/',b->>'conversation',r.owner_id,b->>'dmLink','photo.jpg'),'linked','pending'),
 (r.run_id,2,'hoop-dm-media',concat_ws('/',b->>'conversation',r.owner_id,b->>'dmOrphan','photo.jpg'),'orphan','pending'),
 (r.run_id,3,'hoopchat-group-private',r.owner_id::text||'/'||(b->>'groupLink')||'.jpg','linked','pending'),
 (r.run_id,4,'hoopchat-group-private',r.owner_id::text||'/'||(b->>'groupOrphan')||'.jpg','orphan','pending');
 RETURN hc_fixture_private.signature(r.run_id);
END $f$;
CREATE FUNCTION hc_fixture_private.upload_ok(b text,p text,o text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hc_fixture_private.runs r JOIN hc_fixture_private.slots s USING(run_id)
 WHERE r.phase='active' AND r.expires_at>clock_timestamp() AND o=r.owner_id::text
 AND s.bucket=b AND s.path=p AND s.state='pending'
 AND hc_fixture_private.baseline() AND hc_fixture_private.signed(r))
$f$;
CREATE FUNCTION public.hc_private_fixture_upload_ok(b text,p text,o text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(hc_fixture_private.upload_ok(b,p,o),false)
$f$;
REVOKE ALL ON FUNCTION public.hc_private_fixture_upload_ok(text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_private_fixture_upload_ok(text,text,text) TO authenticated,anon;
-- The exception applies only to the four pending paths and the bound signed session.
ALTER POLICY private_group_media_upload_gate ON storage.objects
 WITH CHECK ((bucket_id <> 'hoopchat-group-private'::text OR public.hoopchat_may_upload_private_group_media(name,owner_id))
  OR public.hc_private_fixture_upload_ok(bucket_id,name,owner_id));
-- Preserve the DM hold's read/delete predicate. Only its insert check
-- admits the exact signed paths, and all other restrictive policies still apply.
ALTER POLICY hoop_dm_media_emergency_hold ON storage.objects
 WITH CHECK ((bucket_id IS DISTINCT FROM 'hoop-dm-media'::text)
  OR public.hc_private_fixture_upload_ok(bucket_id,name,owner_id));
CREATE POLICY hc_fixture_exact_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (public.hc_private_fixture_upload_ok(bucket_id,name,owner_id));
UPDATE hc_fixture_private.installation SET installed_dm_gate=
 (SELECT pg_get_expr(polwithcheck,polrelid) FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='hoop_dm_media_emergency_hold');
UPDATE hc_fixture_private.installation SET installed_gate=
 (SELECT pg_get_expr(polwithcheck,polrelid) FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='private_group_media_upload_gate');

-- Fence every catalog mutation belonging to the synthetic owner. A deletion
-- is allowed only after an exact durable intent in the fixture or #2071 journal.
CREATE FUNCTION hc_fixture_private.capture_upload() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hc_fixture_private.runs; s hc_fixture_private.slots; allowed boolean:=false;
 old_j jsonb; new_j jsonb;
BEGIN
 IF TG_OP<>'INSERT' THEN old_j:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN new_j:=to_jsonb(NEW); END IF;
 IF coalesce(old_j->>'bucket_id',new_j->>'bucket_id','') NOT IN ('hoop-dm-media','hoopchat-group-private')
 AND coalesce(new_j->>'bucket_id','') NOT IN ('hoop-dm-media','hoopchat-group-private') THEN RETURN NULL; END IF;
 PERFORM hc_fixture_private.lock_writer();
 IF NOT EXISTS(SELECT FROM hc_fixture_private.runs x WHERE
  x.owner_id::text IN (old_j->>'owner_id',new_j->>'owner_id')
  OR EXISTS(SELECT FROM hc_fixture_private.slots y WHERE y.run_id=x.run_id AND
    ((y.bucket=old_j->>'bucket_id' AND y.path=old_j->>'name')
    OR (y.bucket=new_j->>'bucket_id' AND y.path=new_j->>'name')))) THEN RETURN NULL; END IF;
 SELECT * INTO STRICT r FROM hc_fixture_private.runs x WHERE
  x.owner_id::text IN (old_j->>'owner_id',new_j->>'owner_id')
  OR EXISTS(SELECT FROM hc_fixture_private.slots y WHERE y.run_id=x.run_id AND
    ((y.bucket=old_j->>'bucket_id' AND y.path=old_j->>'name')
    OR (y.bucket=new_j->>'bucket_id' AND y.path=new_j->>'name'))) FOR UPDATE;
 IF TG_OP='DELETE' THEN
  SELECT * INTO s FROM hc_fixture_private.slots WHERE run_id=r.run_id AND bucket=OLD.bucket_id AND path=OLD.name
   AND object_id=OLD.id AND version=OLD.version AND OLD.owner_id=r.owner_id::text;
  IF FOUND THEN
   allowed:=r.phase='rollback' AND s.state='deleting';
   IF NOT allowed AND r.phase='sealed' AND to_regclass('hc_media_qual_private.objects') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.objects o JOIN hc_media_qual_private.permit p USING(run_id)
     WHERE p.run_id=$1 AND p.fence=$2 AND p.owner_id=$3 AND p.revision=$4 AND p.github_run=$5
      AND p.phase=''active'' AND p.expires_at>clock_timestamp() AND o.bucket=$6 AND o.path=$7
      AND o.id=$8 AND o.version=$9 AND o.state=''deleting'')'
    INTO allowed USING r.run_id,r.fence,r.owner_id,r.revision,r.github_run,s.bucket,s.path,s.object_id,s.version;
   END IF;
  END IF;
  IF NOT coalesce(allowed,false) THEN RAISE EXCEPTION 'Exact protected deletion intent required'; END IF;
  RETURN NULL;
 END IF;
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Fixture object is immutable'; END IF;
 SELECT * INTO s FROM hc_fixture_private.slots WHERE run_id=r.run_id AND bucket=NEW.bucket_id AND path=NEW.name;
 IF NOT FOUND OR r.phase<>'active' OR r.expires_at<=clock_timestamp() OR s.state<>'pending'
 OR NEW.owner_id IS DISTINCT FROM r.owner_id::text OR NOT hc_fixture_private.ticket_ok(r,s,NEW.user_metadata)
 OR NOT hc_fixture_private.baseline() OR NEW.id IS NULL OR NEW.version IS NULL
 OR (length(NEW.version)>256 OR NEW.version !~ '^[A-Za-z0-9._:-]+$') OR NEW.archived_at IS NOT NULL
 OR NEW.is_delete_marker IS DISTINCT FROM false OR NEW.is_versioned IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Exact signed fixture upload required'; END IF;
 IF NEW.metadata->>'mimetype' IS DISTINCT FROM 'image/jpeg' OR NEW.metadata->>'size' IS DISTINCT FROM '633' THEN RETURN NULL; END IF;
 UPDATE hc_fixture_private.slots SET object_id=NEW.id,version=NEW.version,state='uploaded'
 WHERE run_id=r.run_id AND slot=s.slot;
 RETURN NULL;
END $f$;
-- Storage can INSERT a provisional row in a transaction that is rolled back
-- solely to check RLS. Fence writers immediately, but validate and capture
-- final object metadata only at commit. A rolled-back probe never consumes a slot.
CREATE FUNCTION hc_fixture_private.fence_upload() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hc_fixture_private.runs; s hc_fixture_private.slots;
BEGIN
 IF NEW.bucket_id NOT IN ('hoop-dm-media','hoopchat-group-private') THEN RETURN NULL; END IF;
 PERFORM hc_fixture_private.lock_writer();
 IF NOT EXISTS(SELECT FROM hc_fixture_private.runs x WHERE x.owner_id::text=NEW.owner_id
  OR EXISTS(SELECT FROM hc_fixture_private.slots y WHERE y.run_id=x.run_id
   AND y.bucket=NEW.bucket_id AND y.path=NEW.name)) THEN RETURN NULL; END IF;
 SELECT * INTO STRICT r FROM hc_fixture_private.runs x WHERE x.owner_id::text=NEW.owner_id
  OR EXISTS(SELECT FROM hc_fixture_private.slots y WHERE y.run_id=x.run_id
   AND y.bucket=NEW.bucket_id AND y.path=NEW.name) FOR UPDATE;
 SELECT * INTO s FROM hc_fixture_private.slots WHERE run_id=r.run_id
  AND bucket=NEW.bucket_id AND path=NEW.name;
 IF NOT FOUND OR r.phase<>'active' OR r.expires_at<=clock_timestamp() OR s.state<>'pending'
 OR NEW.owner_id IS DISTINCT FROM r.owner_id::text
 OR NOT hc_fixture_private.ticket_ok(r,s,NEW.user_metadata) OR NOT hc_fixture_private.baseline()
 THEN RAISE EXCEPTION 'Exact signed fixture upload required'; END IF;
 RETURN NULL;
END $f$;
CREATE TRIGGER hc_fixture_a_insert_fence AFTER INSERT ON storage.objects
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.fence_upload();
CREATE TRIGGER hc_fixture_capture AFTER INSERT OR UPDATE OR DELETE ON storage.objects
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.capture_upload();
CREATE FUNCTION hc_fixture_private.commit_upload() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.bucket_id NOT IN ('hoop-dm-media','hoopchat-group-private') THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM hc_fixture_private.runs r WHERE r.owner_id::text=NEW.owner_id
  OR EXISTS(SELECT FROM hc_fixture_private.slots s WHERE s.run_id=r.run_id AND s.bucket=NEW.bucket_id AND s.path=NEW.name))
 AND NOT EXISTS(SELECT FROM hc_fixture_private.slots s JOIN storage.objects o
   ON o.id=s.object_id AND o.version=s.version AND o.bucket_id=s.bucket AND o.name=s.path
   WHERE s.bucket=NEW.bucket_id AND s.path=NEW.name AND s.object_id=NEW.id AND s.version=NEW.version
    AND s.state IN ('uploaded','verified','deleting','absent')) THEN
  RAISE EXCEPTION 'Durable fixture insert lacks exact capture'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER hc_fixture_commit AFTER INSERT ON storage.objects
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.commit_upload();

-- Freeze only the bound synthetic relationship graph. Other accounts and
-- unrelated records continue through their existing policies.
CREATE FUNCTION hc_fixture_private.guard_context() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a jsonb; b jsonb; r hc_fixture_private.runs; j jsonb; s hc_fixture_private.slots;
 related boolean; exact_row boolean:=false; t text:=TG_TABLE_SCHEMA||'.'||TG_TABLE_NAME;
BEGIN
 IF TG_OP<>'INSERT' THEN a:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN b:=to_jsonb(NEW); END IF;
 PERFORM hc_fixture_private.lock_writer();
 FOR r IN SELECT * FROM hc_fixture_private.runs LOOP
  j:=r.ids;
  related:=coalesce(
   (a->>'id' IN (j->>'conversation',j->>'dmMessage',j->>'dmLink',j->>'group',j->>'groupMessage',j->>'groupLink')
    OR b->>'id' IN (j->>'conversation',j->>'dmMessage',j->>'dmLink',j->>'group',j->>'groupMessage',j->>'groupLink'))
   OR (a->>'conversation_id'=j->>'conversation' OR b->>'conversation_id'=j->>'conversation'
    OR a->>'group_id'=j->>'group' OR b->>'group_id'=j->>'group')
   OR (r.owner_id::text IN (a->>'participant_a_id',a->>'participant_b_id',a->>'sender_id',a->>'owner_id',a->>'creator_id',a->>'user_id',
     b->>'participant_a_id',b->>'participant_b_id',b->>'sender_id',b->>'owner_id',b->>'creator_id',b->>'user_id'))
   OR (r.peer_id::text IN (a->>'participant_a_id',a->>'participant_b_id',a->>'sender_id',a->>'owner_id',a->>'creator_id',a->>'user_id',
     b->>'participant_a_id',b->>'participant_b_id',b->>'sender_id',b->>'owner_id',b->>'creator_id',b->>'user_id')),false);
  IF NOT related THEN CONTINUE; END IF;
  IF TG_OP='INSERT' AND r.phase='prepared' AND hc_fixture_private.signed(r) THEN
   exact_row:=CASE t
    WHEN 'hoop_dm_private.conversations' THEN b->>'id'=j->>'conversation' AND b->>'started_by'=r.owner_id::text
     AND b->>'participant_a_id'=least(r.owner_id,r.peer_id)::text AND b->>'participant_b_id'=greatest(r.owner_id,r.peer_id)::text
    WHEN 'hoop_dm_private.messages' THEN b->>'id'=j->>'dmMessage' AND b->>'conversation_id'=j->>'conversation'
     AND b->>'sender_id'=r.owner_id::text AND b->>'body'=''
    WHEN 'hoop_dm_private.message_attachments' THEN b->>'id'=j->>'dmLink' AND b->>'message_id'=j->>'dmMessage'
     AND b->>'conversation_id'=j->>'conversation' AND b->>'sender_id'=r.owner_id::text
    WHEN 'hoopcheck_private_group.groups' THEN b->>'id'=j->>'group' AND b->>'creator_id'=r.owner_id::text
    WHEN 'hoopcheck_private_group.members' THEN b->>'group_id'=j->>'group' AND b->>'user_id'=r.owner_id::text AND b->>'role'='owner'
    WHEN 'hoopcheck_private_group.messages' THEN b->>'id'=j->>'groupMessage' AND b->>'group_id'=j->>'group'
     AND b->>'sender_id'=r.owner_id::text
    WHEN 'hoopcheck_private_group.media' THEN b->>'id'=j->>'groupLink' AND b->>'group_id'=j->>'group'
     AND b->>'message_id'=j->>'groupMessage' AND b->>'owner_id'=r.owner_id::text
    ELSE false END;
   IF coalesce(exact_row,false) THEN CONTINUE; END IF;
  ELSIF TG_OP='UPDATE' AND r.phase='active' AND t='hoopcheck_private_group.media'
   AND a->>'id'=j->>'groupLink' AND a->>'state'='pending' AND b->>'state'='approved'
   AND (a-ARRAY['state','object_id','object_version','sha256'])=(b-ARRAY['state','object_id','object_version','sha256']) THEN
   SELECT * INTO s FROM hc_fixture_private.slots WHERE run_id=r.run_id AND slot=3 AND state='verified';
   IF FOUND AND b->>'object_id'=s.object_id::text AND b->>'object_version'=s.version
    AND b->>'sha256'='d7b1230106239b464ccf7038d6b5a1142d9caaebbbc6b05db66fae80ee1c96e7'
    AND NOT EXISTS(SELECT FROM hc_fixture_private.slots WHERE run_id=r.run_id AND state<>'verified')
   THEN CONTINUE; END IF;
  ELSIF TG_OP='DELETE' AND r.phase='rollback' THEN
   exact_row:=CASE t
    WHEN 'hoop_dm_private.conversations' THEN a->>'id'=j->>'conversation'
    WHEN 'hoop_dm_private.messages' THEN a->>'id'=j->>'dmMessage'
    WHEN 'hoop_dm_private.message_attachments' THEN a->>'id'=j->>'dmLink'
    WHEN 'hoopcheck_private_group.groups' THEN a->>'id'=j->>'group'
    WHEN 'hoopcheck_private_group.members' THEN a->>'group_id'=j->>'group' AND a->>'user_id'=r.owner_id::text
    WHEN 'hoopcheck_private_group.messages' THEN a->>'id'=j->>'groupMessage'
    WHEN 'hoopcheck_private_group.media' THEN a->>'id'=j->>'groupLink'
    ELSE false END;
   IF coalesce(exact_row,false) THEN CONTINUE; END IF;
  END IF;
  RAISE EXCEPTION 'Synthetic fixture relationship is frozen';
 END LOOP;
 RETURN NULL;
END $f$;
CREATE TRIGGER hc_fixture_dm_conversation AFTER INSERT OR UPDATE OR DELETE ON hoop_dm_private.conversations
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_context();
CREATE TRIGGER hc_fixture_dm_message AFTER INSERT OR UPDATE OR DELETE ON hoop_dm_private.messages
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_context();
CREATE TRIGGER hc_fixture_dm_attachment AFTER INSERT OR UPDATE OR DELETE ON hoop_dm_private.message_attachments
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_context();
CREATE TRIGGER hc_fixture_group AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.groups
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_context();
CREATE TRIGGER hc_fixture_member AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.members
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_context();
CREATE TRIGGER hc_fixture_group_message AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.messages
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_context();
CREATE TRIGGER hc_fixture_group_media AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.media
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_context();

CREATE FUNCTION public.hc_private_fixture_begin(p_run uuid,p_fence uuid,p_signature text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hc_fixture_private.runs; b jsonb; a uuid; peer uuid;
BEGIN
 PERFORM hc_fixture_private.lock_run();
 SELECT * INTO r FROM hc_fixture_private.runs WHERE run_id=p_run AND fence=p_fence FOR UPDATE;
 IF NOT FOUND OR r.phase<>'prepared' OR r.expires_at<=clock_timestamp()
 OR p_signature IS NULL OR p_signature !~ '^[a-f0-9]{64}$'
 OR p_signature IS DISTINCT FROM hc_fixture_private.signature(p_run)
 OR NOT hc_fixture_private.signed(r) OR NOT hc_fixture_private.baseline()
 OR NOT hc_fixture_private.clean_context(r) THEN RAISE EXCEPTION 'Signed one-use fixture unavailable'; END IF;
 b:=r.ids;a:=r.owner_id;peer:=r.peer_id;
 INSERT INTO hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by,status,request_accepted_at)
 VALUES((b->>'conversation')::uuid,least(a,peer),greatest(a,peer),a,'accepted',clock_timestamp());
 INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body)
 VALUES((b->>'dmMessage')::uuid,(b->>'conversation')::uuid,a,'');
 INSERT INTO hoop_dm_private.message_attachments(id,message_id,conversation_id,sender_id,kind,storage_path,size_bytes)
 SELECT (b->>'dmLink')::uuid,(b->>'dmMessage')::uuid,(b->>'conversation')::uuid,a,'photo',path,633
 FROM hc_fixture_private.slots WHERE run_id=p_run AND slot=1;
 INSERT INTO hoopcheck_private_group.groups(id,name,creator_id) VALUES((b->>'group')::uuid,'Synthetic private-media fixture',a);
 INSERT INTO hoopcheck_private_group.members(group_id,user_id,role) VALUES((b->>'group')::uuid,a,'owner');
 INSERT INTO hoopcheck_private_group.messages(group_id,id,sender_id,body)
 VALUES((b->>'group')::uuid,(b->>'groupMessage')::uuid,a,'Synthetic private-media fixture');
 INSERT INTO hoopcheck_private_group.media(id,group_id,message_id,owner_id,path,mime,bytes)
 SELECT (b->>'groupLink')::uuid,(b->>'group')::uuid,(b->>'groupMessage')::uuid,a,path,'image/jpeg',633
 FROM hc_fixture_private.slots WHERE run_id=p_run AND slot=3;
 UPDATE hc_fixture_private.runs SET phase='active',started=true WHERE run_id=p_run;
 RETURN jsonb_build_object('started',true);
END $f$;
REVOKE ALL ON FUNCTION public.hc_private_fixture_begin(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_private_fixture_begin(uuid,uuid,text) TO authenticated;

-- Only the existing protected service role may attest independently read bytes
-- or reconcile provider absence. No caller can supply a path to delete.
-- A held cleanup can be bypassed only by its exact, time-limited abort
-- coordinator. Normal qualification never gets this permission.
CREATE FUNCTION hc_fixture_private.cleanup_allowed(r hc_fixture_private.runs) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE open_permit boolean; allowed boolean;
BEGIN
 IF to_regclass('hc_media_qual_private.permit') IS NULL THEN RETURN true; END IF;
 EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.permit WHERE phase NOT IN (''retired'',''aborted''))'
 INTO open_permit;
 IF NOT open_permit THEN RETURN true; END IF;
 EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.permit p JOIN hc_fixture_private.accounts a USING(run_id)
  WHERE p.run_id=$1 AND p.fence=$2 AND p.owner_id=$3 AND p.revision=$4 AND p.github_run=$5
   AND p.phase=''aborting'' AND p.abort_expires_at>clock_timestamp()
   AND p.abort_coordinator=a.coordinator_run AND a.coordinator_mode=''recovery'' AND a.coordinator_started)'
 INTO allowed USING r.run_id,r.fence,r.owner_id,r.revision,r.github_run;
 RETURN coalesce(allowed,false);
END $f$;
CREATE FUNCTION public.hc_private_fixture_control(
 action text,p_run uuid,p_fence uuid,p_slot integer DEFAULT NULL,p_id uuid DEFAULT NULL,
 p_version text DEFAULT NULL,p_digest text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hc_fixture_private.runs;s hc_fixture_private.slots;b jsonb;j jsonb;active boolean;
BEGIN
 PERFORM hc_fixture_private.lock_run();
 SELECT * INTO r FROM hc_fixture_private.runs WHERE run_id=p_run AND fence=p_fence FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Fixture binding unavailable'; END IF;
 IF action='manifest' THEN
  SELECT jsonb_agg(jsonb_build_object('slot',slot,'bucket',bucket,'path',path,'kind',kind,
   'id',object_id,'version',version,'state',state) ORDER BY slot) INTO j
   FROM hc_fixture_private.slots WHERE run_id=p_run;
  RETURN jsonb_build_object('phase',r.phase,'slots',j);
 ELSIF action='hold' THEN
  IF NOT hc_fixture_private.cleanup_allowed(r) THEN RAISE EXCEPTION 'Exact abort permit required'; END IF;
  IF r.phase='retired' THEN RETURN jsonb_build_object('phase','retired'); END IF;
  UPDATE hc_fixture_private.runs SET phase='rollback' WHERE run_id=p_run;
  RETURN jsonb_build_object('phase','rollback');
 END IF;
 IF action IN ('record','intent','absent') THEN
  SELECT * INTO s FROM hc_fixture_private.slots WHERE run_id=p_run AND slot=p_slot FOR UPDATE;
  IF NOT FOUND OR p_id IS NULL OR p_version IS NULL OR (length(p_version)>256 OR p_version !~ '^[A-Za-z0-9._:-]+$')
  OR (s.object_id,s.version) IS DISTINCT FROM (p_id,p_version)
  THEN RAISE EXCEPTION 'Exact fixture object required'; END IF;
 END IF;
 IF action='record' THEN
  IF r.phase<>'active' OR r.expires_at<=clock_timestamp() OR NOT hc_fixture_private.baseline()
  OR s.state<>'uploaded' OR p_digest IS DISTINCT FROM 'd7b1230106239b464ccf7038d6b5a1142d9caaebbbc6b05db66fae80ee1c96e7'
  OR NOT EXISTS(SELECT FROM storage.objects o WHERE o.id=p_id AND o.version=p_version
   AND o.bucket_id=s.bucket AND o.name=s.path AND o.owner_id=r.owner_id::text
   AND o.archived_at IS NULL AND o.is_delete_marker IS FALSE AND o.is_versioned IS FALSE)
  THEN RAISE EXCEPTION 'Verified exact fixture required'; END IF;
  UPDATE hc_fixture_private.slots SET state='verified' WHERE run_id=p_run AND slot=p_slot;
  IF NOT EXISTS(SELECT FROM hc_fixture_private.slots WHERE run_id=p_run AND state<>'verified') THEN
   SELECT * INTO s FROM hc_fixture_private.slots WHERE run_id=p_run AND slot=3;
   UPDATE hoopcheck_private_group.media SET state='approved',object_id=s.object_id,
    object_version=s.version,sha256=p_digest WHERE id=(r.ids->>'groupLink')::uuid
    AND owner_id=r.owner_id AND path=s.path AND state='pending';
   IF NOT FOUND THEN RAISE EXCEPTION 'Group fixture binding changed'; END IF;
   UPDATE hc_fixture_private.runs SET phase='sealed' WHERE run_id=p_run;
  END IF;
  RETURN jsonb_build_object('recorded',true);
 ELSIF action='intent' THEN
  IF NOT hc_fixture_private.cleanup_allowed(r) THEN RAISE EXCEPTION 'Exact abort permit required'; END IF;
  IF r.phase<>'rollback' OR s.state NOT IN ('uploaded','verified') OR NOT EXISTS(
   SELECT FROM storage.objects o WHERE o.id=p_id AND o.version=p_version AND o.bucket_id=s.bucket
    AND o.name=s.path AND o.owner_id=r.owner_id::text AND o.is_versioned IS FALSE
    AND o.archived_at IS NULL AND o.is_delete_marker IS FALSE)
  THEN RAISE EXCEPTION 'Exact rollback object required'; END IF;
  UPDATE hc_fixture_private.slots SET state='deleting' WHERE run_id=p_run AND slot=p_slot;
  RETURN jsonb_build_object('intent',true);
 ELSIF action='absent' THEN
  IF r.phase<>'rollback' OR s.state NOT IN ('uploaded','verified','deleting') OR p_digest IS DISTINCT FROM 'independent-storage-absence'
  OR EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id=s.bucket AND o.name=s.path)
  THEN RAISE EXCEPTION 'Independent absence required'; END IF;
  UPDATE hc_fixture_private.slots SET state='absent' WHERE run_id=p_run AND slot=p_slot;
  RETURN jsonb_build_object('absent',true);
 ELSIF action='retire' THEN
  IF r.phase<>'rollback' OR EXISTS(SELECT FROM hc_fixture_private.slots WHERE run_id=p_run
    AND state NOT IN ('pending','absent'))
  OR EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id IN ('hoop-dm-media','hoopchat-group-private')
   AND (o.owner_id IN (r.owner_id::text,r.peer_id::text) OR EXISTS(SELECT FROM hc_fixture_private.slots x
    WHERE x.run_id=p_run AND x.bucket=o.bucket_id AND x.path=o.name)))
  THEN RAISE EXCEPTION 'Fixture absence required'; END IF;
  IF r.started THEN PERFORM hc_fixture_private.remove_rows(r); END IF;
  UPDATE hc_fixture_private.runs SET phase='retired' WHERE run_id=p_run;
  IF (SELECT count(*) FROM pg_proc p CROSS JOIN hc_fixture_private.installation i
   WHERE p.oid IN ('public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text)'::regprocedure,
    'public.hc_private_fixture_begin(uuid,uuid,text)'::regprocedure)
   AND (md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')||':'||p.proowner::text)
    =i.functions->>p.oid::text)<>2 THEN RAISE EXCEPTION 'Fixture control drift'; END IF;
  REVOKE EXECUTE ON FUNCTION public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text) FROM service_role;
  REVOKE EXECUTE ON FUNCTION public.hc_private_fixture_begin(uuid,uuid,text) FROM authenticated;
  UPDATE hc_fixture_private.installation i SET signing_key=NULL,
   functions=i.functions||(
    SELECT jsonb_object_agg(p.oid::text,md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')||':'||p.proowner::text)
    FROM pg_proc p WHERE p.oid IN ('public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text)'::regprocedure,
     'public.hc_private_fixture_begin(uuid,uuid,text)'::regprocedure))
   WHERE singleton;
  RETURN jsonb_build_object('retired',true);
 END IF;
 RAISE EXCEPTION 'Unsupported fixture action';
END $f$;
REVOKE ALL ON FUNCTION public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text) TO service_role;

-- Remove only a unique, locked, exactly identified synthetic row. Refuse every
-- inbound FK reference, including CASCADE and SET NULL, before deletion.
CREATE FUNCTION hc_fixture_private.delete_exact(t regclass,k jsonb) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE row_data jsonb; f record; predicate text; referenced boolean;
BEGIN
 EXECUTE format('SELECT to_jsonb(x) FROM %s x WHERE to_jsonb(x) @> $1 FOR UPDATE',t)
  INTO STRICT row_data USING k;
 FOR f IN SELECT oid,conrelid,conkey,confkey FROM pg_constraint
  WHERE contype='f' AND confrelid=t LOOP
  SELECT string_agg(format('c.%I=p.%I',ca.attname,pa.attname),' AND ' ORDER BY z.n)
  INTO predicate FROM unnest(f.conkey,f.confkey) WITH ORDINALITY z(c,p,n)
  JOIN pg_attribute ca ON ca.attrelid=f.conrelid AND ca.attnum=z.c
  JOIN pg_attribute pa ON pa.attrelid=t AND pa.attnum=z.p;
  IF predicate IS NULL THEN RAISE EXCEPTION 'Unsupported fixture reference'; END IF;
  EXECUTE format('SELECT EXISTS(SELECT FROM %s c CROSS JOIN jsonb_populate_record(NULL::%s,$1) p WHERE %s)',
   f.conrelid::regclass,t,predicate) INTO referenced USING row_data;
  IF referenced THEN RAISE EXCEPTION 'Unexpected fixture reference'; END IF;
 END LOOP;
 EXECUTE format('DELETE FROM %s x WHERE to_jsonb(x) @> $1',t) USING row_data;
END $f$;
CREATE FUNCTION hc_fixture_private.remove_rows(r hc_fixture_private.runs) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE b jsonb:=r.ids; active boolean; dp text; gp text;
BEGIN
 IF to_regclass('hc_media_qual_private.permit') IS NOT NULL THEN
  EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.permit WHERE phase NOT IN (''retired'',''aborted''))' INTO active;
  IF active THEN RAISE EXCEPTION 'Cleanup permit must be retired first'; END IF;
 END IF;
 SELECT path INTO dp FROM hc_fixture_private.slots WHERE run_id=r.run_id AND slot=1;
 SELECT path INTO gp FROM hc_fixture_private.slots WHERE run_id=r.run_id AND slot=3;
 PERFORM hc_fixture_private.delete_exact('hoopcheck_private_group.media'::regclass,
  jsonb_build_object('id',b->>'groupLink','group_id',b->>'group','message_id',b->>'groupMessage',
   'owner_id',r.owner_id,'path',gp,'mime','image/jpeg','bytes',633));
 PERFORM hc_fixture_private.delete_exact('hoop_dm_private.message_attachments'::regclass,
  jsonb_build_object('id',b->>'dmLink','message_id',b->>'dmMessage','conversation_id',b->>'conversation',
   'sender_id',r.owner_id,'storage_path',dp,'rendition_path',NULL));
 PERFORM hc_fixture_private.delete_exact('hoopcheck_private_group.messages'::regclass,
  jsonb_build_object('group_id',b->>'group','id',b->>'groupMessage','sender_id',r.owner_id,
   'body','Synthetic private-media fixture'));
 PERFORM hc_fixture_private.delete_exact('hoop_dm_private.messages'::regclass,
  jsonb_build_object('id',b->>'dmMessage','conversation_id',b->>'conversation','sender_id',r.owner_id,
   'body',''));
 PERFORM hc_fixture_private.delete_exact('hoopcheck_private_group.members'::regclass,
  jsonb_build_object('group_id',b->>'group','user_id',r.owner_id,'role','owner'));
 PERFORM hc_fixture_private.delete_exact('hoopcheck_private_group.groups'::regclass,
  jsonb_build_object('id',b->>'group','creator_id',r.owner_id,'name','Synthetic private-media fixture'));
 PERFORM hc_fixture_private.delete_exact('hoop_dm_private.conversations'::regclass,
  jsonb_build_object('id',b->>'conversation','started_by',r.owner_id,
   'participant_a_id',least(r.owner_id,r.peer_id),'participant_b_id',greatest(r.owner_id,r.peer_id),
   'status','accepted'));
END $f$;
-- Protected operator journal. No external credential or Auth token is stored.
CREATE TABLE hc_fixture_private.accounts(
 singleton boolean PRIMARY KEY CHECK(singleton), run_id uuid NOT NULL UNIQUE, fence uuid NOT NULL UNIQUE,
 revision text NOT NULL, github_run text NOT NULL, opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '20 minutes',
 owner_id uuid, peer_id uuid, owner_profile jsonb, peer_profile jsonb,
 auth_session_ids uuid[] NOT NULL DEFAULT '{}', auth_factor_ids uuid[] NOT NULL DEFAULT '{}',
 auth_refresh_ids bigint[] NOT NULL DEFAULT '{}',
 coordinator_run text, coordinator_mode text CHECK(coordinator_mode IN ('provision','recovery')),
 coordinator_started boolean NOT NULL DEFAULT false, coordinator_history jsonb NOT NULL DEFAULT '[]'::jsonb,
 state text NOT NULL CHECK(state IN ('reserved','retiring','retired'))
);
ALTER TABLE hc_fixture_private.accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hc_fixture_private.accounts FROM PUBLIC,anon,authenticated,service_role;
-- Walk every inbound FK before Auth deletion. Only the reviewed GoTrue
-- cascade edges are permitted. Lock each matching row before inspecting it.
CREATE FUNCTION hc_fixture_private.assert_auth_tree(t regclass, row_data jsonb, expected_uid uuid, depth integer DEFAULT 0)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE f record; predicate text; child jsonb; allowed boolean;
BEGIN
 IF depth>3 THEN RAISE EXCEPTION 'Unexpected Auth dependency depth'; END IF;
 FOR f IN SELECT oid,conrelid,confkey,conkey,confdeltype FROM pg_constraint
  WHERE contype='f' AND confrelid=t LOOP
  SELECT string_agg(format('c.%I=p.%I',ca.attname,pa.attname),' AND ' ORDER BY z.n)
  INTO predicate FROM unnest(f.conkey,f.confkey) WITH ORDINALITY z(c,p,n)
  JOIN pg_attribute ca ON ca.attrelid=f.conrelid AND ca.attnum=z.c
  JOIN pg_attribute pa ON pa.attrelid=t AND pa.attnum=z.p;
  IF predicate IS NULL THEN RAISE EXCEPTION 'Unsupported Auth dependency'; END IF;
  allowed:=f.confdeltype='c'
   AND f.confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=t AND attname='id')]::smallint[] AND (
   (t='auth.users'::regclass AND f.conrelid IN (
     'auth.identities'::regclass,'auth.sessions'::regclass,'auth.mfa_factors'::regclass,'auth.one_time_tokens'::regclass)
    AND f.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=f.conrelid AND attname='user_id')]::smallint[])
   OR (t='auth.sessions'::regclass AND f.conrelid IN ('auth.refresh_tokens'::regclass,'auth.mfa_amr_claims'::regclass)
    AND f.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=f.conrelid AND attname='session_id')]::smallint[])
   OR (t='auth.mfa_factors'::regclass AND f.conrelid='auth.mfa_challenges'::regclass
    AND f.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=f.conrelid AND attname='factor_id')]::smallint[])
  );
  FOR child IN EXECUTE format('SELECT to_jsonb(c) FROM %s c CROSS JOIN jsonb_populate_record(NULL::%s,$1) p WHERE %s FOR UPDATE OF c',
    f.conrelid::regclass,t,predicate) USING row_data LOOP
   IF NOT coalesce(allowed,false) OR (child ? 'user_id' AND child->>'user_id' IS NOT NULL
    AND child->>'user_id' IS DISTINCT FROM expected_uid::text)
   THEN RAISE EXCEPTION 'Unexpected synthetic Auth dependency'; END IF;
   PERFORM hc_fixture_private.assert_auth_tree(f.conrelid::regclass,child,expected_uid,depth+1);
  END LOOP;
 END LOOP;
END $f$;
-- Fence refresh-token writers before taking the retirement snapshot. GoTrue
-- has nullable session_id and user_id without a user FK.
CREATE FUNCTION hc_fixture_private.guard_refresh() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a hc_fixture_private.accounts; j jsonb;
BEGIN
 PERFORM hc_fixture_private.lock_writer();
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 j:=to_jsonb(NEW);
 FOR a IN SELECT * FROM hc_fixture_private.accounts WHERE state IN ('retiring','retired') LOOP
  IF j->>'user_id' IN (a.owner_id::text,a.peer_id::text)
   OR (j->>'session_id')::uuid=ANY(a.auth_session_ids)
   OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.token=j->>'parent'
    AND (t.user_id IN (a.owner_id::text,a.peer_id::text) OR t.session_id=ANY(a.auth_session_ids)))
  THEN RAISE EXCEPTION 'Synthetic refresh-token writes are retired'; END IF;
 END LOOP;
 RETURN NEW;
END $f$;
CREATE TRIGGER hc_fixture_refresh_guard BEFORE INSERT OR UPDATE OR DELETE ON auth.refresh_tokens
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_refresh();
CREATE FUNCTION hc_fixture_private.guard_auth_delete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a hc_fixture_private.accounts; expected_email text; expected_role text;
BEGIN
 PERFORM hc_fixture_private.lock_writer();
 SELECT * INTO a FROM hc_fixture_private.accounts x WHERE OLD.id IN (x.owner_id,x.peer_id)
  OR (OLD.raw_app_meta_data->>'hc_fixture_run'=x.run_id::text
   AND OLD.raw_app_meta_data->>'hc_fixture_fence'=x.fence::text);
 IF NOT FOUND THEN RETURN OLD; END IF;
 expected_role:=CASE WHEN OLD.id=a.owner_id THEN 'owner' WHEN OLD.id=a.peer_id THEN 'peer' END;
 expected_email:=CASE expected_role WHEN 'owner' THEN 'hc-private-media-' WHEN 'peer' THEN 'hc-private-media-peer-' END;
 IF a.state<>'retiring' OR expected_role IS NULL
 OR OLD.email IS DISTINCT FROM expected_email||a.run_id::text||'@example.test'
 OR OLD.raw_app_meta_data->>'hc_fixture_run' IS DISTINCT FROM a.run_id::text
 OR OLD.raw_app_meta_data->>'hc_fixture_fence' IS DISTINCT FROM a.fence::text
 OR OLD.raw_app_meta_data->>'hc_fixture_role' IS DISTINCT FROM expected_role
 OR EXISTS(SELECT FROM public.profiles WHERE id=OLD.id)
 THEN RAISE EXCEPTION 'Exact synthetic Auth retirement required'; END IF;
 IF (SELECT count(*) FROM auth.identities WHERE user_id=OLD.id)>1
 OR EXISTS(SELECT FROM auth.identities WHERE user_id=OLD.id
   AND (provider IS DISTINCT FROM 'email' OR email IS DISTINCT FROM OLD.email
    OR identity_data->>'email' IS DISTINCT FROM OLD.email))
 OR (SELECT count(*) FROM auth.mfa_factors WHERE user_id=OLD.id)>1
 OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id=OLD.id AND factor_type::text IS DISTINCT FROM 'totp')
 OR (SELECT count(*) FROM auth.sessions WHERE user_id=OLD.id)>1
 THEN RAISE EXCEPTION 'Unexpected synthetic Auth identity or factor'; END IF;
 PERFORM hc_fixture_private.assert_auth_tree('auth.users'::regclass,to_jsonb(OLD),OLD.id);
 RETURN OLD;
END $f$;
CREATE TRIGGER hc_fixture_auth_delete BEFORE DELETE ON auth.users
 FOR EACH ROW EXECUTE FUNCTION hc_fixture_private.guard_auth_delete();
-- Operator only. The reservation is committed before GoTrue creates users.
-- Recovery discovers only accounts with the exact private fence and email.
CREATE FUNCTION hc_fixture_private.account_control(
 action text,p_run uuid,p_fence uuid,p_revision text,p_github text,p_uid uuid DEFAULT NULL,
 p_role text DEFAULT NULL,p_profile boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE a hc_fixture_private.accounts; u auth.users; found_id uuid; role_name text;
 expected_email text; snap jsonb; current_snap jsonb; target uuid; saved jsonb; n integer; open_permit boolean; token_id bigint;
BEGIN
 IF current_user<>'postgres' OR NOT hc_fixture_private.baseline() THEN RAISE EXCEPTION 'Protected Test operator required'; END IF;
 PERFORM hc_fixture_private.lock_run();
 IF action='reserve' THEN
  IF p_run IS NULL OR p_fence IS NULL OR p_run=p_fence OR p_revision !~ '^[a-f0-9]{40}$'
   OR p_github !~ '^[1-9][0-9]{0,19}$' OR EXISTS(SELECT FROM hc_fixture_private.accounts)
   OR EXISTS(SELECT FROM hc_fixture_private.runs)
   OR EXISTS(SELECT FROM auth.users WHERE email IN ('hc-private-media-'||p_run::text||'@example.test',
     'hc-private-media-peer-'||p_run::text||'@example.test')
     OR raw_app_meta_data->>'hc_fixture_run'=p_run::text OR raw_app_meta_data->>'hc_fixture_fence'=p_fence::text)
  THEN RAISE EXCEPTION 'Fresh synthetic reservation required'; END IF;
  INSERT INTO hc_fixture_private.accounts(singleton,run_id,fence,revision,github_run,state)
   VALUES(true,p_run,p_fence,p_revision,p_github,'reserved');
  RETURN jsonb_build_object('reserved',true);
 END IF;
 SELECT * INTO STRICT a FROM hc_fixture_private.accounts WHERE run_id=p_run AND fence=p_fence
  AND revision=p_revision AND github_run=p_github FOR UPDATE;
 IF action='status' THEN
  RETURN jsonb_build_object('state',a.state,'owner',a.owner_id,'peer',a.peer_id,
   'ownerPresent',EXISTS(SELECT FROM auth.users WHERE id=a.owner_id),
   'peerPresent',EXISTS(SELECT FROM auth.users WHERE id=a.peer_id),
   'fixturePhase',(SELECT phase FROM hc_fixture_private.runs WHERE run_id=p_run));
 ELSIF action IN ('adopt','discover') THEN
  IF a.state<>'reserved' OR (action='adopt' AND (p_role NOT IN ('owner','peer') OR p_uid IS NULL))
  THEN RAISE EXCEPTION 'Synthetic adoption held'; END IF;
  FOREACH role_name IN ARRAY CASE WHEN action='discover' THEN ARRAY['owner','peer'] ELSE ARRAY[p_role] END LOOP
   expected_email:=(CASE role_name WHEN 'owner' THEN 'hc-private-media-' ELSE 'hc-private-media-peer-' END)||p_run::text||'@example.test';
   SELECT count(*),min(id::text)::uuid INTO n,found_id FROM auth.users WHERE email=expected_email
    AND raw_app_meta_data->>'hc_fixture_run'=p_run::text AND raw_app_meta_data->>'hc_fixture_fence'=p_fence::text
    AND raw_app_meta_data->>'hc_fixture_role'=role_name AND created_at>=a.opened_at AND created_at<=a.expires_at
    AND role='authenticated' AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<=clock_timestamp());
   IF n>1 OR (action='adopt' AND (n<>1 OR found_id IS DISTINCT FROM p_uid))
   THEN RAISE EXCEPTION 'Exact synthetic account unavailable'; END IF;
   target:=CASE role_name WHEN 'owner' THEN a.owner_id ELSE a.peer_id END;
   IF target IS NOT NULL THEN
    IF found_id IS DISTINCT FROM target THEN RAISE EXCEPTION 'Synthetic identity changed'; END IF;
    CONTINUE;
   END IF;
   IF n=0 THEN CONTINUE; END IF;
   IF EXISTS(SELECT FROM public.profiles WHERE id=found_id) THEN RAISE EXCEPTION 'Unexpected synthetic profile'; END IF;
   snap:=NULL;
   IF action='adopt' AND p_profile THEN
    INSERT INTO public.profiles(id,is_adult,moderation_status) VALUES(found_id,true,'normal');
    SELECT to_jsonb(p) INTO STRICT snap FROM public.profiles p WHERE id=found_id;
   END IF;
   IF role_name='owner' THEN
    UPDATE hc_fixture_private.accounts SET owner_id=found_id,owner_profile=snap WHERE singleton;
   ELSE
    UPDATE hc_fixture_private.accounts SET peer_id=found_id,peer_profile=snap WHERE singleton;
   END IF;
  END LOOP;
  RETURN jsonb_build_object('adopted',true);
 ELSIF action='arm-retirement' THEN
  IF a.state<>'reserved' OR EXISTS(SELECT FROM hc_fixture_private.runs WHERE phase<>'retired')
   OR EXISTS(SELECT FROM auth.users WHERE raw_app_meta_data->>'hc_fixture_run'=p_run::text
    AND raw_app_meta_data->>'hc_fixture_fence'=p_fence::text AND id IS DISTINCT FROM a.owner_id AND id IS DISTINCT FROM a.peer_id)
  THEN RAISE EXCEPTION 'Fixture and identity reconciliation required'; END IF;
  IF to_regclass('hc_media_qual_private.permit') IS NOT NULL THEN
   EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.permit WHERE phase NOT IN (''retired'',''aborted''))' INTO open_permit;
   IF open_permit THEN RAISE EXCEPTION 'Cleanup permit must be retired'; END IF;
  END IF;
  IF (a.owner_id IS NOT NULL AND NOT EXISTS(SELECT FROM auth.users WHERE id=a.owner_id
    AND email='hc-private-media-'||p_run::text||'@example.test'
    AND raw_app_meta_data->>'hc_fixture_run'=p_run::text AND raw_app_meta_data->>'hc_fixture_fence'=p_fence::text
    AND raw_app_meta_data->>'hc_fixture_role'='owner'))
   OR (a.peer_id IS NOT NULL AND NOT EXISTS(SELECT FROM auth.users WHERE id=a.peer_id
    AND email='hc-private-media-peer-'||p_run::text||'@example.test'
    AND raw_app_meta_data->>'hc_fixture_run'=p_run::text AND raw_app_meta_data->>'hc_fixture_fence'=p_fence::text
    AND raw_app_meta_data->>'hc_fixture_role'='peer'))
  THEN RAISE EXCEPTION 'Exact synthetic identities required for retirement'; END IF;
  -- Snapshot descendants before GoTrue cascades. Refresh tokens can have a
  -- null session_id and no user FK. Reject cross-account token chains.
  UPDATE hc_fixture_private.accounts SET
   auth_session_ids=coalesce((SELECT array_agg(id) FROM auth.sessions WHERE user_id IN (a.owner_id,a.peer_id)), '{}'),
   auth_factor_ids=coalesce((SELECT array_agg(id) FROM auth.mfa_factors WHERE user_id IN (a.owner_id,a.peer_id)), '{}')
   WHERE singleton RETURNING * INTO a;
  IF EXISTS(SELECT FROM auth.refresh_tokens t LEFT JOIN auth.sessions s ON s.id=t.session_id
   WHERE (t.user_id IN (a.owner_id::text,a.peer_id::text) OR t.session_id=ANY(a.auth_session_ids))
    AND ((t.user_id IS NOT NULL AND t.user_id NOT IN (a.owner_id::text,a.peer_id::text))
     OR (t.session_id IS NOT NULL AND (s.id IS NULL OR (t.user_id IS NOT NULL AND t.user_id<>s.user_id::text)))))
   OR EXISTS(SELECT FROM auth.refresh_tokens parent JOIN auth.refresh_tokens child ON child.parent=parent.token
    WHERE (parent.user_id IN (a.owner_id::text,a.peer_id::text) OR parent.session_id=ANY(a.auth_session_ids))
     AND NOT coalesce(child.user_id IN (a.owner_id::text,a.peer_id::text)
      AND (child.session_id IS NULL OR child.session_id=ANY(a.auth_session_ids)),false))
  THEN RAISE EXCEPTION 'Unexpected synthetic refresh-token dependency'; END IF;
  UPDATE hc_fixture_private.accounts SET auth_refresh_ids=coalesce((SELECT array_agg(id) FROM auth.refresh_tokens
   WHERE user_id IN (a.owner_id::text,a.peer_id::text) OR session_id=ANY(a.auth_session_ids)), '{}')
   WHERE singleton;
  -- Delete only exact orphan tokens for these marked synthetic users. Refuse
  -- inbound FKs; session-bound tokens are removed by the reviewed Auth cascade.
  FOR token_id IN SELECT id FROM auth.refresh_tokens
   WHERE user_id IN (a.owner_id::text,a.peer_id::text) AND session_id IS NULL FOR UPDATE LOOP
   PERFORM hc_fixture_private.delete_exact('auth.refresh_tokens'::regclass,jsonb_build_object('id',token_id));
  END LOOP;
  FOR target,saved IN SELECT a.owner_id,a.owner_profile UNION ALL SELECT a.peer_id,a.peer_profile LOOP
   IF target IS NULL THEN CONTINUE; END IF;
   SELECT to_jsonb(p) INTO current_snap FROM public.profiles p WHERE id=target;
   IF current_snap IS DISTINCT FROM saved THEN RAISE EXCEPTION 'Synthetic profile changed'; END IF;
   IF saved IS NOT NULL THEN
    PERFORM hc_fixture_private.delete_exact('public.profiles'::regclass,saved);
   END IF;
  END LOOP;
  UPDATE hc_fixture_private.accounts SET state='retiring' WHERE singleton;
  RETURN jsonb_build_object('retiring',true);
 ELSIF action='finish' THEN
  IF a.state<>'retiring' OR EXISTS(SELECT FROM auth.users WHERE id IN (a.owner_id,a.peer_id)
   OR (raw_app_meta_data->>'hc_fixture_run'=p_run::text AND raw_app_meta_data->>'hc_fixture_fence'=p_fence::text))
   OR EXISTS(SELECT FROM public.profiles WHERE id IN (a.owner_id,a.peer_id))
   OR EXISTS(SELECT FROM auth.identities WHERE user_id IN (a.owner_id,a.peer_id))
   OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN (a.owner_id,a.peer_id))
   OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id IN (a.owner_id,a.peer_id) OR id=ANY(a.auth_factor_ids))
   OR EXISTS(SELECT FROM auth.sessions WHERE id=ANY(a.auth_session_ids))
   OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id IN (a.owner_id::text,a.peer_id::text)
    OR session_id=ANY(a.auth_session_ids) OR id=ANY(a.auth_refresh_ids))
   OR EXISTS(SELECT FROM auth.mfa_challenges WHERE factor_id=ANY(a.auth_factor_ids))
   OR EXISTS(SELECT FROM auth.mfa_amr_claims WHERE session_id=ANY(a.auth_session_ids))
   OR EXISTS(SELECT FROM auth.mfa_recovery_code_sets WHERE user_id IN (a.owner_id,a.peer_id)
    OR mfa_factor_id=ANY(a.auth_factor_ids))
  THEN RAISE EXCEPTION 'Independent Auth absence required'; END IF;
  UPDATE hc_fixture_private.accounts SET state='retired' WHERE singleton;
  RETURN jsonb_build_object('retired',true);
 END IF;
 RAISE EXCEPTION 'Unsupported synthetic account action';
END $f$;

-- The operator binds a protected first-attempt workflow after independently
-- confirming the old run has stopped and writers have drained. No public grant.
CREATE FUNCTION hc_fixture_private.bind_coordinator(
 p_run uuid,p_fence uuid,p_revision text,p_github text,p_coordinator text,p_mode text)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE a hc_fixture_private.accounts;
BEGIN
 IF current_user<>'postgres' OR p_coordinator !~ '^[1-9][0-9]{0,19}$'
 OR p_mode NOT IN ('provision','recovery') OR NOT hc_fixture_private.baseline()
 THEN RAISE EXCEPTION 'Protected coordinator binding required'; END IF;
 PERFORM hc_fixture_private.lock_run();
 SELECT * INTO STRICT a FROM hc_fixture_private.accounts WHERE run_id=p_run AND fence=p_fence
  AND revision=p_revision AND github_run=p_github FOR UPDATE;
 IF a.state='retired' OR a.coordinator_run=p_coordinator OR a.coordinator_history ? p_coordinator
 OR (p_mode='provision' AND (a.coordinator_run IS NOT NULL OR a.state<>'reserved'))
 OR (p_mode='recovery' AND a.coordinator_run IS NULL)
 THEN RAISE EXCEPTION 'Fresh exact coordinator required'; END IF;
 UPDATE hc_fixture_private.accounts SET coordinator_run=p_coordinator,coordinator_mode=p_mode,
  coordinator_started=false,coordinator_history=CASE WHEN a.coordinator_run IS NULL THEN a.coordinator_history
   ELSE a.coordinator_history||to_jsonb(a.coordinator_run) END WHERE singleton;
END $f$;
-- Existing protected service-role access only. The exact operator-bound workflow
-- may claim once. No caller supplies SQL, a path or an arbitrary account ID.
CREATE FUNCTION public.hc_private_fixture_operator(
 action text,p_run uuid,p_fence uuid,p_revision text,p_github text,p_coordinator text,p_mode text,
 p_uid uuid DEFAULT NULL,p_role text DEFAULT NULL,p_profile boolean DEFAULT false,p_binding jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a hc_fixture_private.accounts; result jsonb; complete boolean:=false; sig text;
BEGIN
 PERFORM hc_fixture_private.lock_run();
 SELECT * INTO STRICT a FROM hc_fixture_private.accounts WHERE run_id=p_run AND fence=p_fence
  AND revision=p_revision AND github_run=p_github AND coordinator_run=p_coordinator
  AND coordinator_mode=p_mode AND p_mode IN ('provision','recovery') FOR UPDATE;
 IF NOT hc_fixture_private.baseline() THEN RAISE EXCEPTION 'Disabled media baseline required'; END IF;
 IF action='start' THEN
  IF a.coordinator_started OR a.state='retired' THEN RAISE EXCEPTION 'Coordinator already claimed'; END IF;
  UPDATE hc_fixture_private.accounts SET coordinator_started=true WHERE singleton;
  RETURN jsonb_build_object('started',true);
 END IF;
 IF NOT a.coordinator_started THEN RAISE EXCEPTION 'Claimed coordinator required'; END IF;
 IF action IN ('status','discover','adopt','arm-retirement','finish') THEN
  IF action='adopt' AND a.coordinator_mode<>'provision' THEN RAISE EXCEPTION 'Provision only'; END IF;
  result:=hc_fixture_private.account_control(action,p_run,p_fence,p_revision,p_github,p_uid,p_role,p_profile);
  IF action='finish' THEN
   IF (SELECT count(*) FROM pg_proc p CROSS JOIN hc_fixture_private.installation i
    WHERE p.oid='public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)'::regprocedure
    AND (md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')||':'||p.proowner::text)
     =i.functions->>p.oid::text)<>1 THEN RAISE EXCEPTION 'Coordinator drift'; END IF;
   REVOKE EXECUTE ON FUNCTION public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb) FROM service_role;
   UPDATE hc_fixture_private.installation i SET functions=jsonb_set(i.functions,ARRAY[p.oid::text],
    to_jsonb(md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')||':'||p.proowner::text))
    FROM pg_proc p WHERE p.oid='public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)'::regprocedure;
  END IF;
  RETURN result;
 ELSIF action='prepare' AND a.coordinator_mode='provision' THEN
  IF p_binding->>'run' IS DISTINCT FROM p_run::text OR p_binding->>'fence' IS DISTINCT FROM p_fence::text
   OR p_binding->>'revision' IS DISTINCT FROM p_revision OR p_binding->>'githubRun' IS DISTINCT FROM p_github
  THEN RAISE EXCEPTION 'Exact coordinator binding required'; END IF;
  sig:=hc_fixture_private.prepare(p_binding);
  RETURN jsonb_build_object('signature',sig);
 ELSIF action='cleanup-state' AND a.coordinator_mode='recovery' THEN
  IF to_regclass('hc_media_qual_private.permit') IS NULL THEN
   RETURN jsonb_build_object('held',false,'aborting',false);
  END IF;
  EXECUTE 'SELECT jsonb_build_object(''held'',EXISTS(SELECT FROM hc_media_qual_private.permit
    WHERE phase NOT IN (''retired'',''aborted'') AND NOT (run_id=$1 AND fence=$2 AND owner_id=$3
     AND revision=$4 AND github_run=$5 AND phase=''aborting'' AND abort_coordinator=$6
     AND abort_expires_at>clock_timestamp())),
   ''aborting'',EXISTS(SELECT FROM hc_media_qual_private.permit WHERE run_id=$1 AND fence=$2 AND owner_id=$3
    AND revision=$4 AND github_run=$5 AND phase=''aborting'' AND abort_coordinator=$6
    AND abort_expires_at>clock_timestamp()))'
   INTO result USING p_run,p_fence,a.owner_id,p_revision,p_github,p_coordinator;
  RETURN result;
 ELSIF action='abort-finish' AND a.coordinator_mode='recovery' THEN
  IF to_regprocedure('hc_media_qual_private.abort_finish(uuid,uuid,text,text,text)') IS NULL
  THEN RAISE EXCEPTION 'Protected abort procedure required'; END IF;
  EXECUTE 'SELECT hc_media_qual_private.abort_finish($1,$2,$3,$4,$5)'
   INTO complete USING p_run,p_fence,p_revision,p_github,p_coordinator;
  RETURN jsonb_build_object('aborted',complete);
 ELSIF action='binding' AND a.coordinator_mode='recovery' THEN
  SELECT ids INTO result FROM hc_fixture_private.runs WHERE run_id=p_run AND fence=p_fence
   AND revision=p_revision AND github_run=p_github;
  RETURN jsonb_build_object('binding',result);
 ELSIF action='qualification' AND a.coordinator_mode='provision' THEN
  IF to_regclass('hc_media_qual_private.permit') IS NOT NULL THEN
   EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.permit p WHERE p.run_id=$1 AND p.fence=$2
    AND p.owner_id=$3 AND p.revision=$4 AND p.github_run=$5 AND p.phase=''retired'')
    AND (SELECT count(*)=4 AND count(DISTINCT (bucket,fixture_kind))=4 AND bool_and(state=''verified'')
      FROM hc_media_qual_private.objects WHERE run_id=$1)
    AND NOT has_function_privilege(''service_role'',''public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)'',''EXECUTE'')'
   INTO complete USING p_run,p_fence,a.owner_id,p_revision,p_github;
  END IF;
  RETURN jsonb_build_object('complete',coalesce(complete,false));
 END IF;
 RAISE EXCEPTION 'Unsupported protected coordinator action';
END $f$;
REVOKE ALL ON FUNCTION public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb) TO service_role;

CREATE FUNCTION hc_fixture_private.policy_state() RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT jsonb_agg(jsonb_build_object('name',polname,'cmd',polcmd::text,'roles',polroles,
  'permissive',polpermissive,'using',pg_get_expr(polqual,polrelid),
  'check',pg_get_expr(polwithcheck,polrelid)) ORDER BY polname)
 FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname IN
  ('private_group_media_upload_gate','hoop_dm_media_emergency_hold','hc_fixture_exact_insert')
$f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hc_fixture_private FROM PUBLIC,anon,authenticated,service_role;
UPDATE hc_fixture_private.installation SET
 auth_trigger=(SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='hc_fixture_auth_delete'),
 auth_token_trigger=(SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid='auth.refresh_tokens'::regclass AND tgname='hc_fixture_refresh_guard'),
 policies=hc_fixture_private.policy_state(),
 insert_gate=(SELECT pg_get_expr(polwithcheck,polrelid) FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='hc_fixture_exact_insert'),
 hooks=(SELECT jsonb_object_agg(tgrelid::regclass::text||':'||tgname,pg_get_triggerdef(oid))
  FROM pg_trigger WHERE NOT tgisinternal AND
   (tgfoid='hc_fixture_private.guard_context()'::regprocedure OR
    (tgrelid='storage.objects'::regclass AND tgname IN ('hc_fixture_a_insert_fence','hc_fixture_commit')))),
 capture_trigger=(SELECT pg_get_triggerdef(oid) FROM pg_trigger
  WHERE tgrelid='storage.objects'::regclass AND tgname='hc_fixture_capture'),
 functions=(
 SELECT jsonb_object_agg(p.oid::text,
  md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')||':'||p.proowner::text)
 FROM pg_proc p WHERE p.pronamespace='hc_fixture_private'::regnamespace OR p.oid IN (
  'public.hc_private_fixture_begin(uuid,uuid,text)'::regprocedure,
  'public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text)'::regprocedure,
  'public.hc_private_fixture_upload_ok(text,text,text)'::regprocedure,
  'public.hc_private_fixture_upload_ticket(uuid,uuid,integer)'::regprocedure,
  'public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)'::regprocedure,
  'hc_fixture_private.capture_upload()'::regprocedure, 'hc_fixture_private.guard_context()'::regprocedure)
);
ROLLBACK;
