BEGIN; SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='60s'; SET LOCAL search_path TO public;
DO $pre$ BEGIN IF to_regnamespace('phase19_hq_scope_fixture') IS NOT NULL THEN RAISE EXCEPTION 'Fixture collision'; END IF; END $pre$;
CREATE SCHEMA phase19_hq_scope_fixture; REVOKE ALL ON SCHEMA phase19_hq_scope_fixture FROM PUBLIC,anon,authenticated,service_role; GRANT USAGE ON SCHEMA phase19_hq_scope_fixture TO authenticated,anon;
CREATE TABLE phase19_hq_scope_fixture.teams(id uuid PRIMARY KEY,logo_url text,logo_bg text);
CREATE TABLE phase19_hq_scope_fixture.womens_teams(id uuid PRIMARY KEY,logo_url text,logo_bg text);
CREATE TABLE phase19_hq_scope_fixture.profiles(id uuid PRIMARY KEY,is_adult boolean,account_type text,moderation_status text);
CREATE TABLE phase19_hq_scope_fixture.user_preferences(user_id uuid PRIMARY KEY,notifications_enabled boolean);
CREATE TABLE phase19_hq_scope_fixture.account_deletion_requests(user_id uuid,status text);
CREATE TABLE phase19_hq_scope_fixture.profile_claim_requests(id integer PRIMARY KEY,entity_type text,entity_id uuid,requester_id uuid,status text);
CREATE UNIQUE INDEX profile_claim_one_pending_per_entity_idx ON phase19_hq_scope_fixture.profile_claim_requests(entity_type,entity_id) WHERE status='pending';
CREATE UNIQUE INDEX profile_claim_one_approved_per_entity_idx ON phase19_hq_scope_fixture.profile_claim_requests(entity_type,entity_id) WHERE status='approved';
CREATE TABLE phase19_hq_scope_fixture.team_fan_group_moderators(team_id uuid,user_id uuid,moderator_type text,PRIMARY KEY(team_id,user_id));
CREATE TABLE phase19_hq_scope_fixture.team_fanfeed_posts(id integer PRIMARY KEY,team_id uuid,author_id uuid);
CREATE TABLE phase19_hq_scope_fixture.objects(bucket_id text,name text);
CREATE TABLE phase19_hq_scope_fixture.reviews(id uuid PRIMARY KEY,team_id uuid,status text);
CREATE TABLE phase19_hq_scope_fixture.notifications(user_id uuid,target_type text,target_id uuid,notification_type text,title text,body text);
CREATE FUNCTION phase19_hq_scope_fixture.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array($1,'/') $$;
CREATE FUNCTION phase19_hq_scope_fixture.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND auth.jwt()->>'session_id'='fixture' $$;
CREATE FUNCTION phase19_hq_scope_fixture.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT auth.jwt()->>'aal'='aal2' $$;
ALTER TABLE phase19_hq_scope_fixture.profile_claim_requests ENABLE ROW LEVEL SECURITY; GRANT SELECT ON phase19_hq_scope_fixture.profile_claim_requests TO authenticated; CREATE POLICY own_claim ON phase19_hq_scope_fixture.profile_claim_requests FOR SELECT TO authenticated USING(requester_id=auth.uid());
ALTER TABLE phase19_hq_scope_fixture.objects ENABLE ROW LEVEL SECURITY; GRANT INSERT ON phase19_hq_scope_fixture.objects TO authenticated; CREATE POLICY "Approved team claimants upload their logo" ON phase19_hq_scope_fixture.objects FOR INSERT TO authenticated WITH CHECK(false);
ALTER TABLE phase19_hq_scope_fixture.team_fanfeed_posts ENABLE ROW LEVEL SECURITY; CREATE POLICY "approved team claimants delete own official updates" ON phase19_hq_scope_fixture.team_fanfeed_posts FOR DELETE TO authenticated USING(false);
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.is_team_profile_claimed(p_team_id uuid, p_team_table text DEFAULT 'teams'::text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_team_table = 'teams' then exists (
      select 1 from phase19_hq_scope_fixture.profile_claim_requests c
      where c.entity_type = 'team' and c.entity_id = p_team_id and c.status = 'approved'
    ) and exists (select 1 from phase19_hq_scope_fixture.teams t where t.id = p_team_id)
    when p_team_table = 'womens_teams' then exists (
      select 1 from phase19_hq_scope_fixture.profile_claim_requests c
      where c.entity_type = 'team' and c.entity_id = p_team_id and c.status = 'approved'
    ) and exists (select 1 from phase19_hq_scope_fixture.womens_teams t where t.id = p_team_id)
    else false
  end;
$function$
;
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.set_claimed_team_logo(p_team_id uuid, p_logo_url text, p_logo_bg text DEFAULT 'transparent'::text, p_team_table text DEFAULT 'teams'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_logo_bg not in ('transparent', 'light', 'dark') then
    raise exception 'Invalid logo background';
  end if;
  if p_team_table not in ('teams', 'womens_teams') then
    raise exception 'Invalid team table';
  end if;
  if p_logo_url is null or p_logo_url !~ ('^https://ucbdceaieyenljcwlhnj[.]supabase[.]co/storage/v1/object/public/team-logos/' || p_team_table || '/' || p_team_id::text || '/[^?]+$') then
    raise exception 'Logo must be stored in this team''s HoopCheck Storage path';
  end if;
  if not exists (
    select 1 from phase19_hq_scope_fixture.profile_claim_requests c
    where c.entity_type = 'team'
      and c.entity_id = p_team_id
      and c.requester_id = auth.uid()
      and c.status = 'approved'
  ) then
    raise exception 'An approved claim for this team is required';
  end if;
  if p_team_table = 'teams' then
    update phase19_hq_scope_fixture.teams set logo_url = p_logo_url, logo_bg = p_logo_bg where id = p_team_id;
  else
    update phase19_hq_scope_fixture.womens_teams set logo_url = p_logo_url, logo_bg = p_logo_bg where id = p_team_id;
  end if;
  if not found then raise exception 'Team not found'; end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.transfer_team_fan_group_moderator()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.entity_type='team' and new.status='approved' then
    if tg_op='INSERT' then
      insert into phase19_hq_scope_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from phase19_hq_scope_fixture.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    elsif old.status is distinct from new.status then
      insert into phase19_hq_scope_fixture.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from phase19_hq_scope_fixture.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    end if;
  end if;
  return new;
end; $function$
;
CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR UPDATE OF status ON phase19_hq_scope_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_scope_fixture.transfer_team_fan_group_moderator();
INSERT INTO phase19_hq_scope_fixture.teams(id) VALUES('11111111-1111-4111-8111-111111111111'); INSERT INTO phase19_hq_scope_fixture.womens_teams(id) VALUES('11111111-1111-4111-8111-111111111111');
INSERT INTO phase19_hq_scope_fixture.profiles VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,'manager','normal'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true,'coach','normal');
INSERT INTO phase19_hq_scope_fixture.user_preferences VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
INSERT INTO phase19_hq_scope_fixture.team_fan_group_moderators VALUES('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','platform');
ALTER TABLE phase19_hq_scope_fixture.profile_claim_requests ADD COLUMN team_directory text;
ALTER TABLE phase19_hq_scope_fixture.profile_claim_requests ADD CONSTRAINT team_claim_explicit_directory CHECK ((entity_type='team' AND team_directory IS NOT NULL AND team_directory IN ('men','women')) OR (entity_type='coach' AND team_directory IS NULL));
CREATE FUNCTION phase19_hq_scope_fixture.enforce_team_claim_directory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='INSERT' AND NEW.entity_type='team' AND NEW.team_directory IS NULL THEN NEW.team_directory:='men'; END IF;
 IF TG_OP='UPDATE' AND (NEW.entity_type,NEW.entity_id,NEW.requester_id,NEW.team_directory) IS DISTINCT FROM (OLD.entity_type,OLD.entity_id,OLD.requester_id,OLD.team_directory) THEN RAISE EXCEPTION 'Claim identity is immutable' USING ERRCODE='22023'; END IF;
 IF NEW.entity_type='team' THEN
  IF NEW.team_directory='men' AND NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.teams t WHERE t.id=NEW.entity_id) THEN RAISE EXCEPTION 'Invalid directory target' USING ERRCODE='22023'; END IF;
  IF NEW.team_directory='women' AND NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.womens_teams t WHERE t.id=NEW.entity_id) THEN RAISE EXCEPTION 'Invalid directory target' USING ERRCODE='22023'; END IF;
  -- Legacy service-role claim consumers must be reconciled before approval.
  IF NEW.team_directory='women' AND NEW.status='approved' THEN RAISE EXCEPTION 'Women''s Team HQ approval is held pending full directory acceptance' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.enforce_team_claim_directory() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER enforce_team_claim_directory BEFORE INSERT OR UPDATE ON phase19_hq_scope_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_scope_fixture.enforce_team_claim_directory();
DROP INDEX phase19_hq_scope_fixture.profile_claim_one_pending_per_entity_idx;
DROP INDEX phase19_hq_scope_fixture.profile_claim_one_approved_per_entity_idx;
CREATE UNIQUE INDEX profile_claim_one_pending_per_entity_idx ON phase19_hq_scope_fixture.profile_claim_requests(entity_type,entity_id,coalesce(team_directory,'')) WHERE status='pending';
CREATE UNIQUE INDEX profile_claim_one_approved_per_entity_idx ON phase19_hq_scope_fixture.profile_claim_requests(entity_type,entity_id,coalesce(team_directory,'')) WHERE status='approved';
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.transfer_team_fan_group_moderator() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF TG_OP<>'INSERT' AND OLD.entity_type='team' AND OLD.team_directory='men' AND OLD.status='approved' THEN
  DELETE FROM phase19_hq_scope_fixture.team_fan_group_moderators m WHERE m.team_id=OLD.entity_id AND m.user_id=OLD.requester_id AND m.moderator_type='club_admin' AND NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.status='approved' AND c.entity_id=OLD.entity_id AND c.requester_id=OLD.requester_id);
 END IF;
 IF TG_OP<>'DELETE' AND NEW.entity_type='team' AND NEW.team_directory='men' AND NEW.status='approved' THEN
  INSERT INTO phase19_hq_scope_fixture.team_fan_group_moderators(team_id,user_id,moderator_type) VALUES(NEW.entity_id,NEW.requester_id,'club_admin') ON CONFLICT(team_id,user_id) DO NOTHING;
 END IF;
 RETURN NULL;
END $fn$;
DROP TRIGGER profile_claim_team_fan_group_moderator ON phase19_hq_scope_fixture.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR DELETE OR UPDATE OF status ON phase19_hq_scope_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_scope_fixture.transfer_team_fan_group_moderator();
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.is_team_profile_claimed(p_team_id uuid,p_team_table text DEFAULT 'teams') RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT CASE WHEN p_team_table='teams' THEN EXISTS(SELECT FROM phase19_hq_scope_fixture.teams t JOIN phase19_hq_scope_fixture.profile_claim_requests c ON c.entity_id=t.id WHERE t.id=p_team_id AND c.entity_type='team' AND c.team_directory='men' AND c.status='approved') WHEN p_team_table='womens_teams' THEN EXISTS(SELECT FROM phase19_hq_scope_fixture.womens_teams t JOIN phase19_hq_scope_fixture.profile_claim_requests c ON c.entity_id=t.id WHERE t.id=p_team_id AND c.entity_type='team' AND c.team_directory='women' AND c.status='approved') ELSE false END
$fn$;
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.set_claimed_team_logo(p_team_id uuid, p_logo_url text, p_logo_bg text DEFAULT 'transparent'::text, p_team_table text DEFAULT 'teams'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null OR phase19_hq_scope_fixture.confirm_active_account_session() IS DISTINCT FROM true OR phase19_hq_scope_fixture.mfa_satisfied() IS DISTINCT FROM true then
    raise exception 'Authentication required';
  end if;
  if p_logo_bg not in ('transparent', 'light', 'dark') then
    raise exception 'Invalid logo background';
  end if;
  if p_team_table not in ('teams', 'womens_teams') then
    raise exception 'Invalid team table';
  end if;
  if p_logo_url is null or p_logo_url !~ ('^https://ucbdceaieyenljcwlhnj[.]supabase[.]co/storage/v1/object/public/team-logos/' || p_team_table || '/' || p_team_id::text || '/[^?]+$') then
    raise exception 'Logo must be stored in this team''s HoopCheck Storage path';
  end if;
  if not exists (
    select 1 from phase19_hq_scope_fixture.profile_claim_requests c
    where c.entity_type = 'team'
      and c.entity_id = p_team_id
      and c.team_directory = CASE p_team_table WHEN 'teams' THEN 'men' WHEN 'womens_teams' THEN 'women' END
      and c.requester_id = auth.uid()
      and c.status = 'approved'
  ) then
    raise exception 'An approved claim for this team is required';
  end if;
  if p_team_table = 'teams' then
    update phase19_hq_scope_fixture.teams set logo_url = p_logo_url, logo_bg = p_logo_bg where id = p_team_id;
  else
    update phase19_hq_scope_fixture.womens_teams set logo_url = p_logo_url, logo_bg = p_logo_bg where id = p_team_id;
  end if;
  if not found then raise exception 'Team not found'; end if;
end;
$function$
;
ALTER POLICY "Approved team claimants upload their logo" ON phase19_hq_scope_fixture.objects WITH CHECK (bucket_id='team-logos' AND (phase19_hq_scope_fixture.foldername(name))[1] IN ('teams','womens_teams') AND phase19_hq_scope_fixture.confirm_active_account_session() IS TRUE AND phase19_hq_scope_fixture.mfa_satisfied() IS TRUE AND EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory=CASE (phase19_hq_scope_fixture.foldername(objects.name))[1] WHEN 'teams' THEN 'men' WHEN 'womens_teams' THEN 'women' END AND c.entity_id::text=(phase19_hq_scope_fixture.foldername(objects.name))[2] AND c.requester_id=auth.uid() AND c.status='approved'));
ALTER POLICY "approved team claimants delete own official updates" ON phase19_hq_scope_fixture.team_fanfeed_posts USING(author_id=auth.uid() AND EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=team_fanfeed_posts.team_id AND c.requester_id=auth.uid() AND c.status='approved'));
CREATE TABLE phase19_hq_scope_fixture.team_manager_alert_preferences(user_id uuid NOT NULL REFERENCES phase19_hq_scope_fixture.profiles(id) ON DELETE CASCADE,team_id uuid NOT NULL REFERENCES phase19_hq_scope_fixture.teams(id) ON DELETE CASCADE,new_review boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,team_id));
CREATE TABLE phase19_hq_scope_fixture.team_manager_review_delivery(review_id uuid NOT NULL REFERENCES phase19_hq_scope_fixture.reviews(id) ON DELETE CASCADE,user_id uuid NOT NULL REFERENCES phase19_hq_scope_fixture.profiles(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(review_id,user_id));
ALTER TABLE phase19_hq_scope_fixture.team_manager_alert_preferences ENABLE ROW LEVEL SECURITY; ALTER TABLE phase19_hq_scope_fixture.team_manager_alert_preferences FORCE ROW LEVEL SECURITY;
ALTER TABLE phase19_hq_scope_fixture.team_manager_review_delivery ENABLE ROW LEVEL SECURITY; ALTER TABLE phase19_hq_scope_fixture.team_manager_review_delivery FORCE ROW LEVEL SECURITY;
REVOKE ALL ON phase19_hq_scope_fixture.team_manager_alert_preferences,phase19_hq_scope_fixture.team_manager_review_delivery FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON phase19_hq_scope_fixture.team_manager_alert_preferences TO authenticated;
CREATE POLICY manager_alert_own_scope ON phase19_hq_scope_fixture.team_manager_alert_preferences FOR ALL TO authenticated USING(user_id=auth.uid() AND phase19_hq_scope_fixture.confirm_active_account_session() IS TRUE AND phase19_hq_scope_fixture.mfa_satisfied() IS TRUE AND EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=team_manager_alert_preferences.team_id AND c.requester_id=auth.uid() AND c.status='approved')) WITH CHECK(user_id=auth.uid() AND phase19_hq_scope_fixture.confirm_active_account_session() IS TRUE AND phase19_hq_scope_fixture.mfa_satisfied() IS TRUE AND EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=team_manager_alert_preferences.team_id AND c.requester_id=auth.uid() AND c.status='approved'));
CREATE FUNCTION phase19_hq_scope_fixture.notify_approved_team_managers_of_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NEW.team_id IS NULL OR NEW.status IS DISTINCT FROM 'approved' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='approved' THEN RETURN NEW; END IF;
 WITH recipients AS (
  SELECT DISTINCT c.requester_id AS user_id FROM phase19_hq_scope_fixture.profile_claim_requests c JOIN phase19_hq_scope_fixture.profiles p ON p.id=c.requester_id JOIN phase19_hq_scope_fixture.user_preferences u ON u.user_id=c.requester_id
  LEFT JOIN phase19_hq_scope_fixture.team_manager_alert_preferences pref ON pref.user_id=c.requester_id AND pref.team_id=c.entity_id
  WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=NEW.team_id AND c.status='approved' AND p.is_adult IS TRUE AND p.account_type IN ('coach','manager') AND p.moderation_status='normal' AND u.notifications_enabled IS TRUE AND coalesce(pref.new_review,true)
  AND NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
 ), reserved AS (
  INSERT INTO phase19_hq_scope_fixture.team_manager_review_delivery(review_id,user_id) SELECT NEW.id,user_id FROM recipients ON CONFLICT DO NOTHING RETURNING user_id
 )
 INSERT INTO phase19_hq_scope_fixture.notifications(user_id,target_type,target_id,notification_type,title,body)
 SELECT user_id,'team',NEW.team_id,'review','New review on your club','A published club review is awaiting your official response.' FROM reserved;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.notify_approved_team_managers_of_review() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER tm2_review_manager_alert AFTER INSERT OR UPDATE OF status ON phase19_hq_scope_fixture.reviews FOR EACH ROW EXECUTE FUNCTION phase19_hq_scope_fixture.notify_approved_team_managers_of_review();
INSERT INTO phase19_hq_scope_fixture.profile_claim_requests VALUES(1,'team','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','approved',NULL);
INSERT INTO phase19_hq_scope_fixture.profile_claim_requests VALUES(2,'team','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','pending','women');
DO $test$ BEGIN IF (SELECT team_directory FROM phase19_hq_scope_fixture.profile_claim_requests WHERE id=1)<>'men' OR NOT phase19_hq_scope_fixture.is_team_profile_claimed('11111111-1111-4111-8111-111111111111','teams') OR phase19_hq_scope_fixture.is_team_profile_claimed('11111111-1111-4111-8111-111111111111','womens_teams') OR (SELECT count(*) FROM phase19_hq_scope_fixture.team_fan_group_moderators WHERE moderator_type='platform')<>1 THEN RAISE EXCEPTION 'Scope or platform preservation failed'; END IF;
BEGIN UPDATE phase19_hq_scope_fixture.profile_claim_requests SET status='approved' WHERE id=2; RAISE EXCEPTION 'Women approval not held'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
BEGIN UPDATE phase19_hq_scope_fixture.profile_claim_requests SET team_directory='women' WHERE id=1; RAISE EXCEPTION 'Claim identity mutable'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $test$;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN
PERFORM phase19_hq_scope_fixture.set_claimed_team_logo('11111111-1111-4111-8111-111111111111','https://ucbdceaieyenljcwlhnj.supabase.co/storage/v1/object/public/team-logos/teams/11111111-1111-4111-8111-111111111111/claimed.png','transparent','teams');
BEGIN PERFORM phase19_hq_scope_fixture.set_claimed_team_logo('11111111-1111-4111-8111-111111111111','https://ucbdceaieyenljcwlhnj.supabase.co/storage/v1/object/public/team-logos/womens_teams/11111111-1111-4111-8111-111111111111/claimed.png','transparent','womens_teams'); RAISE EXCEPTION 'Cross-directory logo allowed' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
INSERT INTO phase19_hq_scope_fixture.objects VALUES('team-logos','teams/11111111-1111-4111-8111-111111111111/claimed.png');
BEGIN INSERT INTO phase19_hq_scope_fixture.objects VALUES('team-logos','womens_teams/11111111-1111-4111-8111-111111111111/claimed.png'); RAISE EXCEPTION 'Cross-directory upload allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
INSERT INTO phase19_hq_scope_fixture.team_manager_alert_preferences(user_id,team_id,new_review) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111',true);
END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN BEGIN INSERT INTO phase19_hq_scope_fixture.team_manager_alert_preferences(user_id,team_id,new_review) VALUES('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111',true); RAISE EXCEPTION 'Pending claim preference allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$; RESET ROLE;
INSERT INTO phase19_hq_scope_fixture.reviews VALUES('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','approved');
UPDATE phase19_hq_scope_fixture.reviews SET status='pending' WHERE id='22222222-2222-4222-8222-222222222222'; UPDATE phase19_hq_scope_fixture.reviews SET status='approved' WHERE id='22222222-2222-4222-8222-222222222222';
DO $test$ BEGIN IF (SELECT count(*) FROM phase19_hq_scope_fixture.notifications)<>1 OR NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.notifications WHERE user_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') THEN RAISE EXCEPTION 'Manager alert duplicate or wrong recipient'; END IF; END $test$;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal2"}',true); UPDATE phase19_hq_scope_fixture.team_manager_alert_preferences SET new_review=false WHERE user_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND team_id='11111111-1111-4111-8111-111111111111'; RESET ROLE;
INSERT INTO phase19_hq_scope_fixture.reviews VALUES('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','approved');
DO $test$ BEGIN IF (SELECT count(*) FROM phase19_hq_scope_fixture.notifications)<>1 THEN RAISE EXCEPTION 'Opt-out ignored'; END IF; END $test$;
UPDATE phase19_hq_scope_fixture.profile_claim_requests SET status='rejected' WHERE id=1;
DO $test$ BEGIN IF EXISTS(SELECT FROM phase19_hq_scope_fixture.team_fan_group_moderators WHERE moderator_type='club_admin') OR NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.team_fan_group_moderators WHERE moderator_type='platform') THEN RAISE EXCEPTION 'Revocation failure'; END IF; END $test$;
SELECT 'explicit directory, same-ID isolation, logo/upload scope, moderator preservation, alert deduplication and opt-out passed' AS result; ROLLBACK;