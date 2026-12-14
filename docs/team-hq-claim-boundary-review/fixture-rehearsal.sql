BEGIN; SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s';
DO $pre$ BEGIN IF to_regnamespace('phase19_hq_fixture') IS NOT NULL THEN RAISE EXCEPTION 'Fixture conflict'; END IF; END $pre$;
CREATE SCHEMA phase19_hq_fixture;
REVOKE ALL ON SCHEMA phase19_hq_fixture FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE phase19_hq_fixture.teams(id uuid PRIMARY KEY);
CREATE TABLE phase19_hq_fixture.womens_teams(id uuid PRIMARY KEY);
CREATE TABLE phase19_hq_fixture.profile_claim_requests(id integer PRIMARY KEY,entity_type text,entity_id uuid,requester_id uuid,status text);
CREATE TABLE phase19_hq_fixture.team_fan_group_moderators(team_id uuid,user_id uuid,moderator_type text,PRIMARY KEY(team_id,user_id));
CREATE OR REPLACE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.entity_type='team' and new.status='approved' then
    if tg_op='INSERT' then
      insert into phase19_hq_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from phase19_hq_fixture.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    elsif old.status is distinct from new.status then
      insert into phase19_hq_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from phase19_hq_fixture.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    end if;
  end if;
  return new;
end; $function$
;
REVOKE ALL ON FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator() TO service_role;
CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR UPDATE OF status ON phase19_hq_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator();
CREATE TEMP TABLE hq_fixture_baseline ON COMMIT DROP AS SELECT md5(pg_get_functiondef('phase19_hq_fixture.transfer_team_fan_group_moderator()'::regprocedure)) AS hash, (SELECT proacl::text FROM pg_proc WHERE oid='phase19_hq_fixture.transfer_team_fan_group_moderator()'::regprocedure) AS acl;
CREATE OR REPLACE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
BEGIN
  -- The deployed claim UI submits men's team IDs only. Do not infer a
  -- women's claim or permit ambiguous directory identifiers.
  IF TG_OP <> 'DELETE' AND NEW.entity_type='team' AND NEW.status='approved' THEN
    IF NOT EXISTS (SELECT 1 FROM phase19_hq_fixture.teams t WHERE t.id=NEW.entity_id)
       OR EXISTS (SELECT 1 FROM phase19_hq_fixture.womens_teams t WHERE t.id=NEW.entity_id) THEN
      RAISE EXCEPTION 'Team claim requires an unambiguous supported directory' USING ERRCODE='22023';
    END IF;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.entity_type='team' AND OLD.status='approved' THEN
    DELETE FROM phase19_hq_fixture.team_fan_group_moderators m
      WHERE m.team_id=OLD.entity_id AND m.user_id=OLD.requester_id
        AND m.moderator_type='club_admin'
        AND NOT EXISTS (
          SELECT 1 FROM phase19_hq_fixture.profile_claim_requests c
            WHERE c.entity_type='team' AND c.status='approved'
              AND c.entity_id=OLD.entity_id AND c.requester_id=OLD.requester_id
        );
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.entity_type='team' AND NEW.status='approved' THEN
    INSERT INTO phase19_hq_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
    VALUES(NEW.entity_id,NEW.requester_id,'club_admin')
    ON CONFLICT(team_id,user_id) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$function$;
DROP TRIGGER profile_claim_team_fan_group_moderator ON phase19_hq_fixture.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator
AFTER INSERT OR DELETE OR UPDATE OF status,entity_type,entity_id,requester_id ON phase19_hq_fixture.profile_claim_requests
FOR EACH ROW EXECUTE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator();
CREATE OR REPLACE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.entity_type='team' and new.status='approved' then
    if tg_op='INSERT' then
      insert into phase19_hq_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from phase19_hq_fixture.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    elsif old.status is distinct from new.status then
      insert into phase19_hq_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from phase19_hq_fixture.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    end if;
  end if;
  return new;
end; $function$
;
DROP TRIGGER profile_claim_team_fan_group_moderator ON phase19_hq_fixture.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR UPDATE OF status ON phase19_hq_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator();
DO $rollback$ BEGIN IF (SELECT hash FROM hq_fixture_baseline) IS DISTINCT FROM md5(pg_get_functiondef('phase19_hq_fixture.transfer_team_fan_group_moderator()'::regprocedure)) THEN RAISE EXCEPTION 'Rollback mismatch'; END IF; END $rollback$;
CREATE OR REPLACE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
BEGIN
  -- The deployed claim UI submits men's team IDs only. Do not infer a
  -- women's claim or permit ambiguous directory identifiers.
  IF TG_OP <> 'DELETE' AND NEW.entity_type='team' AND NEW.status='approved' THEN
    IF NOT EXISTS (SELECT 1 FROM phase19_hq_fixture.teams t WHERE t.id=NEW.entity_id)
       OR EXISTS (SELECT 1 FROM phase19_hq_fixture.womens_teams t WHERE t.id=NEW.entity_id) THEN
      RAISE EXCEPTION 'Team claim requires an unambiguous supported directory' USING ERRCODE='22023';
    END IF;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.entity_type='team' AND OLD.status='approved' THEN
    DELETE FROM phase19_hq_fixture.team_fan_group_moderators m
      WHERE m.team_id=OLD.entity_id AND m.user_id=OLD.requester_id
        AND m.moderator_type='club_admin'
        AND NOT EXISTS (
          SELECT 1 FROM phase19_hq_fixture.profile_claim_requests c
            WHERE c.entity_type='team' AND c.status='approved'
              AND c.entity_id=OLD.entity_id AND c.requester_id=OLD.requester_id
        );
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.entity_type='team' AND NEW.status='approved' THEN
    INSERT INTO phase19_hq_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
    VALUES(NEW.entity_id,NEW.requester_id,'club_admin')
    ON CONFLICT(team_id,user_id) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$function$;
DROP TRIGGER profile_claim_team_fan_group_moderator ON phase19_hq_fixture.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator
AFTER INSERT OR DELETE OR UPDATE OF status,entity_type,entity_id,requester_id ON phase19_hq_fixture.profile_claim_requests
FOR EACH ROW EXECUTE FUNCTION phase19_hq_fixture.transfer_team_fan_group_moderator();
INSERT INTO phase19_hq_fixture.teams VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
INSERT INTO phase19_hq_fixture.womens_teams VALUES ('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
INSERT INTO phase19_hq_fixture.team_fan_group_moderators VALUES ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','platform');
INSERT INTO phase19_hq_fixture.profile_claim_requests VALUES (1,'team','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','pending');
DO $test$ BEGIN
IF (SELECT count(*) FROM phase19_hq_fixture.team_fan_group_moderators)<>1 THEN RAISE EXCEPTION 'Pending grant'; END IF;
UPDATE phase19_hq_fixture.profile_claim_requests SET status='approved' WHERE id=1;
IF (SELECT count(*) FROM phase19_hq_fixture.team_fan_group_moderators WHERE moderator_type='platform')<>1 OR (SELECT count(*) FROM phase19_hq_fixture.team_fan_group_moderators WHERE moderator_type='club_admin')<>1 THEN RAISE EXCEPTION 'Moderator preservation or grant failure'; END IF;
INSERT INTO phase19_hq_fixture.profile_claim_requests VALUES (2,'team','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','approved');
UPDATE phase19_hq_fixture.profile_claim_requests SET status='rejected' WHERE id=1;
IF (SELECT count(*) FROM phase19_hq_fixture.team_fan_group_moderators WHERE moderator_type='club_admin')<>1 THEN RAISE EXCEPTION 'Duplicate approved claim incorrectly revoked'; END IF;
DELETE FROM phase19_hq_fixture.profile_claim_requests WHERE id=2;
IF EXISTS(SELECT FROM phase19_hq_fixture.team_fan_group_moderators WHERE moderator_type='club_admin') THEN RAISE EXCEPTION 'Revoked claim retained access'; END IF;
INSERT INTO phase19_hq_fixture.profile_claim_requests VALUES (3,'team','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','approved');
IF (SELECT count(*) FROM phase19_hq_fixture.team_fan_group_moderators WHERE moderator_type='platform')<>1 THEN RAISE EXCEPTION 'Platform moderator overwritten'; END IF;
DELETE FROM phase19_hq_fixture.profile_claim_requests WHERE id=3;
IF (SELECT count(*) FROM phase19_hq_fixture.team_fan_group_moderators WHERE moderator_type='platform')<>1 THEN RAISE EXCEPTION 'Platform moderator revoked'; END IF;
BEGIN INSERT INTO phase19_hq_fixture.profile_claim_requests VALUES (4,'team','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','approved'); RAISE EXCEPTION 'Ambiguous ID approved'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
BEGIN INSERT INTO phase19_hq_fixture.profile_claim_requests VALUES (5,'team','33333333-3333-4333-8333-333333333333','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','approved'); RAISE EXCEPTION 'Unsupported directory approved'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
BEGIN INSERT INTO phase19_hq_fixture.profile_claim_requests VALUES (6,'team','44444444-4444-4444-8444-444444444444','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','approved'); RAISE EXCEPTION 'Missing team approved'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
INSERT INTO phase19_hq_fixture.profile_claim_requests VALUES (7,'coach','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','approved');
IF (SELECT count(*) FROM phase19_hq_fixture.team_fan_group_moderators)<>1 THEN RAISE EXCEPTION 'Coach claim granted club access'; END IF;
IF (SELECT acl FROM hq_fixture_baseline) IS DISTINCT FROM (SELECT proacl::text FROM pg_proc WHERE oid='phase19_hq_fixture.transfer_team_fan_group_moderator()'::regprocedure) THEN RAISE EXCEPTION 'Trigger ACL drift'; END IF;
END $test$;
SELECT 'legacy claim trigger forward/rollback/forward and 10 behavioral checks passed' AS result;
ROLLBACK;