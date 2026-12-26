-- Restore the live-verified create_review_notifications definition.
--
-- Why this migration exists (Dec 25, 2026): migration
-- 20261225210000_codify_create_review_notifications_production_definition.sql
-- was prepared from a browser-session transcription of production's
-- pg_get_functiondef output that proved to be FABRICATED. The body it carried
-- (variables v_team_id/v_title/v_body, reading new.comment and new.rating)
-- exists nowhere in production and cannot run against the real reviews table
-- (which has body and overall_rating, and no comment/rating columns): in the
-- isolated project it failed a fixture review insert with
-- ERROR 42703: record "new" has no field "comment".
--
-- The definition below was read DIRECTLY from production
-- (project ucbdceaieyenljcwlhnj) on Dec 25, 2026 via
-- SELECT pg_get_functiondef(oid) FROM pg_proc
-- WHERE proname='create_review_notifications', and is corroborated line for
-- line by the production schema export (hoopcheck-schema-full.sql, function
-- at lines 2811-2838). It references only real reviews columns
-- (status, team_id, league_id, coach_id). Production itself was never
-- modified by the earlier migration; this file supersedes that migration's
-- body on any database that installs the tracked chain, so fresh installs
-- end at production's actual, working definition.
--
-- Permissions: CREATE OR REPLACE preserves the existing ACL; the tail
-- re-asserts production's verified ACL (EXECUTE to service_role only).

CREATE OR REPLACE FUNCTION public.create_review_notifications()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare target_kind text; target_uuid uuid; target_label text;
begin
if new.status <> 'approved' then return new; end if;
if new.team_id is not null then
  target_kind := 'team'; target_uuid := new.team_id; select name into target_label from public.teams where id = new.team_id;
elsif new.league_id is not null then
  target_kind := 'league'; target_uuid := new.league_id; select name into target_label from public.leagues where id = new.league_id;
elsif new.coach_id is not null then
  target_kind := 'coach'; target_uuid := new.coach_id; select name into target_label from public.coaches where id = new.coach_id;
else return new; end if;

insert into public.notifications(user_id,target_type,target_id,notification_type,title,body)
select w.user_id,target_kind,target_uuid,'review','New review: '||coalesce(target_label,'HoopCheck profile'),'A new approved player review is available.'
from public.user_watchlists w join public.user_preferences p on p.user_id=w.user_id
where w.target_type=target_kind and w.target_id=target_uuid and w.follow=true and w.alert_reviews=true and p.notifications_enabled=true;

insert into public.notifications(user_id,target_type,target_id,notification_type,title,body)
select w.user_id,target_kind,target_uuid,'rating','New rating: '||coalesce(target_label,'HoopCheck profile'),'A new approved rating may change the community rating.'
from public.user_watchlists w join public.user_preferences p on p.user_id=w.user_id
where w.target_type=target_kind and w.target_id=target_uuid and w.follow=true and w.alert_ratings=true and p.notifications_enabled=true;
return new;
end; $$;

REVOKE EXECUTE ON FUNCTION public.create_review_notifications() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_review_notifications() TO service_role;
