-- Disposable PostgreSQL 17 production-derived directory schema slice (2026-12-13).
-- Exact catalog columns/defaults, constraints, indexes and four directory triggers.
-- Synthetic auth.users/profiles dependencies only; no RLS policies/grants or full restore.
-- No production credentials, user data, migrations or deployment.
do $fixture_guard$
begin
  if current_database() <> 'hoopcheck_directory_acceptance'
     or current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then
    raise exception 'Disposable directory fixture and explicit opt-in required';
  end if;
  if to_regclass('public.teams') is not null or to_regclass('public.leagues') is not null
     or to_regclass('public.womens_teams') is not null or to_regclass('public.womens_leagues') is not null then
    raise exception 'Fixture requires an empty database';
  end if;
end $fixture_guard$;
begin;
create extension if not exists pg_trgm;
create schema auth;
create table auth.users(id uuid primary key);
create table public.profiles(id uuid primary key);
create table public."directory_sources" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "base_url" text,
  "documentation_url" text,
  "license_notes" text,
  "active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "connector_key" text,
  "license_status" text default 'pending'::text not null,
  "commercial_use_allowed" boolean default false not null,
  "redistribution_allowed" boolean default false not null,
  "attribution_required" boolean default false not null,
  "terms_url" text,
  "license_evidence" text,
  "verified_at" timestamp with time zone,
  "verified_by" uuid,
  constraint "directory_sources_license_status_check" CHECK ((license_status = ANY (ARRAY['pending'::text, 'approved'::text, 'suspended'::text, 'expired'::text, 'not_required'::text]))),
  constraint "directory_sources_name_key" UNIQUE (name),
  constraint "directory_sources_pkey" PRIMARY KEY (id)
);
create table public."leagues" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "country" text,
  "level" text,
  "created_at" timestamp with time zone default now() not null,
  "external_id" text,
  "website" text,
  "logo_url" text,
  "season" text,
  "source" text,
  "last_synced_at" timestamp with time zone,
  "active" boolean default true not null,
  "source_id" uuid,
  "basketball_type" text default 'mens'::text not null,
  constraint "leagues_basketball_type_check" CHECK ((basketball_type = ANY (ARRAY['mens'::text, 'womens'::text]))),
  constraint "leagues_pkey" PRIMARY KEY (id),
  constraint "leagues_source_id_fkey" FOREIGN KEY (source_id) REFERENCES directory_sources(id) ON DELETE SET NULL
);
create table public."womens_leagues" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "country" text,
  "level" text,
  "active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "womens_leagues_pkey" PRIMARY KEY (id)
);
create table public."teams" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "country" text,
  "league_name" text,
  "city" text,
  "created_at" timestamp with time zone default now() not null,
  "external_id" text,
  "website" text,
  "logo_url" text,
  "league_id" uuid,
  "source" text,
  "last_synced_at" timestamp with time zone,
  "active" boolean default true not null,
  "source_id" uuid,
  "basketball_type" text default 'mens'::text not null,
  "logo_bg" text default 'transparent'::text not null,
  constraint "teams_basketball_type_check" CHECK ((basketball_type = ANY (ARRAY['mens'::text, 'womens'::text]))),
  constraint "teams_league_id_fkey" FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE SET NULL,
  constraint "teams_logo_bg_check" CHECK ((logo_bg = ANY (ARRAY['transparent'::text, 'light'::text, 'dark'::text]))),
  constraint "teams_pkey" PRIMARY KEY (id),
  constraint "teams_source_id_fkey" FOREIGN KEY (source_id) REFERENCES directory_sources(id) ON DELETE SET NULL
);
create table public."womens_teams" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "country" text,
  "city" text,
  "league_id" uuid,
  "active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "league_name" text,
  "logo_url" text,
  "logo_bg" text default 'transparent'::text not null,
  constraint "womens_teams_league_id_fkey" FOREIGN KEY (league_id) REFERENCES womens_leagues(id) ON DELETE SET NULL,
  constraint "womens_teams_logo_bg_check" CHECK ((logo_bg = ANY (ARRAY['transparent'::text, 'light'::text, 'dark'::text]))),
  constraint "womens_teams_pkey" PRIMARY KEY (id)
);
create table public."team_fan_groups" (
  "team_id" uuid not null,
  "group_name" text not null,
  "join_mode" text default 'open'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "team_fan_groups_join_mode_check" CHECK ((join_mode = ANY (ARRAY['open'::text, 'approval'::text]))),
  constraint "team_fan_groups_pkey" PRIMARY KEY (team_id),
  constraint "team_fan_groups_team_id_fkey" FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
);
create table public."team_fan_group_moderators" (
  "id" uuid default gen_random_uuid() not null,
  "team_id" uuid not null,
  "user_id" uuid,
  "moderator_type" text not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "team_fan_group_moderator_user_unique" UNIQUE (team_id, user_id),
  constraint "team_fan_group_moderators_moderator_type_check" CHECK ((moderator_type = ANY (ARRAY['platform'::text, 'club_admin'::text, 'fan_co_moderator'::text]))),
  constraint "team_fan_group_moderators_pkey" PRIMARY KEY (id),
  constraint "team_fan_group_moderators_team_id_fkey" FOREIGN KEY (team_id) REFERENCES team_fan_groups(team_id) ON DELETE CASCADE,
  constraint "team_fan_group_moderators_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);
create table public."user_preferences" (
  "user_id" uuid not null,
  "theme" text default 'dark'::text not null,
  "notifications_enabled" boolean default true not null,
  "reduced_motion" boolean default false not null,
  "updated_at" timestamp with time zone default now() not null,
  "language" text default 'en'::text not null,
  constraint "user_preferences_language_check" CHECK ((language = ANY (ARRAY['en'::text, 'es'::text, 'fr'::text, 'de'::text, 'tr'::text, 'pt'::text, 'it'::text, 'el'::text, 'ar'::text]))),
  constraint "user_preferences_pkey" PRIMARY KEY (user_id),
  constraint "user_preferences_theme_check" CHECK ((theme = ANY (ARRAY['light'::text, 'dark'::text, 'dynamic'::text]))),
  constraint "user_preferences_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
create table public."user_watchlists" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "target_type" text not null,
  "target_id" uuid not null,
  "notify" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "follow" boolean default false not null,
  "alert_reviews" boolean default false not null,
  "alert_ratings" boolean default false not null,
  "alert_updates" boolean default false not null,
  "muted" boolean default false not null,
  "alert_trust_score" boolean default false not null,
  "alert_roster_spots" boolean default false not null,
  "alert_pay_warning" boolean default false not null,
  constraint "user_watchlists_pkey" PRIMARY KEY (id),
  constraint "user_watchlists_target_type_check" CHECK ((target_type = ANY (ARRAY['team'::text, 'coach'::text, 'league'::text]))),
  constraint "user_watchlists_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint "user_watchlists_user_id_target_type_target_id_key" UNIQUE (user_id, target_type, target_id)
);
create table public."notifications" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "target_type" text not null,
  "target_id" uuid not null,
  "notification_type" text not null,
  "title" text not null,
  "body" text not null,
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  constraint "group_discussion_notice_pair" CHECK (((target_type = 'group_discussion'::text) = (notification_type = 'group_channel_message'::text))),
  constraint "group_invite_notice_pair" CHECK (((target_type = 'group_invite'::text) = (notification_type = 'group_invitation'::text))),
  constraint "hoopchat_notification_pair_check" CHECK (((target_type = 'conversation'::text) = (notification_type = 'chat_message'::text))),
  constraint "notifications_notification_type_check" CHECK (((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text])) OR (notification_type = 'chat_message'::text) OR (notification_type = 'trust_score'::text) OR (notification_type = ANY (ARRAY['group_invitation'::text, 'group_channel_message'::text])))),
  constraint "notifications_pkey" PRIMARY KEY (id),
  constraint "notifications_target_type_check" CHECK (((target_type = ANY (ARRAY['team'::text, 'coach'::text, 'league'::text, 'game'::text])) OR (target_type = 'conversation'::text) OR (target_type = ANY (ARRAY['group_invite'::text, 'group_discussion'::text])))),
  constraint "notifications_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint "trust_score_notification_target_check" CHECK (((notification_type <> 'trust_score'::text) OR (target_type = ANY (ARRAY['team'::text, 'coach'::text]))))
);
CREATE INDEX directory_sources_connector_key_idx ON public.directory_sources USING btree (connector_key);
CREATE INDEX leagues_active_name_idx ON public.leagues USING btree (name) WHERE (active = true);
CREATE INDEX leagues_basketball_type_active_idx ON public.leagues USING btree (basketball_type, active);
CREATE INDEX leagues_country_trgm_idx ON public.leagues USING gin (country gin_trgm_ops);
CREATE INDEX leagues_level_trgm_idx ON public.leagues USING gin (level gin_trgm_ops);
CREATE INDEX leagues_name_trgm_idx ON public.leagues USING gin (name gin_trgm_ops);
CREATE UNIQUE INDEX leagues_source_external_id_key ON public.leagues USING btree (source, external_id) WHERE ((source IS NOT NULL) AND (external_id IS NOT NULL));
CREATE INDEX leagues_source_id_idx ON public.leagues USING btree (source_id);
CREATE INDEX hoopchat_notification_thread_read_idx ON public.notifications USING btree (user_id, target_id, id) WHERE ((target_type = 'conversation'::text) AND (notification_type = 'chat_message'::text) AND (read_at IS NULL));
CREATE INDEX notifications_user_created_idx ON public.notifications USING btree (user_id, created_at DESC);
CREATE INDEX team_fan_group_moderators_user_idx ON public.team_fan_group_moderators USING btree (user_id, team_id);
CREATE UNIQUE INDEX team_fan_group_one_platform_moderator_idx ON public.team_fan_group_moderators USING btree (team_id) WHERE (moderator_type = 'platform'::text);
CREATE INDEX idx_teams_country_active ON public.teams USING btree (country) WHERE (active = true);
CREATE INDEX idx_teams_league_active ON public.teams USING btree (league_id, active);
CREATE INDEX idx_teams_league_id_active ON public.teams USING btree (league_id) WHERE (active = true);
CREATE INDEX teams_active_name_idx ON public.teams USING btree (name) WHERE (active = true);
CREATE INDEX teams_basketball_type_active_idx ON public.teams USING btree (basketball_type, active);
CREATE INDEX teams_city_trgm_idx ON public.teams USING gin (city gin_trgm_ops);
CREATE INDEX teams_country_trgm_idx ON public.teams USING gin (country gin_trgm_ops);
CREATE INDEX teams_league_id_idx ON public.teams USING btree (league_id);
CREATE INDEX teams_league_name_trgm_idx ON public.teams USING gin (league_name gin_trgm_ops);
CREATE INDEX teams_name_trgm_idx ON public.teams USING gin (name gin_trgm_ops);
CREATE UNIQUE INDEX teams_source_external_id_key ON public.teams USING btree (source, external_id) WHERE ((source IS NOT NULL) AND (external_id IS NOT NULL));
CREATE INDEX teams_source_id_idx ON public.teams USING btree (source_id);
CREATE INDEX user_watchlists_target_idx ON public.user_watchlists USING btree (target_type, target_id);
CREATE INDEX user_watchlists_user_idx ON public.user_watchlists USING btree (user_id);
CREATE INDEX idx_womens_teams_league_id ON public.womens_teams USING btree (league_id);
CREATE INDEX womens_teams_active_name_idx ON public.womens_teams USING btree (name) WHERE (active = true);
CREATE OR REPLACE FUNCTION public.create_entity_update_notifications()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare target_kind text; target_label text;
begin
  target_kind := case when TG_TABLE_NAME='teams' then 'team' else 'league' end;
  target_label := coalesce(new.name,'HoopCheck profile');
  insert into public.notifications(user_id,target_type,target_id,notification_type,title,body)
  select w.user_id,target_kind,new.id,'update','Update: '||target_label,'A followed basketball organization was updated on HoopCheck.'
  from public.user_watchlists w
  join public.user_preferences p on p.user_id=w.user_id
  where w.target_type=target_kind and w.target_id=new.id and w.follow=true and w.alert_updates=true and p.notifications_enabled=true;
  return new;
end; $function$;
CREATE OR REPLACE FUNCTION public.ensure_team_fan_group()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.team_fan_groups(team_id,group_name) values(new.id,new.name || ' Fan Group')
  on conflict(team_id) do update set group_name=excluded.group_name;
  if not exists (select 1 from public.team_fan_group_moderators m where m.team_id=new.id) then
    insert into public.team_fan_group_moderators(team_id,moderator_type)
    values(new.id,'platform') on conflict do nothing;
  end if;
  return new;
end; $function$;
CREATE OR REPLACE FUNCTION public.sync_womens_team_fan_group_mirror()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'DELETE' then
    delete from public.teams t
    where t.id = old.id
      and t.source = 'womens_teams_mirror';
    return old;
  end if;

  insert into public.teams as existing
    (id, name, country, city, league_name, active, basketball_type, logo_url, logo_bg, source)
  values
    (new.id, new.name, new.country, new.city, new.league_name, new.active,
     'womens', new.logo_url, new.logo_bg, 'womens_teams_mirror')
  on conflict (id) do update set
    name = excluded.name,
    country = excluded.country,
    city = excluded.city,
    league_name = excluded.league_name,
    active = excluded.active,
    basketball_type = 'womens',
    logo_url = excluded.logo_url,
    logo_bg = excluded.logo_bg
  where existing.source = 'womens_teams_mirror';

  return new;
end;
$function$;
CREATE TRIGGER leagues_update_notifications AFTER UPDATE ON public.leagues FOR EACH ROW EXECUTE FUNCTION create_entity_update_notifications();
CREATE TRIGGER teams_ensure_fan_group AFTER INSERT OR UPDATE OF name ON public.teams FOR EACH ROW EXECUTE FUNCTION ensure_team_fan_group();
CREATE TRIGGER teams_update_notifications AFTER UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION create_entity_update_notifications();
CREATE TRIGGER womens_teams_sync_fan_group_mirror AFTER INSERT OR DELETE OR UPDATE ON public.womens_teams FOR EACH ROW EXECUTE FUNCTION sync_womens_team_fan_group_mirror();
insert into public.leagues(name,country,basketball_type,season,active) values
 ('NBB','Brazil','mens','2026-27',true),
 ('Basketligaen','Denmark','mens','2026-27',true);
insert into public.leagues(id,name,country,basketball_type,season,active)
values('5979f4ac-46e4-4bbc-bbf3-469ef34ccc76','Qatar Basketball League','Qatar','mens','2026-27',true);
insert into public.leagues(name,country,basketball_type,season,active)
values('Synthetic Men League','Fixture Country','mens','2026-27',true);
insert into public.womens_leagues(name,country,active)
values('Synthetic Women League','Fixture Country',true);
insert into public.teams(name,country,league_name,league_id,basketball_type)
select 'Synthetic Existing Men','Fixture Country',name,id,'mens' from public.leagues where name='Synthetic Men League';
insert into public.womens_teams(name,country,league_name,league_id)
select 'Synthetic Existing Women','Fixture Country',name,id from public.womens_leagues where name='Synthetic Women League';
commit;
