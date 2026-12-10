-- Review-only replacement foundation; requires the combined candidate.
-- No API grants. No legacy consumer may use these tables until the coordinated cutover.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
 IF current_user<>'postgres'
 OR to_regnamespace('private') IS NULL
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profile_claim_requests'::regclass AND attname='team_directory' AND NOT attisdropped)
 OR to_regclass('private.team_hq_scoped_invitations') IS NOT NULL
 OR to_regclass('private.team_hq_scoped_grants') IS NOT NULL
 THEN RAISE EXCEPTION 'Scoped foundation prerequisite changed'; END IF;
END $guard$;

-- The immutable claim ID is the scope anchor. A men's and women's claim
-- with the same club UUID can never share staff grants or invitations.
CREATE TABLE private.team_hq_scoped_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 claim_id uuid NOT NULL REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 invitee_email text NOT NULL CHECK(char_length(invitee_email) BETWEEN 3 AND 254 AND invitee_email=lower(btrim(invitee_email))),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '7 days'),
 accepted_by uuid REFERENCES auth.users(id) ON DELETE CASCADE,
 accepted_at timestamptz,
 revoked_at timestamptz,
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '7 days'),
 CHECK((accepted_by IS NULL)=(accepted_at IS NULL))
);
CREATE INDEX team_hq_scoped_invite_claim_idx ON private.team_hq_scoped_invitations(claim_id,created_at);
CREATE TABLE private.team_hq_scoped_grants (
 claim_id uuid NOT NULL REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 accepted_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 PRIMARY KEY(claim_id,user_id)
);
ALTER TABLE private.team_hq_scoped_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.team_hq_scoped_invitations,private.team_hq_scoped_grants FROM PUBLIC,anon,authenticated,service_role;

-- Pending invitations have no user FK. Erase invitations for the verified
-- address during final identity deletion, including invitations never accepted.
CREATE FUNCTION private.team_hq_forget_invitee() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.email_confirmed_at IS NOT NULL THEN
  DELETE FROM private.team_hq_scoped_invitations WHERE invitee_email=lower(btrim(OLD.email));
 END IF;
 RETURN OLD;
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_forget_invitee() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER team_hq_forget_invitee BEFORE DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION private.team_hq_forget_invitee();

CREATE FUNCTION private.team_hq_scoped_eligible(p_actor uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT p_actor IS NOT NULL
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal')
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
$fn$;
CREATE FUNCTION private.team_hq_scoped_actor() RETURNS uuid
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR private.team_hq_scoped_eligible(auth.uid()) IS NOT TRUE
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN auth.uid();
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_owner(p_directory text,p_club uuid,p_actor uuid) RETURNS uuid
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT c.id FROM public.profile_claim_requests c
 WHERE c.entity_type='team' AND c.team_directory=p_directory AND c.entity_id=p_club
 AND c.requester_id=p_actor AND c.status='approved'
 AND private.team_hq_scoped_eligible(p_actor) IS TRUE
 AND CASE p_directory
 WHEN 'men' THEN EXISTS(SELECT FROM public.teams t WHERE t.id=p_club AND t.active IS TRUE AND t.basketball_type='mens')
 WHEN 'women' THEN EXISTS(SELECT FROM public.womens_teams t WHERE t.id=p_club AND t.active IS TRUE)
 ELSE false END
$fn$;

-- Each writer locks the claim before any invitation/grant row. Claim status
-- updates lock the same row and trigger revocation in that transaction.
CREATE FUNCTION private.team_hq_scoped_invite(p_directory text,p_club uuid,p_email text) RETURNS uuid
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; v uuid; e text:=lower(btrim(p_email));
 BEGIN
 IF e IS NULL OR char_length(e)>254 OR e !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid invitation' USING ERRCODE='22023'; END IF;
 c:=private.team_hq_scoped_owner(p_directory,p_club,a);
 IF c IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profile_claim_requests WHERE id=c FOR UPDATE;
 IF private.team_hq_scoped_owner(p_directory,p_club,a) IS DISTINCT FROM c THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM private.team_hq_scoped_invitations WHERE claim_id=c AND created_at>now()-interval '24 hours')>=20
 OR EXISTS(SELECT FROM private.team_hq_scoped_invitations WHERE claim_id=c AND invitee_email=e AND revoked_at IS NULL AND accepted_at IS NULL AND expires_at>now())
 THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='22023'; END IF;
 INSERT INTO private.team_hq_scoped_invitations(claim_id,invitee_email) VALUES(c,e) RETURNING id INTO v;
 RETURN v;
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_accept(p_invitation uuid) RETURNS uuid
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c public.profile_claim_requests%ROWTYPE; v private.team_hq_scoped_invitations%ROWTYPE; e text;
 BEGIN
 SELECT * INTO v FROM private.team_hq_scoped_invitations WHERE id=p_invitation;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM public.profile_claim_requests WHERE id=v.claim_id FOR UPDATE;
 IF NOT FOUND OR a=c.requester_id OR private.team_hq_scoped_owner(c.team_directory,c.entity_id,c.requester_id) IS DISTINCT FROM c.id THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO v FROM private.team_hq_scoped_invitations WHERE id=p_invitation AND claim_id=c.id FOR UPDATE;
 SELECT lower(btrim(email)) INTO e FROM auth.users WHERE id=a AND email_confirmed_at IS NOT NULL;
 IF v.id IS NULL OR v.revoked_at IS NOT NULL OR v.accepted_at IS NOT NULL OR v.expires_at<=clock_timestamp() OR e IS NULL OR e<>v.invitee_email THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO private.team_hq_scoped_grants(claim_id,user_id) VALUES(c.id,a)
 ON CONFLICT(claim_id,user_id) DO UPDATE SET accepted_at=now(),revoked_at=NULL;
 UPDATE private.team_hq_scoped_invitations SET accepted_at=now(),accepted_by=a WHERE id=v.id;
 RETURN c.id;
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_revoke(p_directory text,p_club uuid,p_target uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; e text;
 BEGIN
 c:=private.team_hq_scoped_owner(p_directory,p_club,a);
 IF c IS NULL OR p_target IS NULL OR a=p_target THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profile_claim_requests WHERE id=c FOR UPDATE;
 IF private.team_hq_scoped_owner(p_directory,p_club,a) IS DISTINCT FROM c THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT lower(btrim(email)) INTO e FROM auth.users WHERE id=p_target;
 UPDATE private.team_hq_scoped_grants SET revoked_at=clock_timestamp() WHERE claim_id=c AND user_id=p_target AND revoked_at IS NULL;
 UPDATE private.team_hq_scoped_invitations SET revoked_at=clock_timestamp() WHERE claim_id=c AND revoked_at IS NULL AND (accepted_by=p_target OR (accepted_at IS NULL AND invitee_email=e));
 RETURN true;
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.entity_type='team' AND OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved' THEN
 UPDATE private.team_hq_scoped_grants SET revoked_at=clock_timestamp() WHERE claim_id=OLD.id AND revoked_at IS NULL;
 UPDATE private.team_hq_scoped_invitations SET revoked_at=clock_timestamp() WHERE claim_id=OLD.id AND revoked_at IS NULL;
 END IF;
 RETURN NULL;
 END $fn$;
CREATE TRIGGER team_hq_scoped_claim_departed AFTER UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION private.team_hq_scoped_claim_departed();
REVOKE ALL ON FUNCTION private.team_hq_scoped_eligible(uuid),private.team_hq_scoped_actor(),private.team_hq_scoped_owner(text,uuid,uuid),private.team_hq_scoped_invite(text,uuid,text),private.team_hq_scoped_accept(uuid),private.team_hq_scoped_revoke(text,uuid,uuid),private.team_hq_scoped_claim_departed() FROM PUBLIC,anon,authenticated,service_role;
-- No grants, no public RPC, no approved-claim gate change, no live migration.
-- Internal transaction fence for subsequent roster, reply and moderation writers.
-- Returns the exact claim identity, not an unscoped club ID. Call in the same
-- transaction as the protected write; never cache or return this as a grant.
CREATE FUNCTION private.team_hq_scoped_lock_grant(p_directory text,p_club uuid) RETURNS uuid
 LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c public.profile_claim_requests%ROWTYPE;
 BEGIN
 IF p_directory IS NULL OR p_directory NOT IN ('men','women') OR p_club IS NULL THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 SELECT * INTO c FROM public.profile_claim_requests
 WHERE entity_type='team' AND team_directory=p_directory AND entity_id=p_club AND status='approved'
 FOR UPDATE;
 IF NOT FOUND OR private.team_hq_scoped_actor() IS DISTINCT FROM a
 OR private.team_hq_scoped_owner(p_directory,p_club,c.requester_id) IS DISTINCT FROM c.id
 OR (a<>c.requester_id AND NOT EXISTS(SELECT FROM private.team_hq_scoped_grants g WHERE g.claim_id=c.id AND g.user_id=a AND g.revoked_at IS NULL))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN c.id;
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_lock_grant(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Internal-only dispatcher: no application role can execute this candidate.
CREATE FUNCTION private.team_hq_scoped_execute(p_operation jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); op text; keys text[]; expected text[]; d text; club uuid; c uuid; result jsonb;
 BEGIN
 IF jsonb_typeof(p_operation) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 op:=p_operation->>'action';
 expected:=CASE op WHEN 'list_clubs' THEN ARRAY['action'] WHEN 'roster_clubs' THEN ARRAY['action'] WHEN 'roster_list' THEN ARRAY['action','clubId','directory']
 WHEN 'roster_create' THEN ARRAY['action','clubId','description','directory','season','title']
 WHEN 'roster_close' THEN ARRAY['action','clubId','directory','openingId']
 WHEN 'roster_set_expiry' THEN ARRAY['action','clubId','directory','expiresAt','openingId']
 WHEN 'list_staff' THEN ARRAY['action','clubId','directory'] WHEN 'invite' THEN ARRAY['action','clubId','directory','email'] WHEN 'accept' THEN ARRAY['action','invitationId'] WHEN 'revoke' THEN ARRAY['action','clubId','directory','userId'] ELSE NULL END;
 SELECT array_agg(k ORDER BY k) INTO keys FROM jsonb_object_keys(p_operation) k;
 IF expected IS NULL OR keys IS DISTINCT FROM expected OR EXISTS(SELECT FROM jsonb_each(p_operation) e WHERE jsonb_typeof(e.value)<>'string') THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 IF op='roster_clubs' THEN
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
 SELECT x.entity_id AS "clubId",x.team_directory AS directory FROM public.profile_claim_requests x
 WHERE x.entity_type='team' AND x.status='approved'
 AND (x.requester_id=a OR EXISTS(SELECT FROM private.team_hq_scoped_grants g WHERE g.claim_id=x.id AND g.user_id=a AND g.revoked_at IS NULL))
 AND private.team_hq_scoped_owner(x.team_directory,x.entity_id,x.requester_id)=x.id
 ORDER BY x.team_directory,x.entity_id LIMIT 100) q;
 RETURN result;
 END IF;
 IF op='list_clubs' THEN
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
 SELECT entity_id AS "clubId", team_directory AS directory FROM public.profile_claim_requests x
 WHERE x.requester_id=a AND x.entity_type='team' AND private.team_hq_scoped_owner(x.team_directory,x.entity_id,a)=x.id
 ORDER BY x.team_directory,x.entity_id LIMIT 100) q;
 RETURN result;
 END IF;
 IF op='accept' THEN
 c:=private.team_hq_scoped_accept((p_operation->>'invitationId')::uuid);
 SELECT jsonb_build_object('clubId',entity_id,'directory',team_directory) INTO result FROM public.profile_claim_requests WHERE id=c;
 RETURN result;
 END IF;
 d:=p_operation->>'directory'; club:=(p_operation->>'clubId')::uuid;
 IF d NOT IN ('men','women') THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF op='roster_list' THEN RETURN private.team_hq_scoped_roster_list(d,club); END IF;
 IF op='roster_create' THEN RETURN private.team_hq_scoped_roster_create(d,club,p_operation->>'title',p_operation->>'season',p_operation->>'description'); END IF;
 IF op='roster_close' THEN RETURN private.team_hq_scoped_roster_close(d,club,(p_operation->>'openingId')::uuid); END IF;
 IF op='roster_set_expiry' THEN
 IF (p_operation->>'expiresAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T23:59:59[.]999Z
 IF op='invite' THEN RETURN jsonb_build_object('invitationId',private.team_hq_scoped_invite(d,club,p_operation->>'email')); END IF;
 IF op='revoke' THEN RETURN to_jsonb(private.team_hq_scoped_revoke(d,club,(p_operation->>'userId')::uuid)); END IF;
 c:=private.team_hq_scoped_owner(d,club,a);
 IF c IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profile_claim_requests WHERE id=c FOR UPDATE;
 IF private.team_hq_scoped_owner(d,club,a) IS DISTINCT FROM c THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('staff',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT user_id AS "userId",accepted_at AS "acceptedAt" FROM private.team_hq_scoped_grants WHERE claim_id=c AND revoked_at IS NULL ORDER BY accepted_at DESC,user_id LIMIT 100) q),'[]'::jsonb),
 'invitations',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id AS "invitationId",invitee_email AS email,expires_at AS "expiresAt" FROM private.team_hq_scoped_invitations WHERE claim_id=c AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC,id LIMIT 100) q),'[]'::jsonb));
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- Claim-scoped roster opening writer. Internal only; public visibility,
-- historical retention, moderation and cutover are separate release gates.
CREATE TABLE private.team_hq_scoped_roster_openings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 claim_id uuid NOT NULL REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 3 AND 160),
 season text CHECK(char_length(season)<=80),
 description text CHECK(char_length(description)<=2000),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz,
 CHECK((status='closed')=(closed_at IS NOT NULL))
);
CREATE INDEX team_hq_scoped_roster_claim_idx ON private.team_hq_scoped_roster_openings(claim_id,status,created_at);
ALTER TABLE private.team_hq_scoped_roster_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_roster_openings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.team_hq_scoped_roster_openings FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.team_hq_scoped_roster_create(p_directory text,p_club uuid,p_title text,p_season text,p_description text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r private.team_hq_scoped_roster_openings%ROWTYPE;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 3 AND 160 OR char_length(p_season)>80 OR char_length(p_description)>2000 THEN
 RAISE EXCEPTION 'Invalid roster opening' USING ERRCODE='22023'; END IF;
 IF (SELECT count(*) FROM private.team_hq_scoped_roster_openings WHERE claim_id=c AND status='open')>=100 THEN RAISE EXCEPTION 'Roster opening limit reached' USING ERRCODE='22023'; END IF;
 INSERT INTO private.team_hq_scoped_roster_openings(claim_id,created_by,title,season,description)
 VALUES(c,a,btrim(p_title),nullif(btrim(p_season),''),nullif(btrim(p_description),'')) RETURNING * INTO r;
 RETURN jsonb_build_object('id',r.id,'clubId',p_club,'directory',p_directory,'title',r.title,'season',r.season,'description',r.description,'status',r.status,'createdAt',r.created_at,'expiresAt',r.expires_at);
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_roster_close(p_directory text,p_club uuid,p_opening uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r private.team_hq_scoped_roster_openings%ROWTYPE;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 -- Preserve the existing creator-only closing rule; never close another
 -- directory's opening, even if both clubs have the same external UUID.
 UPDATE private.team_hq_scoped_roster_openings SET status='closed',closed_at=clock_timestamp()
 WHERE id=p_opening AND claim_id=c AND created_by=a AND status='open' RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('id',r.id,'clubId',p_club,'directory',p_directory,'status',r.status);
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_roster_list(p_directory text,p_club uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE c uuid; result jsonb;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
 SELECT id,p_club AS "clubId",p_directory AS directory,title,season,description,status,created_at AS "createdAt",expires_at AS "expiresAt"
 FROM private.team_hq_scoped_roster_openings WHERE claim_id=c ORDER BY created_at DESC,id LIMIT 100) q;
 RETURN result;
 END $fn$;

-- Withdrawal closes existing openings permanently; reapproval does not reopen.
CREATE FUNCTION private.team_hq_scoped_roster_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.entity_type='team' AND OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved' THEN
 UPDATE private.team_hq_scoped_roster_openings SET status='closed',closed_at=clock_timestamp() WHERE claim_id=OLD.id AND status='open';
 END IF;
 RETURN NULL;
 END $fn$;
CREATE TRIGGER team_hq_scoped_roster_claim_departed AFTER UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION private.team_hq_scoped_roster_claim_departed();
REVOKE ALL ON FUNCTION private.team_hq_scoped_roster_create(text,uuid,text,text,text),private.team_hq_scoped_roster_close(text,uuid,uuid),private.team_hq_scoped_roster_list(text,uuid),private.team_hq_scoped_roster_claim_departed() FROM PUBLIC,anon,authenticated,service_role;
-- Private, pending-only official reply submission. The target tables have
-- independent review IDs; enforce the chosen directory with separate FKs.
-- No publish/read endpoint, no application role grants, no moderation bypass.
CREATE TABLE private.team_hq_scoped_review_replies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 claim_id uuid NOT NULL REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 responder_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 men_review_id uuid UNIQUE REFERENCES public.reviews(id) ON DELETE CASCADE,
 women_review_id uuid UNIQUE REFERENCES public.womens_team_reviews(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(btrim(body)) BETWEEN 1 AND 2000),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((men_review_id IS NULL)<>(women_review_id IS NULL))
);
ALTER TABLE private.team_hq_scoped_review_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_review_replies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.team_hq_scoped_review_replies FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.team_hq_scoped_reply_submit(p_directory text,p_club uuid,p_review uuid,p_body text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r uuid;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 IF p_review IS NULL OR p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 2000 THEN
 RAISE EXCEPTION 'Invalid reply' USING ERRCODE='22023'; END IF;
 -- Staff eligibility alone does not confer paid review access.
 IF private.is_active_subscriber() IS NOT TRUE THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_directory='men' THEN
  PERFORM 1 FROM public.reviews WHERE id=p_review AND team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO private.team_hq_scoped_review_replies(claim_id,responder_id,men_review_id,body) VALUES(c,a,p_review,btrim(p_body)) RETURNING id INTO r;
 ELSE
  PERFORM 1 FROM public.womens_team_reviews WHERE id=p_review AND womens_team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO private.team_hq_scoped_review_replies(claim_id,responder_id,women_review_id,body) VALUES(c,a,p_review,btrim(p_body)) RETURNING id INTO r;
 END IF;
 RETURN jsonb_build_object('id',r,'directory',p_directory,'clubId',p_club,'reviewId',p_review,'state','pending');
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_reply_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.entity_type='team' AND OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved' THEN
 UPDATE private.team_hq_scoped_review_replies SET state='withdrawn' WHERE claim_id=OLD.id AND state='pending';
 END IF;
 RETURN NULL;
 END $fn$;
CREATE TRIGGER team_hq_scoped_reply_claim_departed AFTER UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION private.team_hq_scoped_reply_claim_departed();
REVOKE ALL ON FUNCTION private.team_hq_scoped_reply_submit(text,uuid,uuid,text),private.team_hq_scoped_reply_claim_departed() FROM PUBLIC,anon,authenticated,service_role;
-- Internal moderation writer for existing, unambiguously mapped groups.
-- A colliding women's UUID is NOT a valid mirror of the men's canonical row.
-- It remains held until independent group identity migration is accepted.
CREATE TABLE private.team_hq_scoped_moderation_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 claim_id uuid REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.team_fan_group_posts(id) ON DELETE CASCADE,
 action text NOT NULL CHECK(action IN ('pin','remove')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.team_hq_scoped_moderation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_moderation_log FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.team_hq_scoped_moderation_log FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.team_hq_scoped_moderate_post(p_directory text,p_club uuid,p_post uuid,p_action text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=auth.uid(); c uuid; image_path text;
 BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 -- Lock the appointment used for authorization so revocation serializes with the mutation.
 PERFORM 1 FROM public.team_fan_group_moderators m WHERE m.team_id=p_club AND m.user_id=a
 AND m.moderator_type IN ('platform','fan_co_moderator') FOR SHARE;
 IF NOT FOUND THEN
  PERFORM 1 FROM public.admin_roles r WHERE r.user_id=a AND r.role='admin' FOR SHARE;
  IF NOT FOUND THEN
   PERFORM 1 FROM public.admin_roles r JOIN public.team_fan_group_moderators m ON m.team_id=p_club AND m.moderator_type='platform'
   WHERE r.user_id=a AND r.role='moderator' FOR SHARE OF r,m;
   IF NOT FOUND THEN c:=private.team_hq_scoped_lock_grant(p_directory,p_club); END IF;
  END IF;
 END IF;
 IF p_post IS NULL OR p_action IS NULL OR p_action NOT IN ('pin','remove') THEN RAISE EXCEPTION 'Invalid moderation request' USING ERRCODE='22023'; END IF;
 -- Resolve the actual backing row. Do not assume that a women's UUID
 -- identifies a women's group when the mirror insert encountered a conflict.
 PERFORM 1 FROM public.teams t WHERE t.id=p_club AND t.active IS TRUE AND
 ((p_directory='men' AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror')
 OR (p_directory='women' AND t.basketball_type='womens' AND t.source='womens_teams_mirror')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.team_fan_groups g WHERE g.team_id=p_club FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT p.image_url INTO image_path FROM public.team_fan_group_posts p WHERE p.id=p_post AND p.team_id=p_club AND p.status='published' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='pin' THEN
  UPDATE public.team_fan_group_posts SET is_pinned=false WHERE team_id=p_club AND status='published' AND is_pinned AND id<>p_post;
  UPDATE public.team_fan_group_posts SET is_pinned=true WHERE id=p_post AND team_id=p_club AND status='published';
 ELSE
  UPDATE public.team_fan_group_posts SET status='removed',is_pinned=false WHERE id=p_post AND team_id=p_club AND status='published';
 END IF;
 INSERT INTO private.team_hq_scoped_moderation_log(claim_id,actor_id,post_id,action) VALUES(c,a,p_post,p_action);
 RETURN jsonb_build_object('postId',p_post,'clubId',p_club,'directory',p_directory,'action',p_action,'removedImage',CASE WHEN p_action='remove' THEN image_path END);
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_moderate_post(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
-- Review-only versioned RPC contract. Neither layer receives an application
-- role grant. The definer boundary is private and rechecks the request actor.
CREATE FUNCTION private.team_hq_scoped_staff_authorized(p_operation jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 PERFORM private.team_hq_scoped_actor();
 RETURN private.team_hq_scoped_execute(p_operation);
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_staff_authorized(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.team_hq_scoped_staff_execute(p_operation jsonb) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_staff_authorized(p_operation)
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_scoped_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- Check visibility under the caller's existing review policies. Keep both
-- entry points closed pending real-schema acceptance and cutover.
CREATE FUNCTION public.team_hq_scoped_reply(p_directory text,p_club uuid,p_review uuid,p_body text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 BEGIN
 IF p_directory='men' THEN
  PERFORM 1 FROM public.reviews WHERE id=p_review AND team_id=p_club AND status='approved';
 ELSIF p_directory='women' THEN
  PERFORM 1 FROM public.womens_team_reviews WHERE id=p_review AND womens_team_id=p_club AND status='approved';
 ELSE RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN private.team_hq_scoped_reply_authorized(p_directory,p_club,p_review,p_body);
 END $fn$;
CREATE FUNCTION private.team_hq_scoped_reply_authorized(text,uuid,uuid,text) RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_reply_submit($1,$2,$3,$4)
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_scoped_reply(text,uuid,uuid,text),private.team_hq_scoped_reply_authorized(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.team_hq_group_post_authorized(p_club uuid,p_post uuid,p_action text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 DECLARE d text;
 BEGIN
 SELECT CASE WHEN basketball_type='mens' AND source IS DISTINCT FROM 'womens_teams_mirror' THEN 'men'
             WHEN basketball_type='womens' AND source='womens_teams_mirror' THEN 'women' END INTO d
 FROM public.teams WHERE id=p_club AND active IS TRUE;
 IF d IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN private.team_hq_scoped_moderate_post(d,p_club,p_post,p_action);
 END $fn$;
CREATE FUNCTION public.team_hq_moderate_group_post(p_club uuid,p_post uuid,p_action text) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_group_post_authorized(p_club,p_post,p_action)
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_moderate_group_post(uuid,uuid,text),private.team_hq_group_post_authorized(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Sprint additions (2026-12-10): roster expiry + public read path, official
-- reply moderation/publication lifecycle, and a directory-aware manage check
-- for FanFeed authorization. Same rules as the rest of this candidate:
-- internal functions only, every application grant revoked, rehearsal-only.
ALTER TABLE private.team_hq_scoped_roster_openings ADD COLUMN expires_at timestamptz CHECK(expires_at IS NULL OR isfinite(expires_at));
-- No created_at ordering constraint on expires_at: an expiry in the past is
-- meaningful (the opening is simply no longer publicly listed), and the
-- public read path filters on expires_at>now().
CREATE INDEX team_hq_scoped_roster_public_idx ON private.team_hq_scoped_roster_openings(claim_id,expires_at) WHERE status='open';

CREATE FUNCTION private.team_hq_scoped_roster_set_expiry(p_directory text,p_club uuid,p_opening uuid,p_expires_at timestamptz) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r private.team_hq_scoped_roster_openings%ROWTYPE;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 -- Creator-only, mirroring roster_close: staff grants cannot retime an
 -- opening they did not create, and another directory's opening is invisible.
 UPDATE private.team_hq_scoped_roster_openings SET expires_at=p_expires_at
 WHERE id=p_opening AND claim_id=c AND created_by=a AND status='open' RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('id',r.id,'clubId',p_club,'directory',p_directory,'status',r.status,'expiresAt',r.expires_at);
 END $fn$;

-- Public visibility: only open, unexpired openings of a currently approved
-- claim are listed, with no creator identity and no staff scope required.
-- The wrapper stays revoked; the EXECUTE grant is a cutover decision.
CREATE FUNCTION private.team_hq_scoped_roster_list_public(p_directory text,p_club uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE c uuid; result jsonb;
 BEGIN
 IF p_directory IS NULL OR p_directory NOT IN ('men','women') OR p_club IS NULL THEN RETURN '[]'::jsonb; END IF;
 SELECT c0.id INTO c FROM public.profile_claim_requests c0
 WHERE c0.entity_type='team' AND c0.team_directory=p_directory AND c0.entity_id=p_club AND c0.status='approved'
 AND private.team_hq_scoped_owner(p_directory,p_club,c0.requester_id)=c0.id;
 IF c IS NULL THEN RETURN '[]'::jsonb; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
 SELECT id,p_club AS "clubId",p_directory AS directory,title,season,description,created_at AS "createdAt",expires_at AS "expiresAt"
 FROM private.team_hq_scoped_roster_openings
 WHERE claim_id=c AND status='open' AND (expires_at IS NULL OR expires_at>now())
 ORDER BY created_at DESC,id LIMIT 100) q;
 RETURN result;
 END $fn$;
CREATE FUNCTION public.team_hq_roster_openings(p_directory text,p_club uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_roster_list_public($1,$2)
$fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_roster_set_expiry(text,uuid,uuid,timestamptz),private.team_hq_scoped_roster_list_public(text,uuid),public.team_hq_roster_openings(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Official reply moderation + publication. A platform admin/moderator (the
-- same session/MFA gate as group moderation) moves a pending reply to
-- published or rejected exactly once; claim loss withdraws published replies
-- as well as pending ones. Published replies are readable through the
-- directory-scoped read below, which re-checks review visibility and the
-- bilateral block predicate used at submission time.
ALTER TABLE private.team_hq_scoped_review_replies ADD COLUMN moderated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE private.team_hq_scoped_review_replies ADD COLUMN moderated_at timestamptz;
ALTER TABLE private.team_hq_scoped_review_replies DROP CONSTRAINT team_hq_scoped_review_replies_state_check;
ALTER TABLE private.team_hq_scoped_review_replies ADD CONSTRAINT team_hq_scoped_review_replies_state_check CHECK(state IN ('pending','published','rejected','withdrawn'));

CREATE FUNCTION private.team_hq_scoped_reply_moderate(p_directory text,p_club uuid,p_reply uuid,p_decision text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=auth.uid(); r private.team_hq_scoped_review_replies%ROWTYPE;
 BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.admin_roles ar WHERE ar.user_id=a AND ar.role IN ('admin','moderator') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_decision IS NULL OR p_decision NOT IN ('published','rejected') THEN RAISE EXCEPTION 'Invalid moderation decision' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM private.team_hq_scoped_review_replies WHERE id=p_reply FOR UPDATE;
 IF NOT FOUND OR r.state<>'pending' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.id=r.claim_id AND c.entity_type='team' AND c.team_directory=p_directory AND c.entity_id=p_club) THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 UPDATE private.team_hq_scoped_review_replies SET state=p_decision,moderated_by=a,moderated_at=clock_timestamp() WHERE id=p_reply RETURNING * INTO r;
 RETURN jsonb_build_object('id',r.id,'directory',p_directory,'clubId',p_club,'state',r.state);
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_reply_published(p_directory text,p_club uuid,p_review uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE r private.team_hq_scoped_review_replies%ROWTYPE;
 BEGIN
 IF p_directory='men' THEN
  PERFORM 1 FROM public.reviews WHERE id=p_review AND team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE;
 ELSIF p_directory='women' THEN
  PERFORM 1 FROM public.womens_team_reviews WHERE id=p_review AND womens_team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE;
 ELSE RETURN NULL; END IF;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO r FROM private.team_hq_scoped_review_replies
 WHERE state='published' AND ((p_directory='men' AND men_review_id=p_review) OR (p_directory='women' AND women_review_id=p_review));
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('id',r.id,'directory',p_directory,'clubId',p_club,'reviewId',p_review,'body',r.body,'state',r.state,'publishedAt',r.moderated_at);
 END $fn$;
CREATE FUNCTION public.team_hq_review_reply(p_directory text,p_club uuid,p_review uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_reply_published($1,$2,$3)
$fn$;
CREATE OR REPLACE FUNCTION private.team_hq_scoped_reply_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.entity_type='team' AND OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved' THEN
 UPDATE private.team_hq_scoped_review_replies SET state='withdrawn' WHERE claim_id=OLD.id AND state IN ('pending','published');
 END IF;
 RETURN NULL;
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_reply_moderate(text,uuid,uuid,text),private.team_hq_scoped_reply_published(text,uuid,uuid),public.team_hq_review_reply(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Directory-aware manage check for FanFeed authorization. Boolean and
-- non-raising: the caller is the exact claim owner or holds a non-revoked
-- grant on the exact directory claim. Replaces the men-only authorization
-- probe on the scoped FanFeed path; the legacy path is untouched.
CREATE FUNCTION private.team_hq_scoped_can_manage(p_directory text,p_club uuid) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid; c uuid;
 BEGIN
 IF p_directory IS NULL OR p_directory NOT IN ('men','women') OR p_club IS NULL THEN RETURN false; END IF;
 BEGIN a:=private.team_hq_scoped_actor(); EXCEPTION WHEN insufficient_privilege THEN RETURN false; END;
 SELECT c0.id INTO c FROM public.profile_claim_requests c0
 WHERE c0.entity_type='team' AND c0.team_directory=p_directory AND c0.entity_id=p_club AND c0.status='approved'
 AND private.team_hq_scoped_owner(p_directory,p_club,c0.requester_id)=c0.id;
 IF c IS NULL THEN RETURN false; END IF;
 RETURN EXISTS(SELECT FROM public.profile_claim_requests WHERE id=c AND requester_id=a)
 OR EXISTS(SELECT FROM private.team_hq_scoped_grants g WHERE g.claim_id=c AND g.user_id=a AND g.revoked_at IS NULL);
 END $fn$;
CREATE FUNCTION public.team_hq_can_manage(p_directory text,p_club uuid) RETURNS boolean
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_can_manage($1,$2)
$fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_can_manage(text,uuid),public.team_hq_can_manage(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
 THEN RAISE EXCEPTION 'Invalid expiry timestamp' USING ERRCODE='22023'; END IF;
 RETURN private.team_hq_scoped_roster_set_expiry(d,club,(p_operation->>'openingId')::uuid,(p_operation->>'expiresAt')::timestamptz); END IF;
 IF op='invite' THEN RETURN jsonb_build_object('invitationId',private.team_hq_scoped_invite(d,club,p_operation->>'email')); END IF;
 IF op='revoke' THEN RETURN to_jsonb(private.team_hq_scoped_revoke(d,club,(p_operation->>'userId')::uuid)); END IF;
 c:=private.team_hq_scoped_owner(d,club,a);
 IF c IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profile_claim_requests WHERE id=c FOR UPDATE;
 IF private.team_hq_scoped_owner(d,club,a) IS DISTINCT FROM c THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('staff',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT user_id AS "userId",accepted_at AS "acceptedAt" FROM private.team_hq_scoped_grants WHERE claim_id=c AND revoked_at IS NULL ORDER BY accepted_at DESC,user_id LIMIT 100) q),'[]'::jsonb),
 'invitations',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id AS "invitationId",invitee_email AS email,expires_at AS "expiresAt" FROM private.team_hq_scoped_invitations WHERE claim_id=c AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC,id LIMIT 100) q),'[]'::jsonb));
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- Claim-scoped roster opening writer. Internal only; public visibility,
-- historical retention, moderation and cutover are separate release gates.
CREATE TABLE private.team_hq_scoped_roster_openings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 claim_id uuid NOT NULL REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 3 AND 160),
 season text CHECK(char_length(season)<=80),
 description text CHECK(char_length(description)<=2000),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz,
 CHECK((status='closed')=(closed_at IS NOT NULL))
);
CREATE INDEX team_hq_scoped_roster_claim_idx ON private.team_hq_scoped_roster_openings(claim_id,status,created_at);
ALTER TABLE private.team_hq_scoped_roster_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_roster_openings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.team_hq_scoped_roster_openings FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.team_hq_scoped_roster_create(p_directory text,p_club uuid,p_title text,p_season text,p_description text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r private.team_hq_scoped_roster_openings%ROWTYPE;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 3 AND 160 OR char_length(p_season)>80 OR char_length(p_description)>2000 THEN
 RAISE EXCEPTION 'Invalid roster opening' USING ERRCODE='22023'; END IF;
 IF (SELECT count(*) FROM private.team_hq_scoped_roster_openings WHERE claim_id=c AND status='open')>=100 THEN RAISE EXCEPTION 'Roster opening limit reached' USING ERRCODE='22023'; END IF;
 INSERT INTO private.team_hq_scoped_roster_openings(claim_id,created_by,title,season,description)
 VALUES(c,a,btrim(p_title),nullif(btrim(p_season),''),nullif(btrim(p_description),'')) RETURNING * INTO r;
 RETURN jsonb_build_object('id',r.id,'clubId',p_club,'directory',p_directory,'title',r.title,'season',r.season,'description',r.description,'status',r.status,'createdAt',r.created_at,'expiresAt',r.expires_at);
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_roster_close(p_directory text,p_club uuid,p_opening uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r private.team_hq_scoped_roster_openings%ROWTYPE;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 -- Preserve the existing creator-only closing rule; never close another
 -- directory's opening, even if both clubs have the same external UUID.
 UPDATE private.team_hq_scoped_roster_openings SET status='closed',closed_at=clock_timestamp()
 WHERE id=p_opening AND claim_id=c AND created_by=a AND status='open' RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('id',r.id,'clubId',p_club,'directory',p_directory,'status',r.status);
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_roster_list(p_directory text,p_club uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE c uuid; result jsonb;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
 SELECT id,p_club AS "clubId",p_directory AS directory,title,season,description,status,created_at AS "createdAt",expires_at AS "expiresAt"
 FROM private.team_hq_scoped_roster_openings WHERE claim_id=c ORDER BY created_at DESC,id LIMIT 100) q;
 RETURN result;
 END $fn$;

-- Withdrawal closes existing openings permanently; reapproval does not reopen.
CREATE FUNCTION private.team_hq_scoped_roster_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.entity_type='team' AND OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved' THEN
 UPDATE private.team_hq_scoped_roster_openings SET status='closed',closed_at=clock_timestamp() WHERE claim_id=OLD.id AND status='open';
 END IF;
 RETURN NULL;
 END $fn$;
CREATE TRIGGER team_hq_scoped_roster_claim_departed AFTER UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION private.team_hq_scoped_roster_claim_departed();
REVOKE ALL ON FUNCTION private.team_hq_scoped_roster_create(text,uuid,text,text,text),private.team_hq_scoped_roster_close(text,uuid,uuid),private.team_hq_scoped_roster_list(text,uuid),private.team_hq_scoped_roster_claim_departed() FROM PUBLIC,anon,authenticated,service_role;
-- Private, pending-only official reply submission. The target tables have
-- independent review IDs; enforce the chosen directory with separate FKs.
-- No publish/read endpoint, no application role grants, no moderation bypass.
CREATE TABLE private.team_hq_scoped_review_replies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 claim_id uuid NOT NULL REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 responder_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 men_review_id uuid UNIQUE REFERENCES public.reviews(id) ON DELETE CASCADE,
 women_review_id uuid UNIQUE REFERENCES public.womens_team_reviews(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(btrim(body)) BETWEEN 1 AND 2000),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((men_review_id IS NULL)<>(women_review_id IS NULL))
);
ALTER TABLE private.team_hq_scoped_review_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_review_replies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.team_hq_scoped_review_replies FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.team_hq_scoped_reply_submit(p_directory text,p_club uuid,p_review uuid,p_body text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r uuid;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 IF p_review IS NULL OR p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 2000 THEN
 RAISE EXCEPTION 'Invalid reply' USING ERRCODE='22023'; END IF;
 -- Staff eligibility alone does not confer paid review access.
 IF private.is_active_subscriber() IS NOT TRUE THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_directory='men' THEN
  PERFORM 1 FROM public.reviews WHERE id=p_review AND team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO private.team_hq_scoped_review_replies(claim_id,responder_id,men_review_id,body) VALUES(c,a,p_review,btrim(p_body)) RETURNING id INTO r;
 ELSE
  PERFORM 1 FROM public.womens_team_reviews WHERE id=p_review AND womens_team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO private.team_hq_scoped_review_replies(claim_id,responder_id,women_review_id,body) VALUES(c,a,p_review,btrim(p_body)) RETURNING id INTO r;
 END IF;
 RETURN jsonb_build_object('id',r,'directory',p_directory,'clubId',p_club,'reviewId',p_review,'state','pending');
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_reply_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.entity_type='team' AND OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved' THEN
 UPDATE private.team_hq_scoped_review_replies SET state='withdrawn' WHERE claim_id=OLD.id AND state='pending';
 END IF;
 RETURN NULL;
 END $fn$;
CREATE TRIGGER team_hq_scoped_reply_claim_departed AFTER UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION private.team_hq_scoped_reply_claim_departed();
REVOKE ALL ON FUNCTION private.team_hq_scoped_reply_submit(text,uuid,uuid,text),private.team_hq_scoped_reply_claim_departed() FROM PUBLIC,anon,authenticated,service_role;
-- Internal moderation writer for existing, unambiguously mapped groups.
-- A colliding women's UUID is NOT a valid mirror of the men's canonical row.
-- It remains held until independent group identity migration is accepted.
CREATE TABLE private.team_hq_scoped_moderation_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 claim_id uuid REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.team_fan_group_posts(id) ON DELETE CASCADE,
 action text NOT NULL CHECK(action IN ('pin','remove')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.team_hq_scoped_moderation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.team_hq_scoped_moderation_log FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.team_hq_scoped_moderation_log FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.team_hq_scoped_moderate_post(p_directory text,p_club uuid,p_post uuid,p_action text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=auth.uid(); c uuid; image_path text;
 BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 -- Lock the appointment used for authorization so revocation serializes with the mutation.
 PERFORM 1 FROM public.team_fan_group_moderators m WHERE m.team_id=p_club AND m.user_id=a
 AND m.moderator_type IN ('platform','fan_co_moderator') FOR SHARE;
 IF NOT FOUND THEN
  PERFORM 1 FROM public.admin_roles r WHERE r.user_id=a AND r.role='admin' FOR SHARE;
  IF NOT FOUND THEN
   PERFORM 1 FROM public.admin_roles r JOIN public.team_fan_group_moderators m ON m.team_id=p_club AND m.moderator_type='platform'
   WHERE r.user_id=a AND r.role='moderator' FOR SHARE OF r,m;
   IF NOT FOUND THEN c:=private.team_hq_scoped_lock_grant(p_directory,p_club); END IF;
  END IF;
 END IF;
 IF p_post IS NULL OR p_action IS NULL OR p_action NOT IN ('pin','remove') THEN RAISE EXCEPTION 'Invalid moderation request' USING ERRCODE='22023'; END IF;
 -- Resolve the actual backing row. Do not assume that a women's UUID
 -- identifies a women's group when the mirror insert encountered a conflict.
 PERFORM 1 FROM public.teams t WHERE t.id=p_club AND t.active IS TRUE AND
 ((p_directory='men' AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror')
 OR (p_directory='women' AND t.basketball_type='womens' AND t.source='womens_teams_mirror')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.team_fan_groups g WHERE g.team_id=p_club FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT p.image_url INTO image_path FROM public.team_fan_group_posts p WHERE p.id=p_post AND p.team_id=p_club AND p.status='published' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='pin' THEN
  UPDATE public.team_fan_group_posts SET is_pinned=false WHERE team_id=p_club AND status='published' AND is_pinned AND id<>p_post;
  UPDATE public.team_fan_group_posts SET is_pinned=true WHERE id=p_post AND team_id=p_club AND status='published';
 ELSE
  UPDATE public.team_fan_group_posts SET status='removed',is_pinned=false WHERE id=p_post AND team_id=p_club AND status='published';
 END IF;
 INSERT INTO private.team_hq_scoped_moderation_log(claim_id,actor_id,post_id,action) VALUES(c,a,p_post,p_action);
 RETURN jsonb_build_object('postId',p_post,'clubId',p_club,'directory',p_directory,'action',p_action,'removedImage',CASE WHEN p_action='remove' THEN image_path END);
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_moderate_post(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
-- Review-only versioned RPC contract. Neither layer receives an application
-- role grant. The definer boundary is private and rechecks the request actor.
CREATE FUNCTION private.team_hq_scoped_staff_authorized(p_operation jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 PERFORM private.team_hq_scoped_actor();
 RETURN private.team_hq_scoped_execute(p_operation);
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_staff_authorized(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.team_hq_scoped_staff_execute(p_operation jsonb) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_staff_authorized(p_operation)
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_scoped_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- Check visibility under the caller's existing review policies. Keep both
-- entry points closed pending real-schema acceptance and cutover.
CREATE FUNCTION public.team_hq_scoped_reply(p_directory text,p_club uuid,p_review uuid,p_body text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 BEGIN
 IF p_directory='men' THEN
  PERFORM 1 FROM public.reviews WHERE id=p_review AND team_id=p_club AND status='approved';
 ELSIF p_directory='women' THEN
  PERFORM 1 FROM public.womens_team_reviews WHERE id=p_review AND womens_team_id=p_club AND status='approved';
 ELSE RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN private.team_hq_scoped_reply_authorized(p_directory,p_club,p_review,p_body);
 END $fn$;
CREATE FUNCTION private.team_hq_scoped_reply_authorized(text,uuid,uuid,text) RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_reply_submit($1,$2,$3,$4)
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_scoped_reply(text,uuid,uuid,text),private.team_hq_scoped_reply_authorized(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.team_hq_group_post_authorized(p_club uuid,p_post uuid,p_action text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 DECLARE d text;
 BEGIN
 SELECT CASE WHEN basketball_type='mens' AND source IS DISTINCT FROM 'womens_teams_mirror' THEN 'men'
             WHEN basketball_type='womens' AND source='womens_teams_mirror' THEN 'women' END INTO d
 FROM public.teams WHERE id=p_club AND active IS TRUE;
 IF d IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN private.team_hq_scoped_moderate_post(d,p_club,p_post,p_action);
 END $fn$;
CREATE FUNCTION public.team_hq_moderate_group_post(p_club uuid,p_post uuid,p_action text) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_group_post_authorized(p_club,p_post,p_action)
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_moderate_group_post(uuid,uuid,text),private.team_hq_group_post_authorized(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Sprint additions (2026-12-10): roster expiry + public read path, official
-- reply moderation/publication lifecycle, and a directory-aware manage check
-- for FanFeed authorization. Same rules as the rest of this candidate:
-- internal functions only, every application grant revoked, rehearsal-only.
ALTER TABLE private.team_hq_scoped_roster_openings ADD COLUMN expires_at timestamptz CHECK(expires_at IS NULL OR isfinite(expires_at));
-- No created_at ordering constraint on expires_at: an expiry in the past is
-- meaningful (the opening is simply no longer publicly listed), and the
-- public read path filters on expires_at>now().
CREATE INDEX team_hq_scoped_roster_public_idx ON private.team_hq_scoped_roster_openings(claim_id,expires_at) WHERE status='open';

CREATE FUNCTION private.team_hq_scoped_roster_set_expiry(p_directory text,p_club uuid,p_opening uuid,p_expires_at timestamptz) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=private.team_hq_scoped_actor(); c uuid; r private.team_hq_scoped_roster_openings%ROWTYPE;
 BEGIN
 c:=private.team_hq_scoped_lock_grant(p_directory,p_club);
 -- Creator-only, mirroring roster_close: staff grants cannot retime an
 -- opening they did not create, and another directory's opening is invisible.
 UPDATE private.team_hq_scoped_roster_openings SET expires_at=p_expires_at
 WHERE id=p_opening AND claim_id=c AND created_by=a AND status='open' RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('id',r.id,'clubId',p_club,'directory',p_directory,'status',r.status,'expiresAt',r.expires_at);
 END $fn$;

-- Public visibility: only open, unexpired openings of a currently approved
-- claim are listed, with no creator identity and no staff scope required.
-- The wrapper stays revoked; the EXECUTE grant is a cutover decision.
CREATE FUNCTION private.team_hq_scoped_roster_list_public(p_directory text,p_club uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE c uuid; result jsonb;
 BEGIN
 IF p_directory IS NULL OR p_directory NOT IN ('men','women') OR p_club IS NULL THEN RETURN '[]'::jsonb; END IF;
 SELECT c0.id INTO c FROM public.profile_claim_requests c0
 WHERE c0.entity_type='team' AND c0.team_directory=p_directory AND c0.entity_id=p_club AND c0.status='approved'
 AND private.team_hq_scoped_owner(p_directory,p_club,c0.requester_id)=c0.id;
 IF c IS NULL THEN RETURN '[]'::jsonb; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
 SELECT id,p_club AS "clubId",p_directory AS directory,title,season,description,created_at AS "createdAt",expires_at AS "expiresAt"
 FROM private.team_hq_scoped_roster_openings
 WHERE claim_id=c AND status='open' AND (expires_at IS NULL OR expires_at>now())
 ORDER BY created_at DESC,id LIMIT 100) q;
 RETURN result;
 END $fn$;
CREATE FUNCTION public.team_hq_roster_openings(p_directory text,p_club uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_roster_list_public($1,$2)
$fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_roster_set_expiry(text,uuid,uuid,timestamptz),private.team_hq_scoped_roster_list_public(text,uuid),public.team_hq_roster_openings(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Official reply moderation + publication. A platform admin/moderator (the
-- same session/MFA gate as group moderation) moves a pending reply to
-- published or rejected exactly once; claim loss withdraws published replies
-- as well as pending ones. Published replies are readable through the
-- directory-scoped read below, which re-checks review visibility and the
-- bilateral block predicate used at submission time.
ALTER TABLE private.team_hq_scoped_review_replies ADD COLUMN moderated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE private.team_hq_scoped_review_replies ADD COLUMN moderated_at timestamptz;
ALTER TABLE private.team_hq_scoped_review_replies DROP CONSTRAINT team_hq_scoped_review_replies_state_check;
ALTER TABLE private.team_hq_scoped_review_replies ADD CONSTRAINT team_hq_scoped_review_replies_state_check CHECK(state IN ('pending','published','rejected','withdrawn'));

CREATE FUNCTION private.team_hq_scoped_reply_moderate(p_directory text,p_club uuid,p_reply uuid,p_decision text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid:=auth.uid(); r private.team_hq_scoped_review_replies%ROWTYPE;
 BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.admin_roles ar WHERE ar.user_id=a AND ar.role IN ('admin','moderator') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_decision IS NULL OR p_decision NOT IN ('published','rejected') THEN RAISE EXCEPTION 'Invalid moderation decision' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM private.team_hq_scoped_review_replies WHERE id=p_reply FOR UPDATE;
 IF NOT FOUND OR r.state<>'pending' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.id=r.claim_id AND c.entity_type='team' AND c.team_directory=p_directory AND c.entity_id=p_club) THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 UPDATE private.team_hq_scoped_review_replies SET state=p_decision,moderated_by=a,moderated_at=clock_timestamp() WHERE id=p_reply RETURNING * INTO r;
 RETURN jsonb_build_object('id',r.id,'directory',p_directory,'clubId',p_club,'state',r.state);
 END $fn$;

CREATE FUNCTION private.team_hq_scoped_reply_published(p_directory text,p_club uuid,p_review uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE r private.team_hq_scoped_review_replies%ROWTYPE;
 BEGIN
 IF p_directory='men' THEN
  PERFORM 1 FROM public.reviews WHERE id=p_review AND team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE;
 ELSIF p_directory='women' THEN
  PERFORM 1 FROM public.womens_team_reviews WHERE id=p_review AND womens_team_id=p_club AND status='approved' AND private.hoopfeed_share_sender_unblocked(author_id) IS TRUE;
 ELSE RETURN NULL; END IF;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO r FROM private.team_hq_scoped_review_replies
 WHERE state='published' AND ((p_directory='men' AND men_review_id=p_review) OR (p_directory='women' AND women_review_id=p_review));
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('id',r.id,'directory',p_directory,'clubId',p_club,'reviewId',p_review,'body',r.body,'state',r.state,'publishedAt',r.moderated_at);
 END $fn$;
CREATE FUNCTION public.team_hq_review_reply(p_directory text,p_club uuid,p_review uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_reply_published($1,$2,$3)
$fn$;
CREATE OR REPLACE FUNCTION private.team_hq_scoped_reply_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.entity_type='team' AND OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved' THEN
 UPDATE private.team_hq_scoped_review_replies SET state='withdrawn' WHERE claim_id=OLD.id AND state IN ('pending','published');
 END IF;
 RETURN NULL;
 END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_reply_moderate(text,uuid,uuid,text),private.team_hq_scoped_reply_published(text,uuid,uuid),public.team_hq_review_reply(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Directory-aware manage check for FanFeed authorization. Boolean and
-- non-raising: the caller is the exact claim owner or holds a non-revoked
-- grant on the exact directory claim. Replaces the men-only authorization
-- probe on the scoped FanFeed path; the legacy path is untouched.
CREATE FUNCTION private.team_hq_scoped_can_manage(p_directory text,p_club uuid) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 DECLARE a uuid; c uuid;
 BEGIN
 IF p_directory IS NULL OR p_directory NOT IN ('men','women') OR p_club IS NULL THEN RETURN false; END IF;
 BEGIN a:=private.team_hq_scoped_actor(); EXCEPTION WHEN insufficient_privilege THEN RETURN false; END;
 SELECT c0.id INTO c FROM public.profile_claim_requests c0
 WHERE c0.entity_type='team' AND c0.team_directory=p_directory AND c0.entity_id=p_club AND c0.status='approved'
 AND private.team_hq_scoped_owner(p_directory,p_club,c0.requester_id)=c0.id;
 IF c IS NULL THEN RETURN false; END IF;
 RETURN EXISTS(SELECT FROM public.profile_claim_requests WHERE id=c AND requester_id=a)
 OR EXISTS(SELECT FROM private.team_hq_scoped_grants g WHERE g.claim_id=c AND g.user_id=a AND g.revoked_at IS NULL);
 END $fn$;
CREATE FUNCTION public.team_hq_can_manage(p_directory text,p_club uuid) RETURNS boolean
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.team_hq_scoped_can_manage($1,$2)
$fn$;
REVOKE ALL ON FUNCTION private.team_hq_scoped_can_manage(text,uuid),public.team_hq_can_manage(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
