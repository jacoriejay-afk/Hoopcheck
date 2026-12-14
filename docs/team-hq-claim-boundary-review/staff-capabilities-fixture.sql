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

CREATE TABLE phase19_hq_scope_fixture.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
ALTER TABLE phase19_hq_scope_fixture.teams ADD COLUMN active boolean NOT NULL DEFAULT true;
GRANT USAGE ON SCHEMA phase19_hq_scope_fixture TO service_role;
INSERT INTO phase19_hq_scope_fixture.users VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','owner@example.test',now()),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','staff@example.test',now());
ALTER POLICY "Approved team claimants upload their logo" ON phase19_hq_scope_fixture.objects WITH CHECK (((bucket_id = 'team-logos'::text) AND ((phase19_hq_scope_fixture.foldername(name))[1] = ANY (ARRAY['teams'::text, 'womens_teams'::text])) AND (EXISTS ( SELECT 1
   FROM phase19_hq_scope_fixture.profile_claim_requests c
  WHERE ((c.entity_type = 'team'::text) AND ((c.entity_id)::text = (phase19_hq_scope_fixture.foldername(objects.name))[2]) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = 'approved'::text))))));
ALTER POLICY "approved team claimants delete own official updates" ON phase19_hq_scope_fixture.team_fanfeed_posts USING (((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM phase19_hq_scope_fixture.profile_claim_requests c
  WHERE ((c.entity_type = 'team'::text) AND (c.entity_id = team_fanfeed_posts.team_id) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = 'approved'::text))))));

CREATE TEMP TABLE hq_combined_baseline ON COMMIT DROP AS SELECT (SELECT md5(string_agg(pg_get_functiondef(p.oid),E'\n' ORDER BY p.proname)) FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace WHERE ns.nspname='phase19_hq_scope_fixture') AS funcs,(SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY tablename,policyname)) FROM pg_policies p WHERE schemaname='phase19_hq_scope_fixture') AS policies,(SELECT md5(string_agg(pg_get_indexdef(i.indexrelid),E'\n' ORDER BY pg_get_indexdef(i.indexrelid))) FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='phase19_hq_scope_fixture') AS indexes;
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
-- TEAMHQ-1 Part A: private, club-scoped manager grants and immutable audit events.
-- Migration is staged only; do not apply to production without review.
-- One approved team owner per club, prerequisite for atomic transfer.
-- Read-only production preflight found zero duplicate approved rows.
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(p_actor uuid,p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT p_actor IS NOT NULL AND p_club IS NOT NULL AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.teams t WHERE t.id=p_club AND t.active IS TRUE)
 AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.requester_id=p_actor AND c.entity_type='team' AND c.team_directory='men' AND c.entity_id=p_club AND c.status='approved')
$fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid) TO service_role;
-- The directory-scoped approved claim index already enforces uniqueness.

create table phase19_hq_scope_fixture.team_hq_staff (
  club_id uuid not null references phase19_hq_scope_fixture.teams(id) on delete cascade,
  user_id uuid not null references phase19_hq_scope_fixture.users(id) on delete cascade,
  invited_by uuid not null references phase19_hq_scope_fixture.users(id),
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (club_id, user_id)
);
create table phase19_hq_scope_fixture.team_hq_invitations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references phase19_hq_scope_fixture.teams(id) on delete cascade,
  invitee_email text not null,
  invited_by uuid not null references phase19_hq_scope_fixture.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references phase19_hq_scope_fixture.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint team_hq_invite_seven_days check (expires_at <= created_at + interval '7 days'),
  constraint team_hq_invite_email_valid check (length(trim(invitee_email)) between 3 and 254)
);
create table phase19_hq_scope_fixture.team_hq_audit (
  id bigint generated always as identity primary key,
  club_id uuid not null references phase19_hq_scope_fixture.teams(id),
  actor_id uuid not null references phase19_hq_scope_fixture.users(id),
  target_user_id uuid references phase19_hq_scope_fixture.users(id),
  action text not null check (action in ('invite','accept','revoke','transfer','profile_edit','roster_change','verify_stint','review_reply','fan_pin','fan_remove','fan_mute')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists team_hq_invitations_club_expiry_idx on phase19_hq_scope_fixture.team_hq_invitations(club_id,expires_at);
create index if not exists team_hq_audit_club_created_idx on phase19_hq_scope_fixture.team_hq_audit(club_id,created_at desc);
alter table phase19_hq_scope_fixture.team_hq_staff enable row level security;
alter table phase19_hq_scope_fixture.team_hq_invitations enable row level security;
alter table phase19_hq_scope_fixture.team_hq_audit enable row level security;
alter table phase19_hq_scope_fixture.team_hq_staff force row level security;
alter table phase19_hq_scope_fixture.team_hq_invitations force row level security;
alter table phase19_hq_scope_fixture.team_hq_audit force row level security;
revoke all on phase19_hq_scope_fixture.team_hq_staff from public,anon,authenticated,service_role;
revoke all on phase19_hq_scope_fixture.team_hq_invitations from public,anon,authenticated,service_role;
revoke all on phase19_hq_scope_fixture.team_hq_audit from public,anon,authenticated,service_role;
revoke all on sequence phase19_hq_scope_fixture.team_hq_audit_id_seq from public,anon,authenticated,service_role;
-- No client-side policies or direct mutation privileges. A future authenticated,
-- atomic server/RPC flow must validate approved owner claim, verified invitee
-- identity and invitation expiry, then write staff + audit in one transaction.

-- Atomic invitation creation: the caller identity must come from a verified
-- server session. Never expose this function to browser roles.
create or replace function phase19_hq_scope_fixture.team_hq_create_invitation(
  p_actor uuid, p_club uuid, p_email text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_email text := lower(trim(p_email));
begin
  if p_actor is null or p_club is null or v_email is null or
     length(v_email) not between 3 and 254 or position('@' in v_email) < 2 then
    raise exception 'Invalid invitation request';
  end if;
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  -- Prevent invitation spam and duplicate outstanding invitations.
  -- Serialize owner invitation creation so concurrent requests cannot bypass
  -- the per-club limit or duplicate check.
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  if (select count(*) from phase19_hq_scope_fixture.team_hq_invitations
      where invited_by = p_actor and club_id = p_club
        and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Invitation rate limit reached';
  end if;
  if exists (
    select 1 from phase19_hq_scope_fixture.team_hq_invitations
    where club_id = p_club and lower(trim(invitee_email)) = v_email
      and accepted_at is null and revoked_at is null and expires_at > now()
  ) then
    raise exception 'An active invitation already exists for this email';
  end if;
  insert into phase19_hq_scope_fixture.team_hq_invitations (club_id,invitee_email,invited_by)
    values (p_club,v_email,p_actor) returning id into v_id;
  insert into phase19_hq_scope_fixture.team_hq_audit (club_id,actor_id,action,detail)
    values (p_club,p_actor,'invite',jsonb_build_object('invitation_id',v_id));
  return v_id;
end;
$$;
revoke all on function phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text) from public,anon,authenticated;
grant execute on function phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text) to service_role;

-- Accept an invitation and create staff access + audit atomically.
-- Only the service role may call this function; the API must authenticate the
-- bearer token and pass the verified auth user ID, never a client-supplied ID.
create or replace function phase19_hq_scope_fixture.team_hq_accept_invitation(
  p_actor uuid, p_invitation uuid
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv phase19_hq_scope_fixture.team_hq_invitations%rowtype;
  v_email text;
begin
  if p_actor is null or p_invitation is null then
    raise exception 'Invalid invitation request';
  end if;
  select * into v_inv from phase19_hq_scope_fixture.team_hq_invitations where id = p_invitation;
  if not found then raise exception 'Invitation is unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || v_inv.club_id::text, 0));
  select * into v_inv from phase19_hq_scope_fixture.team_hq_invitations where id = p_invitation for update;
  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null
     or now() >= v_inv.expires_at then
    raise exception 'Invitation is unavailable';
  end if;
  select lower(trim(email)) into v_email from phase19_hq_scope_fixture.users
    where id = p_actor and email_confirmed_at is not null;
  if v_email is null or v_email <> lower(trim(v_inv.invitee_email)) then
    raise exception 'Verified invitee email does not match';
  end if;
  if p_actor = v_inv.invited_by or not phase19_hq_scope_fixture.team_hq_claim_owner(v_inv.invited_by,v_inv.club_id) or not (EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))) then
    raise exception 'Inviting club owner is no longer eligible';
  end if;
  insert into phase19_hq_scope_fixture.team_hq_staff (club_id,user_id,invited_by,accepted_at,revoked_at)
    values (v_inv.club_id,p_actor,v_inv.invited_by,now(),null)
    on conflict (club_id,user_id) do update
      set invited_by = excluded.invited_by, accepted_at = excluded.accepted_at, revoked_at = null;
  update phase19_hq_scope_fixture.team_hq_invitations
    set accepted_by = p_actor, accepted_at = now()
    where id = p_invitation;
  insert into phase19_hq_scope_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (v_inv.club_id,p_actor,p_actor,'accept',jsonb_build_object('invitation_id',p_invitation));
  return v_inv.club_id;
end;
$$;
revoke all on function phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid) to service_role;

-- Atomic owner-only revocation; lock the target grant to serialize changes.
create or replace function phase19_hq_scope_fixture.team_hq_revoke_manager(
  p_actor uuid, p_club uuid, p_target uuid
) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_staff phase19_hq_scope_fixture.team_hq_staff%rowtype;
begin
  if p_actor is null or p_club is null or p_target is null or p_actor = p_target then
    raise exception 'Invalid revocation';
  end if;
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  select * into v_staff from phase19_hq_scope_fixture.team_hq_staff
    where club_id = p_club and user_id = p_target and revoked_at is null
    for update;
  if not found then raise exception 'Active manager grant not found'; end if;
  update phase19_hq_scope_fixture.team_hq_staff set revoked_at = now()
    where club_id = p_club and user_id = p_target;
  update phase19_hq_scope_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and accepted_by = p_target and revoked_at is null;
  -- Invalidate pending invitations addressed to the same verified account.
  -- Otherwise an owner could revoke a manager while a second invitation
  -- remains available for immediate re-acceptance.
  update phase19_hq_scope_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and revoked_at is null and accepted_at is null
      and lower(trim(invitee_email)) = (
        select lower(trim(email)) from phase19_hq_scope_fixture.users where id = p_target
      );
  insert into phase19_hq_scope_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (p_club,p_actor,p_target,'revoke',jsonb_build_object('prior_inviter',v_staff.invited_by));
  return true;
end;
$$;
revoke all on function phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid) to service_role;

DO $verify$ BEGIN IF EXISTS(SELECT FROM pg_class c WHERE c.oid IN ('phase19_hq_scope_fixture.team_hq_staff'::regclass,'phase19_hq_scope_fixture.team_hq_invitations'::regclass,'phase19_hq_scope_fixture.team_hq_audit'::regclass) AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role'))r(role) WHERE has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR NOT has_function_privilege('service_role',p.oid,'EXECUTE') OR NOT p.prosecdef OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[])) THEN RAISE EXCEPTION 'Staff access boundary incorrect'; END IF; END $verify$;
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_staff_execute(p_operation jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); op text; club uuid; invitation uuid; target uuid; expected text[]; result jsonb;
BEGIN
 IF a IS NULL OR phase19_hq_scope_fixture.confirm_active_account_session() IS DISTINCT FROM true OR phase19_hq_scope_fixture.mfa_satisfied() IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.profiles p WHERE p.id=a AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') OR EXISTS(SELECT FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=a AND d.status IN ('pending','processing','failed','completed')) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_operation) IS DISTINCT FROM 'object' OR length(p_operation::text)>2048 THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 op:=p_operation->>'action';
 expected:=CASE op WHEN 'list_clubs' THEN ARRAY['action'] WHEN 'list_staff' THEN ARRAY['action','directory','clubId'] WHEN 'invite' THEN ARRAY['action','directory','clubId','email'] WHEN 'accept' THEN ARRAY['action','invitationId'] WHEN 'revoke' THEN ARRAY['action','directory','clubId','userId'] ELSE NULL END;
 IF expected IS NULL OR NOT (p_operation ?& expected) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) k(key) WHERE NOT(k.key=ANY(expected))) OR EXISTS(SELECT 1 FROM jsonb_each(p_operation) j WHERE jsonb_typeof(j.value)<>'string') THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 IF op='list_clubs' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (SELECT DISTINCT c.entity_id AS "clubId", 'men'::text AS directory FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.requester_id=a AND c.entity_type='team' AND c.status='approved' AND phase19_hq_scope_fixture.team_hq_claim_owner(a,c.entity_id) ORDER BY c.entity_id LIMIT 100) q;
  RETURN result;
 END IF;
 IF op='accept' THEN
  invitation:=(p_operation->>'invitationId')::uuid;
  RETURN jsonb_build_object('clubId',phase19_hq_scope_fixture.team_hq_accept_invitation(a,invitation),'directory','men');
 END IF;
 IF p_operation->>'directory' IS DISTINCT FROM 'men' THEN RAISE EXCEPTION 'Unavailable directory' USING ERRCODE='42501'; END IF;
 club:=(p_operation->>'clubId')::uuid;
 IF NOT phase19_hq_scope_fixture.team_hq_claim_owner(a,club) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF op='invite' THEN
  IF length(p_operation->>'email')>254 OR (p_operation->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid email' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('invitationId',phase19_hq_scope_fixture.team_hq_create_invitation(a,club,p_operation->>'email'));
 ELSIF op='revoke' THEN
  target:=(p_operation->>'userId')::uuid;
  RETURN to_jsonb(phase19_hq_scope_fixture.team_hq_revoke_manager(a,club,target));
 ELSIF op='list_staff' THEN
  SELECT jsonb_build_object('staff',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT s.user_id AS "userId",s.accepted_at AS "acceptedAt" FROM phase19_hq_scope_fixture.team_hq_staff s WHERE s.club_id=club AND s.revoked_at IS NULL ORDER BY s.accepted_at DESC,s.user_id LIMIT 100) q),'[]'::jsonb),'invitations',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT i.id AS "invitationId",i.invitee_email AS email,i.expires_at AS "expiresAt" FROM phase19_hq_scope_fixture.team_hq_invitations i WHERE i.club_id=club AND i.invited_by=a AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC,i.id LIMIT 100) q),'[]'::jsonb)) INTO result;
  RETURN result;
 END IF;
 RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_staff_execute(jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid),phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text),phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid),phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid) FROM service_role;

DO $verify$ BEGIN
IF NOT has_function_privilege('authenticated','phase19_hq_scope_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('anon','phase19_hq_scope_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('service_role','phase19_hq_scope_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND EXISTS(SELECT FROM (VALUES('authenticated'),('anon'),('service_role'))r(role) WHERE has_function_privilege(r.role,p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Dispatcher ACL failure'; END IF;
END $verify$;
DO $unused$ BEGIN IF EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_staff) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_invitations) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_audit) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_manager_alert_preferences) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_manager_review_delivery) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_fan_group_moderators WHERE moderator_type='club_admin') THEN RAISE EXCEPTION 'Real state exists; refuse destructive rollback'; END IF; END $unused$;
DROP FUNCTION phase19_hq_scope_fixture.team_hq_staff_execute(jsonb);
DROP FUNCTION phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid);
DROP FUNCTION phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid);
DROP FUNCTION phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text);
DROP FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid);
DROP TABLE phase19_hq_scope_fixture.team_hq_audit;
DROP TABLE phase19_hq_scope_fixture.team_hq_invitations;
DROP TABLE phase19_hq_scope_fixture.team_hq_staff;
DROP TRIGGER tm2_review_manager_alert ON phase19_hq_scope_fixture.reviews;
DROP FUNCTION phase19_hq_scope_fixture.notify_approved_team_managers_of_review();
DROP TABLE phase19_hq_scope_fixture.team_manager_review_delivery;
DROP TABLE phase19_hq_scope_fixture.team_manager_alert_preferences;
ALTER POLICY "Approved team claimants upload their logo" ON phase19_hq_scope_fixture.objects WITH CHECK (((bucket_id = 'team-logos'::text) AND ((phase19_hq_scope_fixture.foldername(name))[1] = ANY (ARRAY['teams'::text, 'womens_teams'::text])) AND (EXISTS ( SELECT 1
   FROM phase19_hq_scope_fixture.profile_claim_requests c
  WHERE ((c.entity_type = 'team'::text) AND ((c.entity_id)::text = (phase19_hq_scope_fixture.foldername(objects.name))[2]) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = 'approved'::text))))));
ALTER POLICY "approved team claimants delete own official updates" ON phase19_hq_scope_fixture.team_fanfeed_posts USING (((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM phase19_hq_scope_fixture.profile_claim_requests c
  WHERE ((c.entity_type = 'team'::text) AND (c.entity_id = team_fanfeed_posts.team_id) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = 'approved'::text))))));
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
DROP TRIGGER profile_claim_team_fan_group_moderator ON phase19_hq_scope_fixture.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR UPDATE OF status ON phase19_hq_scope_fixture.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION phase19_hq_scope_fixture.transfer_team_fan_group_moderator();
DROP TRIGGER enforce_team_claim_directory ON phase19_hq_scope_fixture.profile_claim_requests;
DROP FUNCTION phase19_hq_scope_fixture.enforce_team_claim_directory();
DROP INDEX phase19_hq_scope_fixture.profile_claim_one_pending_per_entity_idx;
DROP INDEX phase19_hq_scope_fixture.profile_claim_one_approved_per_entity_idx;
ALTER TABLE phase19_hq_scope_fixture.profile_claim_requests DROP CONSTRAINT team_claim_explicit_directory;
ALTER TABLE phase19_hq_scope_fixture.profile_claim_requests DROP COLUMN team_directory;
CREATE UNIQUE INDEX profile_claim_one_approved_per_entity_idx ON phase19_hq_scope_fixture.profile_claim_requests USING btree (entity_type, entity_id) WHERE (status = 'approved'::text);
CREATE UNIQUE INDEX profile_claim_one_pending_per_entity_idx ON phase19_hq_scope_fixture.profile_claim_requests USING btree (entity_type, entity_id) WHERE (status = 'pending'::text);
DO $exact$ BEGIN IF (SELECT funcs FROM hq_combined_baseline) IS DISTINCT FROM (SELECT md5(string_agg(pg_get_functiondef(p.oid),E'\n' ORDER BY p.proname)) FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace WHERE ns.nspname='phase19_hq_scope_fixture') OR (SELECT policies FROM hq_combined_baseline) IS DISTINCT FROM (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY tablename,policyname)) FROM pg_policies p WHERE schemaname='phase19_hq_scope_fixture') OR (SELECT indexes FROM hq_combined_baseline) IS DISTINCT FROM (SELECT md5(string_agg(pg_get_indexdef(i.indexrelid),E'\n' ORDER BY pg_get_indexdef(i.indexrelid))) FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='phase19_hq_scope_fixture') THEN RAISE EXCEPTION 'Combined unused rollback mismatch'; END IF; END $exact$;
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
-- TEAMHQ-1 Part A: private, club-scoped manager grants and immutable audit events.
-- Migration is staged only; do not apply to production without review.
-- One approved team owner per club, prerequisite for atomic transfer.
-- Read-only production preflight found zero duplicate approved rows.
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(p_actor uuid,p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT p_actor IS NOT NULL AND p_club IS NOT NULL AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.teams t WHERE t.id=p_club AND t.active IS TRUE)
 AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.requester_id=p_actor AND c.entity_type='team' AND c.team_directory='men' AND c.entity_id=p_club AND c.status='approved')
$fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid) TO service_role;
-- The directory-scoped approved claim index already enforces uniqueness.

create table phase19_hq_scope_fixture.team_hq_staff (
  club_id uuid not null references phase19_hq_scope_fixture.teams(id) on delete cascade,
  user_id uuid not null references phase19_hq_scope_fixture.users(id) on delete cascade,
  invited_by uuid not null references phase19_hq_scope_fixture.users(id),
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (club_id, user_id)
);
create table phase19_hq_scope_fixture.team_hq_invitations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references phase19_hq_scope_fixture.teams(id) on delete cascade,
  invitee_email text not null,
  invited_by uuid not null references phase19_hq_scope_fixture.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references phase19_hq_scope_fixture.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint team_hq_invite_seven_days check (expires_at <= created_at + interval '7 days'),
  constraint team_hq_invite_email_valid check (length(trim(invitee_email)) between 3 and 254)
);
create table phase19_hq_scope_fixture.team_hq_audit (
  id bigint generated always as identity primary key,
  club_id uuid not null references phase19_hq_scope_fixture.teams(id),
  actor_id uuid not null references phase19_hq_scope_fixture.users(id),
  target_user_id uuid references phase19_hq_scope_fixture.users(id),
  action text not null check (action in ('invite','accept','revoke','transfer','profile_edit','roster_change','verify_stint','review_reply','fan_pin','fan_remove','fan_mute')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists team_hq_invitations_club_expiry_idx on phase19_hq_scope_fixture.team_hq_invitations(club_id,expires_at);
create index if not exists team_hq_audit_club_created_idx on phase19_hq_scope_fixture.team_hq_audit(club_id,created_at desc);
alter table phase19_hq_scope_fixture.team_hq_staff enable row level security;
alter table phase19_hq_scope_fixture.team_hq_invitations enable row level security;
alter table phase19_hq_scope_fixture.team_hq_audit enable row level security;
alter table phase19_hq_scope_fixture.team_hq_staff force row level security;
alter table phase19_hq_scope_fixture.team_hq_invitations force row level security;
alter table phase19_hq_scope_fixture.team_hq_audit force row level security;
revoke all on phase19_hq_scope_fixture.team_hq_staff from public,anon,authenticated,service_role;
revoke all on phase19_hq_scope_fixture.team_hq_invitations from public,anon,authenticated,service_role;
revoke all on phase19_hq_scope_fixture.team_hq_audit from public,anon,authenticated,service_role;
revoke all on sequence phase19_hq_scope_fixture.team_hq_audit_id_seq from public,anon,authenticated,service_role;
-- No client-side policies or direct mutation privileges. A future authenticated,
-- atomic server/RPC flow must validate approved owner claim, verified invitee
-- identity and invitation expiry, then write staff + audit in one transaction.

-- Atomic invitation creation: the caller identity must come from a verified
-- server session. Never expose this function to browser roles.
create or replace function phase19_hq_scope_fixture.team_hq_create_invitation(
  p_actor uuid, p_club uuid, p_email text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_email text := lower(trim(p_email));
begin
  if p_actor is null or p_club is null or v_email is null or
     length(v_email) not between 3 and 254 or position('@' in v_email) < 2 then
    raise exception 'Invalid invitation request';
  end if;
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  -- Prevent invitation spam and duplicate outstanding invitations.
  -- Serialize owner invitation creation so concurrent requests cannot bypass
  -- the per-club limit or duplicate check.
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  if (select count(*) from phase19_hq_scope_fixture.team_hq_invitations
      where invited_by = p_actor and club_id = p_club
        and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Invitation rate limit reached';
  end if;
  if exists (
    select 1 from phase19_hq_scope_fixture.team_hq_invitations
    where club_id = p_club and lower(trim(invitee_email)) = v_email
      and accepted_at is null and revoked_at is null and expires_at > now()
  ) then
    raise exception 'An active invitation already exists for this email';
  end if;
  insert into phase19_hq_scope_fixture.team_hq_invitations (club_id,invitee_email,invited_by)
    values (p_club,v_email,p_actor) returning id into v_id;
  insert into phase19_hq_scope_fixture.team_hq_audit (club_id,actor_id,action,detail)
    values (p_club,p_actor,'invite',jsonb_build_object('invitation_id',v_id));
  return v_id;
end;
$$;
revoke all on function phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text) from public,anon,authenticated;
grant execute on function phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text) to service_role;

-- Accept an invitation and create staff access + audit atomically.
-- Only the service role may call this function; the API must authenticate the
-- bearer token and pass the verified auth user ID, never a client-supplied ID.
create or replace function phase19_hq_scope_fixture.team_hq_accept_invitation(
  p_actor uuid, p_invitation uuid
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv phase19_hq_scope_fixture.team_hq_invitations%rowtype;
  v_email text;
begin
  if p_actor is null or p_invitation is null then
    raise exception 'Invalid invitation request';
  end if;
  select * into v_inv from phase19_hq_scope_fixture.team_hq_invitations where id = p_invitation;
  if not found then raise exception 'Invitation is unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || v_inv.club_id::text, 0));
  select * into v_inv from phase19_hq_scope_fixture.team_hq_invitations where id = p_invitation for update;
  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null
     or now() >= v_inv.expires_at then
    raise exception 'Invitation is unavailable';
  end if;
  select lower(trim(email)) into v_email from phase19_hq_scope_fixture.users
    where id = p_actor and email_confirmed_at is not null;
  if v_email is null or v_email <> lower(trim(v_inv.invitee_email)) then
    raise exception 'Verified invitee email does not match';
  end if;
  if p_actor = v_inv.invited_by or not phase19_hq_scope_fixture.team_hq_claim_owner(v_inv.invited_by,v_inv.club_id) or not (EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))) then
    raise exception 'Inviting club owner is no longer eligible';
  end if;
  insert into phase19_hq_scope_fixture.team_hq_staff (club_id,user_id,invited_by,accepted_at,revoked_at)
    values (v_inv.club_id,p_actor,v_inv.invited_by,now(),null)
    on conflict (club_id,user_id) do update
      set invited_by = excluded.invited_by, accepted_at = excluded.accepted_at, revoked_at = null;
  update phase19_hq_scope_fixture.team_hq_invitations
    set accepted_by = p_actor, accepted_at = now()
    where id = p_invitation;
  insert into phase19_hq_scope_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (v_inv.club_id,p_actor,p_actor,'accept',jsonb_build_object('invitation_id',p_invitation));
  return v_inv.club_id;
end;
$$;
revoke all on function phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid) to service_role;

-- Atomic owner-only revocation; lock the target grant to serialize changes.
create or replace function phase19_hq_scope_fixture.team_hq_revoke_manager(
  p_actor uuid, p_club uuid, p_target uuid
) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_staff phase19_hq_scope_fixture.team_hq_staff%rowtype;
begin
  if p_actor is null or p_club is null or p_target is null or p_actor = p_target then
    raise exception 'Invalid revocation';
  end if;
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  select * into v_staff from phase19_hq_scope_fixture.team_hq_staff
    where club_id = p_club and user_id = p_target and revoked_at is null
    for update;
  if not found then raise exception 'Active manager grant not found'; end if;
  update phase19_hq_scope_fixture.team_hq_staff set revoked_at = now()
    where club_id = p_club and user_id = p_target;
  update phase19_hq_scope_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and accepted_by = p_target and revoked_at is null;
  -- Invalidate pending invitations addressed to the same verified account.
  -- Otherwise an owner could revoke a manager while a second invitation
  -- remains available for immediate re-acceptance.
  update phase19_hq_scope_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and revoked_at is null and accepted_at is null
      and lower(trim(invitee_email)) = (
        select lower(trim(email)) from phase19_hq_scope_fixture.users where id = p_target
      );
  insert into phase19_hq_scope_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (p_club,p_actor,p_target,'revoke',jsonb_build_object('prior_inviter',v_staff.invited_by));
  return true;
end;
$$;
revoke all on function phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid) to service_role;

DO $verify$ BEGIN IF EXISTS(SELECT FROM pg_class c WHERE c.oid IN ('phase19_hq_scope_fixture.team_hq_staff'::regclass,'phase19_hq_scope_fixture.team_hq_invitations'::regclass,'phase19_hq_scope_fixture.team_hq_audit'::regclass) AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role'))r(role) WHERE has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR NOT has_function_privilege('service_role',p.oid,'EXECUTE') OR NOT p.prosecdef OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[])) THEN RAISE EXCEPTION 'Staff access boundary incorrect'; END IF; END $verify$;
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_staff_execute(p_operation jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); op text; club uuid; invitation uuid; target uuid; expected text[]; result jsonb;
BEGIN
 IF a IS NULL OR phase19_hq_scope_fixture.confirm_active_account_session() IS DISTINCT FROM true OR phase19_hq_scope_fixture.mfa_satisfied() IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.profiles p WHERE p.id=a AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') OR EXISTS(SELECT FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=a AND d.status IN ('pending','processing','failed','completed')) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_operation) IS DISTINCT FROM 'object' OR length(p_operation::text)>2048 THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 op:=p_operation->>'action';
 expected:=CASE op WHEN 'list_clubs' THEN ARRAY['action'] WHEN 'list_staff' THEN ARRAY['action','directory','clubId'] WHEN 'invite' THEN ARRAY['action','directory','clubId','email'] WHEN 'accept' THEN ARRAY['action','invitationId'] WHEN 'revoke' THEN ARRAY['action','directory','clubId','userId'] ELSE NULL END;
 IF expected IS NULL OR NOT (p_operation ?& expected) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) k(key) WHERE NOT(k.key=ANY(expected))) OR EXISTS(SELECT 1 FROM jsonb_each(p_operation) j WHERE jsonb_typeof(j.value)<>'string') THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 IF op='list_clubs' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (SELECT DISTINCT c.entity_id AS "clubId", 'men'::text AS directory FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.requester_id=a AND c.entity_type='team' AND c.status='approved' AND phase19_hq_scope_fixture.team_hq_claim_owner(a,c.entity_id) ORDER BY c.entity_id LIMIT 100) q;
  RETURN result;
 END IF;
 IF op='accept' THEN
  invitation:=(p_operation->>'invitationId')::uuid;
  RETURN jsonb_build_object('clubId',phase19_hq_scope_fixture.team_hq_accept_invitation(a,invitation),'directory','men');
 END IF;
 IF p_operation->>'directory' IS DISTINCT FROM 'men' THEN RAISE EXCEPTION 'Unavailable directory' USING ERRCODE='42501'; END IF;
 club:=(p_operation->>'clubId')::uuid;
 IF NOT phase19_hq_scope_fixture.team_hq_claim_owner(a,club) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF op='invite' THEN
  IF length(p_operation->>'email')>254 OR (p_operation->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid email' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('invitationId',phase19_hq_scope_fixture.team_hq_create_invitation(a,club,p_operation->>'email'));
 ELSIF op='revoke' THEN
  target:=(p_operation->>'userId')::uuid;
  RETURN to_jsonb(phase19_hq_scope_fixture.team_hq_revoke_manager(a,club,target));
 ELSIF op='list_staff' THEN
  SELECT jsonb_build_object('staff',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT s.user_id AS "userId",s.accepted_at AS "acceptedAt" FROM phase19_hq_scope_fixture.team_hq_staff s WHERE s.club_id=club AND s.revoked_at IS NULL ORDER BY s.accepted_at DESC,s.user_id LIMIT 100) q),'[]'::jsonb),'invitations',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT i.id AS "invitationId",i.invitee_email AS email,i.expires_at AS "expiresAt" FROM phase19_hq_scope_fixture.team_hq_invitations i WHERE i.club_id=club AND i.invited_by=a AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC,i.id LIMIT 100) q),'[]'::jsonb)) INTO result;
  RETURN result;
 END IF;
 RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_staff_execute(jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid),phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text),phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid),phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid) FROM service_role;

DO $verify$ BEGIN
IF NOT has_function_privilege('authenticated','phase19_hq_scope_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('anon','phase19_hq_scope_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('service_role','phase19_hq_scope_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('phase19_hq_scope_fixture.team_hq_claim_owner(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'phase19_hq_scope_fixture.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'phase19_hq_scope_fixture.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND EXISTS(SELECT FROM (VALUES('authenticated'),('anon'),('service_role'))r(role) WHERE has_function_privilege(r.role,p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Dispatcher ACL failure'; END IF;
END $verify$;

CREATE TABLE phase19_hq_scope_fixture.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE FUNCTION phase19_hq_scope_fixture.hoopfeed_share_sender_unblocked(p_sender_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT auth.uid() IS NOT NULL AND p_sender_id IS NOT NULL AND NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.user_blocks b WHERE (b.blocker_id=auth.uid() AND b.blocked_id=p_sender_id) OR (b.blocker_id=p_sender_id AND b.blocked_id=auth.uid())) $$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.hoopfeed_share_sender_unblocked(uuid) FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.hoopfeed_share_sender_unblocked(uuid) TO authenticated;
ALTER TABLE phase19_hq_scope_fixture.reviews ADD COLUMN coach_id uuid;
ALTER TABLE phase19_hq_scope_fixture.reviews ADD COLUMN reader uuid;
ALTER TABLE phase19_hq_scope_fixture.reviews ENABLE ROW LEVEL SECURITY;
GRANT SELECT(id,team_id,coach_id,status) ON phase19_hq_scope_fixture.reviews TO authenticated;
CREATE POLICY review_fixture_read ON phase19_hq_scope_fixture.reviews FOR SELECT TO authenticated USING(reader=auth.uid());
ALTER TABLE phase19_hq_scope_fixture.profiles ENABLE ROW LEVEL SECURITY; GRANT SELECT ON phase19_hq_scope_fixture.profiles TO authenticated; CREATE POLICY own_profile ON phase19_hq_scope_fixture.profiles FOR SELECT TO authenticated USING(id=auth.uid());
GRANT SELECT ON phase19_hq_scope_fixture.teams TO authenticated;
INSERT INTO phase19_hq_scope_fixture.users VALUES('cccccccc-cccc-4ccc-8ccc-cccccccccccc','other@example.test',now());
INSERT INTO phase19_hq_scope_fixture.profiles VALUES('cccccccc-cccc-4ccc-8ccc-cccccccccccc',true,'manager','normal');
INSERT INTO phase19_hq_scope_fixture.teams(id,active) VALUES('99999999-9999-4999-8999-999999999999',true);
INSERT INTO phase19_hq_scope_fixture.profile_claim_requests VALUES(1,'team','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','approved','men');
INSERT INTO phase19_hq_scope_fixture.profile_claim_requests VALUES(2,'team','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','pending','women');
INSERT INTO phase19_hq_scope_fixture.reviews(id,team_id,status,reader) VALUES('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','approved','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),('33333333-3333-4333-8333-333333333333','99999999-9999-4999-8999-999999999999','approved','cccccccc-cccc-4ccc-8ccc-cccccccccccc');

CREATE FUNCTION phase19_hq_scope_fixture.team_hq_can_manage_men(p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND coalesce(auth.jwt()->>'is_anonymous','false')='false' AND NOT (auth.jwt() ? 'client_id')
 AND phase19_hq_scope_fixture.confirm_active_account_session() IS TRUE AND phase19_hq_scope_fixture.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM phase19_hq_scope_fixture.profiles p WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.account_type IN ('coach','manager') AND p.moderation_status='normal')
 AND NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=auth.uid() AND d.status IN ('pending','processing','failed','completed'))
 AND (phase19_hq_scope_fixture.team_hq_claim_owner(auth.uid(),p_club) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_staff s WHERE s.club_id=p_club AND s.user_id=auth.uid() AND s.revoked_at IS NULL AND phase19_hq_scope_fixture.team_hq_claim_owner(s.invited_by,p_club)))
$fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_can_manage_men(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_can_manage_men(uuid) TO authenticated;
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_can_respond(p_type text,p_entity uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT CASE WHEN p_type='team' THEN phase19_hq_scope_fixture.team_hq_can_manage_men(p_entity)
 WHEN p_type='coach' THEN auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND coalesce(auth.jwt()->>'is_anonymous','false')='false' AND NOT (auth.jwt() ? 'client_id') AND phase19_hq_scope_fixture.confirm_active_account_session() IS TRUE AND phase19_hq_scope_fixture.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM phase19_hq_scope_fixture.profiles p WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.account_type IN ('coach','manager') AND p.moderation_status='normal')
 AND NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=auth.uid() AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.entity_type='coach' AND c.team_directory IS NULL AND c.entity_id=p_entity AND c.requester_id=auth.uid() AND c.status='approved')
 ELSE false END
$fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_can_respond(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_can_respond(text,uuid) TO authenticated;
CREATE TABLE phase19_hq_scope_fixture.team_roster_spots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 team_id uuid NOT NULL REFERENCES phase19_hq_scope_fixture.teams(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES phase19_hq_scope_fixture.profiles(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 3 AND 160),
 description text CHECK(char_length(description)<=2000),
 season text CHECK(char_length(season)<=80),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 expires_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at IS NULL OR expires_at>created_at)
);
CREATE INDEX team_roster_spots_team_status_idx ON phase19_hq_scope_fixture.team_roster_spots(team_id,status,created_at DESC);
ALTER TABLE phase19_hq_scope_fixture.team_roster_spots ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase19_hq_scope_fixture.team_roster_spots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON phase19_hq_scope_fixture.team_roster_spots FROM PUBLIC,anon,authenticated,service_role;

-- No anonymous access, raw creator identifiers, direct deletes, or client changes
-- to authorship/club identity. Existing canonical session + MFA checks are used.
CREATE POLICY roster_spot_session_gate ON phase19_hq_scope_fixture.team_roster_spots
 AS RESTRICTIVE FOR ALL TO authenticated
 USING (
   (SELECT auth.uid()) IS NOT NULL AND (SELECT auth.jwt()->>'role')='authenticated'
   AND (SELECT coalesce(auth.jwt()->>'is_anonymous','false'))='false'
   AND NOT (SELECT auth.jwt() ? 'client_id')
   AND (SELECT phase19_hq_scope_fixture.confirm_active_account_session()) IS TRUE
   AND (SELECT phase19_hq_scope_fixture.mfa_satisfied()) IS TRUE
   AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profiles p WHERE p.id=(SELECT auth.uid())
      AND p.is_adult IS TRUE AND p.moderation_status='normal'
      AND p.account_type IN ('player','coach','agent','scout','manager','club_admin'))
 )
 WITH CHECK (
   (SELECT auth.uid()) IS NOT NULL AND (SELECT auth.jwt()->>'role')='authenticated'
   AND (SELECT coalesce(auth.jwt()->>'is_anonymous','false'))='false'
   AND NOT (SELECT auth.jwt() ? 'client_id')
   AND (SELECT phase19_hq_scope_fixture.confirm_active_account_session()) IS TRUE
   AND (SELECT phase19_hq_scope_fixture.mfa_satisfied()) IS TRUE
   AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.profiles p WHERE p.id=(SELECT auth.uid())
      AND p.is_adult IS TRUE AND p.moderation_status='normal'
      AND p.account_type IN ('coach','manager','club_admin'))
 );
-- Reuse the deployed caller-bound bilateral block check. The listing's hidden
-- creator is supplied by the row, never by the client; no raw block rows or
-- creator identifiers need to become readable for this policy.
CREATE POLICY roster_spot_read ON phase19_hq_scope_fixture.team_roster_spots FOR SELECT TO authenticated
 USING (status='open' AND (expires_at IS NULL OR expires_at>now())
   AND phase19_hq_scope_fixture.hoopfeed_share_sender_unblocked(created_by)
   AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.teams t WHERE t.id=team_roster_spots.team_id AND t.active IS TRUE));
CREATE POLICY roster_spot_owner_read ON phase19_hq_scope_fixture.team_roster_spots FOR SELECT TO authenticated
 USING (created_by=(SELECT auth.uid()) AND phase19_hq_scope_fixture.team_hq_can_manage_men(team_roster_spots.team_id));
CREATE POLICY roster_spot_publish ON phase19_hq_scope_fixture.team_roster_spots FOR INSERT TO authenticated
 WITH CHECK (created_by=(SELECT auth.uid()) AND status='open'
   AND (expires_at IS NULL OR expires_at>now())
   AND EXISTS(SELECT 1 FROM phase19_hq_scope_fixture.teams t WHERE t.id=team_roster_spots.team_id AND t.active IS TRUE)
   AND phase19_hq_scope_fixture.team_hq_can_manage_men(team_roster_spots.team_id));
CREATE POLICY roster_spot_close ON phase19_hq_scope_fixture.team_roster_spots FOR UPDATE TO authenticated
 USING (created_by=(SELECT auth.uid()) AND status='open'
   AND phase19_hq_scope_fixture.team_hq_can_manage_men(team_roster_spots.team_id))
 WITH CHECK (created_by=(SELECT auth.uid()) AND status='closed'
   AND phase19_hq_scope_fixture.team_hq_can_manage_men(team_roster_spots.team_id));
GRANT SELECT(id,team_id,title,description,season,status,expires_at,created_at),
 INSERT(team_id,created_by,title,description,season,status,expires_at),UPDATE(status)
 ON phase19_hq_scope_fixture.team_roster_spots TO authenticated;
-- No historical job backfill, notification trigger, automatic expiry or deletion.
-- The RESTRICT FKs intentionally require accepted account-deletion reconciliation
-- before release. Club-listed openings are not independently verified job offers.

CREATE TABLE phase19_hq_scope_fixture.review_official_responses(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),review_id uuid NOT NULL UNIQUE REFERENCES phase19_hq_scope_fixture.reviews(id) ON DELETE CASCADE,
 entity_type text NOT NULL CHECK(entity_type IN ('team','coach')),entity_id uuid NOT NULL,
 responder_id uuid NOT NULL REFERENCES phase19_hq_scope_fixture.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(btrim(body)) BETWEEN 1 AND 2000),created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE phase19_hq_scope_fixture.review_official_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase19_hq_scope_fixture.review_official_responses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON phase19_hq_scope_fixture.review_official_responses FROM PUBLIC,anon,authenticated,service_role;
-- The invoker's actual review RLS remains the authority for reading/replying.
CREATE POLICY response_read ON phase19_hq_scope_fixture.review_official_responses FOR SELECT TO authenticated USING(
 phase19_hq_scope_fixture.confirm_active_account_session() IS TRUE AND phase19_hq_scope_fixture.mfa_satisfied() IS TRUE
 AND phase19_hq_scope_fixture.hoopfeed_share_sender_unblocked(responder_id)
 AND EXISTS(SELECT FROM phase19_hq_scope_fixture.reviews r WHERE r.id=review_official_responses.review_id AND r.status='approved'
 AND ((review_official_responses.entity_type='team' AND r.team_id=review_official_responses.entity_id)
 OR (review_official_responses.entity_type='coach' AND r.coach_id=review_official_responses.entity_id))));
CREATE POLICY response_insert ON phase19_hq_scope_fixture.review_official_responses FOR INSERT TO authenticated WITH CHECK(
 responder_id=auth.uid() AND phase19_hq_scope_fixture.team_hq_can_respond(entity_type,entity_id) IS TRUE
 AND EXISTS(SELECT FROM phase19_hq_scope_fixture.reviews r WHERE r.id=review_official_responses.review_id AND r.status='approved'
 AND ((review_official_responses.entity_type='team' AND r.team_id=review_official_responses.entity_id)
 OR (review_official_responses.entity_type='coach' AND r.coach_id=review_official_responses.entity_id))));
GRANT SELECT(id,review_id,body,created_at),INSERT(review_id,entity_type,entity_id,responder_id,body) ON phase19_hq_scope_fixture.review_official_responses TO authenticated;
CREATE TEMP TABLE hq_cap_invite(id uuid); GRANT SELECT,INSERT ON hq_cap_invite TO authenticated;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ DECLARE r jsonb; BEGIN IF NOT phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') OR phase19_hq_scope_fixture.team_hq_can_manage_men('99999999-9999-4999-8999-999999999999') THEN RAISE EXCEPTION 'Owner scope wrong'; END IF; r:=phase19_hq_scope_fixture.team_hq_staff_execute('{"action":"invite","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","email":"staff@example.test"}'); INSERT INTO hq_cap_invite VALUES((r->>'invitationId')::uuid); END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN IF phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Pending staff granted'; END IF; PERFORM phase19_hq_scope_fixture.team_hq_staff_execute(jsonb_build_object('action','accept','invitationId',(SELECT id FROM hq_cap_invite))); IF NOT phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') OR phase19_hq_scope_fixture.team_hq_can_manage_men('99999999-9999-4999-8999-999999999999') THEN RAISE EXCEPTION 'Accepted staff scope wrong'; END IF; END $test$;
INSERT INTO phase19_hq_scope_fixture.team_roster_spots(team_id,created_by,title) VALUES('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Fixture opening');
INSERT INTO phase19_hq_scope_fixture.review_official_responses(review_id,entity_type,entity_id,responder_id,body) VALUES('22222222-2222-4222-8222-222222222222','team','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Fixture reply');
DO $test$ BEGIN
IF (SELECT count(id) FROM phase19_hq_scope_fixture.team_roster_spots)<>1 OR (SELECT count(id) FROM phase19_hq_scope_fixture.review_official_responses)<>1 THEN RAISE EXCEPTION 'Staff records missing'; END IF;
BEGIN INSERT INTO phase19_hq_scope_fixture.team_roster_spots(team_id,created_by,title) VALUES('99999999-9999-4999-8999-999999999999','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Wrong club'); RAISE EXCEPTION 'Cross club roster allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
BEGIN INSERT INTO phase19_hq_scope_fixture.review_official_responses(review_id,entity_type,entity_id,responder_id,body) VALUES('33333333-3333-4333-8333-333333333333','team','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Wrong review'); RAISE EXCEPTION 'Cross review allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
BEGIN PERFORM responder_id FROM phase19_hq_scope_fixture.review_official_responses; RAISE EXCEPTION 'Raw responder leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
BEGIN UPDATE phase19_hq_scope_fixture.review_official_responses SET body='edited'; RAISE EXCEPTION 'Reply editable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
UPDATE phase19_hq_scope_fixture.team_roster_spots SET status='closed' WHERE team_id='11111111-1111-4111-8111-111111111111'; IF NOT FOUND THEN RAISE EXCEPTION 'Staff close failed'; END IF;
END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true),set_config('request.jwt.claims','{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN IF (SELECT count(id) FROM phase19_hq_scope_fixture.review_official_responses)<>0 OR phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Unrelated review or staff capability leak'; END IF; END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal2"}',true); SELECT phase19_hq_scope_fixture.team_hq_staff_execute('{"action":"revoke","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","userId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}'); RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN IF phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Revoked staff still authorized'; END IF; BEGIN INSERT INTO phase19_hq_scope_fixture.team_roster_spots(team_id,created_by,title) VALUES('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Revoked staff opening'); RAISE EXCEPTION 'Revoked staff allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal1"}',true);
DO $test$ BEGIN IF phase19_hq_scope_fixture.team_hq_can_manage_men('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'MFA bypass'; END IF; END $test$; RESET ROLE;
SELECT 'delegated roster and immutable official reply: scoped grants, review RLS inheritance, raw identity denial, revocation and MFA passed' AS result; ROLLBACK;