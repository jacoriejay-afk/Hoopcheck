-- REVIEW ONLY. Existing Auth deletion must stay held without approved shared
-- treatment, full writer freeze and independent other provider/data proof.
BEGIN;
CREATE TABLE hoopcheck_deletion_private.shared_group_scope_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 legal_hold_cleared boolean NOT NULL DEFAULT false,
 schema_dependencies_verified boolean NOT NULL DEFAULT false,
 related_writes_frozen boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_deletion_private.shared_group_elections(
 request_id uuid NOT NULL REFERENCES hoopcheck_deletion_private.shared_group_scope_approvals(request_id) ON DELETE RESTRICT,
 group_id uuid NOT NULL,
 action text NOT NULL CHECK(action='erase_own_detach_preserve_others'),
 successor_id uuid,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(request_id,group_id)
);
CREATE TABLE hoopcheck_deletion_private.shared_group_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 groups_processed integer NOT NULL CHECK(groups_processed BETWEEN 0 AND 25)
);
ALTER TABLE hoopcheck_deletion_private.shared_group_scope_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.shared_group_elections ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.shared_group_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.shared_group_scope_approvals,hoopcheck_deletion_private.shared_group_elections,
 hoopcheck_deletion_private.shared_group_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.shared_groups_for_owner(p_owner uuid) RETURNS uuid[]
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE ids uuid[]; media_ids uuid[]:=ARRAY[]::uuid[];
BEGIN
 IF to_regnamespace('hoopcheck_private_group') IS NULL THEN RETURN ARRAY[]::uuid[]; END IF;
 IF to_regclass('hoopcheck_private_group.media') IS NOT NULL THEN
  SELECT coalesce(array_agg(t.group_id),ARRAY[]::uuid[]) INTO media_ids
  FROM (SELECT DISTINCT group_id FROM hoopcheck_private_group.media WHERE owner_id=p_owner LIMIT 26) t;
 END IF;
 SELECT coalesce(array_agg(t.id ORDER BY t.id),ARRAY[]::uuid[]) INTO ids FROM (
  SELECT id FROM hoopcheck_private_group.groups WHERE creator_id=p_owner
  UNION SELECT group_id FROM hoopcheck_private_group.members WHERE user_id=p_owner
  UNION SELECT group_id FROM hoopcheck_private_group.messages WHERE sender_id=p_owner
  UNION SELECT group_id FROM hoopcheck_private_group.invites WHERE user_id=p_owner OR inviter_id=p_owner
  UNION SELECT group_id FROM hoopcheck_private_group.reactions WHERE actor_id=p_owner
  UNION SELECT group_id FROM hoopcheck_private_group.typing WHERE actor_id=p_owner
  UNION SELECT unnest(media_ids)
  LIMIT 26
 ) t;
 RETURN ids;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.shared_groups_for_owner(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.shared_group_step(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_step integer
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE version text; ids uuid[]; approved uuid[]; gid uuid; successor uuid; old_role text; processed int;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 OR p_step IS NULL OR p_step NOT IN (8,9,10)
 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=p_step FOR UPDATE OF r,w;
 IF NOT FOUND OR p_policy IS DISTINCT FROM version OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.shared_group_scope_approvals a
 WHERE a.request_id=p_request AND a.policy_version=version AND a.legal_hold_cleared AND a.schema_dependencies_verified AND a.related_writes_frozen FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 ids:=hoopcheck_deletion_private.shared_groups_for_owner(p_owner);
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.shared_group_receipts r WHERE r.request_id=p_request AND r.policy_version=version) THEN
  IF cardinality(ids)<>0 THEN RETURN false; END IF;
  IF to_regnamespace('hoopcheck_private_group') IS NOT NULL THEN
   IF EXISTS(SELECT FROM hoopcheck_private_group.quota WHERE user_id=p_owner) THEN RETURN false; END IF;
   IF to_regclass('hoopcheck_private_group.notification_events') IS NOT NULL THEN
    IF EXISTS(SELECT FROM hoopcheck_private_group.notification_events WHERE recipient_id=p_owner) THEN RETURN false; END IF;
   END IF;
  END IF;
  RETURN coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
 END IF;
 IF p_step<>8 OR cardinality(ids)>25 THEN RETURN false; END IF;
 -- Whole elected set must match the authoritative current scope. No arbitrary
 -- group IDs, invitations, self-successor or partly approved requests.
 PERFORM 1 FROM hoopcheck_deletion_private.shared_group_elections e WHERE e.request_id=p_request FOR UPDATE;
 SELECT coalesce(array_agg(e.group_id ORDER BY e.group_id),ARRAY[]::uuid[]) INTO approved
 FROM hoopcheck_deletion_private.shared_group_elections e WHERE e.request_id=p_request;
 IF approved IS DISTINCT FROM ids THEN RETURN false; END IF;
 IF to_regnamespace('hoopcheck_private_group') IS NULL THEN
  INSERT INTO hoopcheck_deletion_private.shared_group_receipts VALUES(p_request,version,0);
  RETURN true;
 END IF;
 FOREACH gid IN ARRAY ids LOOP
  PERFORM hoopcheck_private_group.lock_group(gid);
 END LOOP;
 IF hoopcheck_deletion_private.shared_groups_for_owner(p_owner) IS DISTINCT FROM ids THEN RETURN false; END IF;
 -- Accept only the checked-in direct dependencies. An unknown reference or
 -- relevant new trigger must be reconciled before the first mutation.
 IF EXISTS(SELECT FROM pg_catalog.pg_constraint c WHERE c.contype='f'
  AND c.confrelid IN ('hoopcheck_private_group.members'::regclass,'hoopcheck_private_group.messages'::regclass)
  AND NOT (
   c.conrelid IN ('hoopcheck_private_group.reactions'::regclass,'hoopcheck_private_group.typing'::regclass,
    coalesce(to_regclass('hoopcheck_private_group.media'),0::oid),coalesce(to_regclass('hoopcheck_private_group.notification_events'),0::oid))
   OR (c.conrelid='hoopcheck_private_group.messages'::regclass AND c.confrelid=c.conrelid AND c.confdeltype='n'
    AND c.confdelsetcols=ARRAY[(SELECT attnum FROM pg_catalog.pg_attribute
        WHERE attrelid=c.conrelid AND attname='reply_to_id' AND NOT attisdropped)]::smallint[])
  ))
 OR EXISTS(SELECT FROM pg_catalog.pg_trigger g WHERE NOT g.tgisinternal AND (g.tgtype & 8)<>0
  AND g.tgrelid IN ('hoopcheck_private_group.groups'::regclass,'hoopcheck_private_group.members'::regclass,
    'hoopcheck_private_group.messages'::regclass,'hoopcheck_private_group.invites'::regclass,'hoopcheck_private_group.quota'::regclass))
 THEN RAISE EXCEPTION 'Shared group dependency review changed'; END IF;
 FOREACH gid IN ARRAY ids LOOP
  SELECT role INTO old_role FROM hoopcheck_private_group.members WHERE group_id=gid AND user_id=p_owner FOR UPDATE;
  SELECT successor_id INTO successor FROM hoopcheck_deletion_private.shared_group_elections e WHERE e.request_id=p_request AND e.group_id=gid;
  IF old_role='owner' THEN
   IF successor IS NULL OR successor=p_owner OR NOT coalesce(hoopcheck_private_group.eligible(successor),false)
   THEN RETURN false; END IF;
   PERFORM 1 FROM hoopcheck_private_group.members WHERE group_id=gid AND user_id=successor AND role='admin' FOR UPDATE;
   IF NOT FOUND THEN RETURN false; END IF;
  ELSIF successor IS NOT NULL THEN RETURN false;
  END IF;
  -- Do not erase someone else's reaction, alert, invitation or safety evidence.
  IF EXISTS(SELECT FROM hoopcheck_private_group.invites i WHERE i.group_id=gid AND (i.inviter_id=p_owner OR i.user_id=p_owner))
  OR EXISTS(SELECT FROM hoopcheck_private_group.messages m JOIN hoopcheck_private_group.reactions r
    ON r.group_id=m.group_id AND r.message_id=m.id WHERE m.group_id=gid AND m.sender_id=p_owner AND r.actor_id<>p_owner)
  OR EXISTS(SELECT FROM hoopcheck_private_group.messages m JOIN public.support_tickets t
    ON t.subject='Report a private HoopChat group message' AND split_part(t.description,E'\n',1)='Private group: '||m.group_id::text
    AND split_part(t.description,E'\n',2)='Message: '||m.id::text WHERE m.group_id=gid AND m.sender_id=p_owner)
  THEN RETURN false; END IF;
  IF to_regclass('hoopcheck_private_group.media') IS NOT NULL THEN
   IF EXISTS(SELECT FROM hoopcheck_private_group.media a WHERE a.group_id=gid AND (a.owner_id=p_owner OR EXISTS(
    SELECT FROM hoopcheck_private_group.messages m WHERE m.group_id=a.group_id AND m.id=a.message_id AND m.sender_id=p_owner)))
   THEN RETURN false; END IF;
  END IF;
  IF to_regclass('hoopcheck_private_group.notification_events') IS NOT NULL THEN
   IF EXISTS(SELECT FROM hoopcheck_private_group.notification_events e JOIN hoopcheck_private_group.messages m
    ON m.group_id=e.group_id AND m.id=e.message_id WHERE m.group_id=gid AND m.sender_id=p_owner AND e.recipient_id<>p_owner)
   THEN RETURN false; END IF;
  END IF;
 END LOOP;
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false) THEN RETURN false; END IF;
 FOREACH gid IN ARRAY ids LOOP
  SELECT role INTO old_role FROM hoopcheck_private_group.members WHERE group_id=gid AND user_id=p_owner;
  SELECT successor_id INTO successor FROM hoopcheck_deletion_private.shared_group_elections e WHERE e.request_id=p_request AND e.group_id=gid;
  DELETE FROM hoopcheck_private_group.messages WHERE group_id=gid AND sender_id=p_owner;
  -- Delete only this member's own reaction/typing and membership, not a
  -- group's row, peer message, creator of another group, or notice history.
  DELETE FROM hoopcheck_private_group.members WHERE group_id=gid AND user_id=p_owner;
  IF old_role='owner' THEN
   UPDATE hoopcheck_private_group.members SET role='owner' WHERE group_id=gid AND user_id=successor AND role='admin';
   IF NOT FOUND THEN RAISE EXCEPTION 'Elected owner transfer not confirmed'; END IF;
  END IF;
  UPDATE hoopcheck_private_group.groups SET creator_id=NULL WHERE id=gid AND creator_id=p_owner;
 END LOOP;
 DELETE FROM hoopcheck_private_group.quota WHERE user_id=p_owner;
 IF cardinality(hoopcheck_deletion_private.shared_groups_for_owner(p_owner))<>0
 OR EXISTS(SELECT FROM hoopcheck_private_group.quota WHERE user_id=p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Shared group erasure was not confirmed'; END IF;
 IF to_regclass('hoopcheck_private_group.notification_events') IS NOT NULL THEN
  IF EXISTS(SELECT FROM hoopcheck_private_group.notification_events WHERE recipient_id=p_owner)
  THEN RAISE EXCEPTION 'Owner notification scope still present'; END IF;
 END IF;
 processed:=cardinality(ids);
 INSERT INTO hoopcheck_deletion_private.shared_group_receipts VALUES(p_request,version,processed);
 DELETE FROM hoopcheck_deletion_private.shared_group_elections WHERE request_id=p_request;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.shared_group_step(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.shared_group_step(uuid,uuid,uuid,text,integer) TO service_role;
CREATE FUNCTION public.erase_approved_deletion_shared_groups(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.shared_group_step(p_request,p_owner,p_fence,p_policy,8)
$f$;
CREATE FUNCTION public.verify_approved_deletion_shared_groups_before_auth(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.shared_group_step(p_request,p_owner,p_fence,p_policy,9)
$f$;
CREATE FUNCTION public.verify_approved_deletion_shared_groups_absent(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.shared_group_step(p_request,p_owner,p_fence,p_policy,10)
$f$;
REVOKE ALL ON FUNCTION public.erase_approved_deletion_shared_groups(uuid,uuid,uuid,text),
 public.verify_approved_deletion_shared_groups_before_auth(uuid,uuid,uuid,text),public.verify_approved_deletion_shared_groups_absent(uuid,uuid,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_approved_deletion_shared_groups(uuid,uuid,uuid,text),
 public.verify_approved_deletion_shared_groups_before_auth(uuid,uuid,uuid,text),public.verify_approved_deletion_shared_groups_absent(uuid,uuid,uuid,text)
 TO service_role;
COMMIT;
