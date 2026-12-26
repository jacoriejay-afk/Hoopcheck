-- Codify the production definition of public.create_review_notifications().
--
-- Why this migration exists (evidence, Dec 25, 2026):
--   * Migration 20261019140000_trust_journey_claims_live_hub.sql defines an earlier
--     draft of this function, and that file carries a parse defect (its closing
--     delimiter reads "end; $;" instead of "end; $$;"), so the tracked file can
--     never have been applied as-is anywhere.
--   * A read-only inspection of the production project on Dec 25, 2026 found:
--       - public.create_review_notifications() exists with the definition below,
--         which appears nowhere in this repository's migrations or candidates;
--       - supabase_migrations.schema_migrations (267 rows) contains NO row for
--         version 20261019140000.
--   * This migration therefore records production's live definition in tracked
--     source for the first time, so a database that installs the full chain ends
--     at production's actual behavior. It changes nothing in production: the
--     CREATE OR REPLACE below restates the definition production already runs.
--
-- The body is reproduced verbatim from production's pg_get_functiondef output
-- (Dec 25, 2026), with only the dollar-quote tag normalized to $$.

CREATE OR REPLACE FUNCTION public.create_review_notifications()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 AS $$
declare
  v_team_id uuid;
  v_title text;
  v_body text;
begin
  select id into v_team_id from public.teams where id = new.team_id;
  v_title := case when TG_OP='INSERT' then 'New review: '||coalesce((select name from public.teams where id = new.team_id),'a team') when TG_OP='UPDATE' then 'Review updated' else 'Review deleted' end;
  v_body := coalesce(new.comment,'A review was posted.')||' Rating: '||coalesce(new.rating::text,'—')||'/5';
  insert into public.notifications(user_id,target_type,target_id,notification_type,title,body)
  select w.user_id,'team',new.team_id,'review',v_title,v_body
  from public.user_watchlists w
  join public.user_preferences p on p.user_id=w.user_id
  where w.target_type='team' and w.target_id=new.team_id and w.follow=true and w.alert_reviews=true and p.notifications_enabled=true;
  return coalesce(new,old);
end;
$$;

-- Permissions: reproduce production's verified ACL for this function
-- (proacl read from production, Dec 25, 2026: {postgres=X/postgres,
-- service_role=X/postgres}; SECURITY DEFINER, search_path=public, owner
-- postgres). On a fresh database CREATE FUNCTION grants EXECUTE to PUBLIC by
-- default; production holds no such grant — only service_role may execute.
-- anon/authenticated hold no direct grant in production.
REVOKE EXECUTE ON FUNCTION public.create_review_notifications() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_review_notifications() TO service_role;
