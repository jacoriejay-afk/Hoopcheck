-- Serialize claim changes with invitation acceptance, creation, revocation and the moderated writer.
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_claim_lifetime_fence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE club uuid;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.entity_type='team' AND OLD.team_directory='men' THEN club:=OLD.entity_id; END IF;
 ELSE
  IF NEW.entity_type='team' AND coalesce(NEW.team_directory,'men')='men' THEN club:=NEW.entity_id; END IF;
 END IF;
 IF club IS NOT NULL THEN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('team-hq:'||club::text,0));
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_claim_lifetime_fence() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER team_hq_claim_lifetime_fence BEFORE INSERT OR UPDATE OR DELETE ON phase19_hq_scope_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_scope_fixture.team_hq_claim_lifetime_fence();
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_revoke_departed_claim() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF OLD.entity_type<>'team' OR OLD.team_directory IS DISTINCT FROM 'men' OR OLD.status<>'approved' THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND NEW.status='approved' THEN RETURN NULL; END IF;
 -- A lost claim permanently ends grants/invitations from that claim's owner.
 -- Reapproval requires a new invitation, not automatic restoration.
 UPDATE phase19_hq_scope_fixture.team_hq_staff SET revoked_at=clock_timestamp()
 WHERE club_id=OLD.entity_id AND invited_by=OLD.requester_id AND revoked_at IS NULL;
 UPDATE phase19_hq_scope_fixture.team_hq_invitations SET revoked_at=clock_timestamp()
 WHERE club_id=OLD.entity_id AND invited_by=OLD.requester_id AND revoked_at IS NULL;
 RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_revoke_departed_claim() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER team_hq_revoke_departed_claim AFTER UPDATE OF status OR DELETE ON phase19_hq_scope_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_scope_fixture.team_hq_revoke_departed_claim();
CREATE TEMP TABLE hq_claim_lifetime_pending(id uuid,slot integer GENERATED ALWAYS AS IDENTITY); GRANT SELECT,INSERT ON hq_claim_lifetime_pending TO authenticated;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
INSERT INTO hq_claim_lifetime_pending(id) SELECT (phase19_hq_scope_fixture.team_hq_staff_execute('{"action":"invite","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","email":"other@example.test"}'::jsonb)->>'invitationId')::uuid;
RESET ROLE;
UPDATE phase19_hq_scope_fixture.profile_claim_requests SET status='rejected' WHERE id=1;
DO $test$ BEGIN
 IF NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_staff WHERE user_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' AND revoked_at IS NOT NULL) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_invitations WHERE invited_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Claim loss failed to revoke'; END IF;
END $test$;
UPDATE phase19_hq_scope_fixture.profile_claim_requests SET status='approved' WHERE id=1;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN IF phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Old staff grant revived'; END IF; END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true),set_config('request.jwt.claims','{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ DECLARE accepted boolean:=false; BEGIN
 BEGIN PERFORM phase19_hq_scope_fixture.team_hq_staff_execute(jsonb_build_object('action','accept','invitationId',(SELECT id FROM hq_claim_lifetime_pending WHERE slot=1))); accepted:=true; EXCEPTION WHEN OTHERS THEN NULL; END;
 IF accepted OR phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Old pending invitation revived'; END IF;
END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
INSERT INTO hq_claim_lifetime_pending(id) SELECT (phase19_hq_scope_fixture.team_hq_staff_execute('{"action":"invite","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","email":"staff@example.test"}'::jsonb)->>'invitationId')::uuid;
RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
SELECT phase19_hq_scope_fixture.team_hq_staff_execute(jsonb_build_object('action','accept','invitationId',(SELECT id FROM hq_claim_lifetime_pending WHERE slot=2)));
DO $test$ BEGIN IF NOT phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'New invitation did not restore authorization'; END IF; END $test$; RESET ROLE;
DELETE FROM phase19_hq_scope_fixture.profile_claim_requests WHERE id=1;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN IF phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Deleted claim left grant active'; END IF; END $test$; RESET ROLE;
DO $test$ BEGIN IF EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_invitations WHERE invited_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND revoked_at IS NULL) OR NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.team_fan_group_moderators WHERE moderator_type='platform') THEN RAISE EXCEPTION 'Claim deletion invalidation or platform preservation failed'; END IF; END $test$;
SELECT 'claim rejection and deletion revoke all old grants and invitations; reapproval cannot revive; fresh invitation works; platform preserved' AS result; ROLLBACK;