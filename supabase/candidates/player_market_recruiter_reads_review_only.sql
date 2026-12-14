-- Review-only, apply after private foundation and operations in an isolated transaction.
-- No direct API or database grants are authorized.
CREATE FUNCTION hoopcheck_player_market.recruiter_teams()
RETURNS TABLE(team_id uuid,team_name text,country text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT t.id,t.name,t.country FROM public.teams t
 JOIN hoopcheck_player_market.recruiter_authorizations a ON a.team_id=t.id
 WHERE a.recruiter_id=hoopcheck_player_market.actor() AND hoopcheck_player_market.recruiter_for(t.id)
 ORDER BY t.name,t.id LIMIT 100
$fn$;
CREATE FUNCTION hoopcheck_player_market.recruiter_jobs(p_limit integer,p_offset integer)
RETURNS TABLE(id uuid,team_id uuid,team_name text,title text,"position" text,status text,deadline timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT j.id,j.team_id,t.name,j.title,j.position,j.status,j.deadline
 FROM hoopcheck_player_market.opportunities j JOIN public.teams t ON t.id=j.team_id
 WHERE j.recruiter_id=hoopcheck_player_market.actor() AND hoopcheck_player_market.recruiter_for(j.team_id)
 ORDER BY j.created_at DESC,j.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$fn$;
CREATE FUNCTION hoopcheck_player_market.recruiter_applicants(p_job uuid,p_limit integer,p_offset integer)
RETURNS TABLE(id uuid,opportunity_id uuid,player_id uuid,display_name text,"position" text,years_pro integer,status text,submitted_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT x.id,x.opportunity_id,p.id,p.display_name,p.position,p.years_pro,x.status,x.submitted_at
 FROM hoopcheck_player_market.applications x JOIN hoopcheck_player_market.opportunities j ON j.id=x.opportunity_id
 JOIN public.profiles p ON p.id=x.player_id
 WHERE j.id=p_job AND j.recruiter_id=hoopcheck_player_market.actor()
 AND hoopcheck_player_market.recruiter_for(j.team_id)
 AND x.status IN ('submitted','viewed','shortlisted')
 AND x.share_consented_at IS NOT NULL AND x.share_consented_at<=x.submitted_at
 AND p.profile_visibility='public' AND hoopcheck_player_market.eligible(p.id,ARRAY['player'])
 AND hoopcheck_player_market.unblocked(j.recruiter_id,p.id)
 ORDER BY x.submitted_at DESC,x.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.recruiter_teams() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_player_market.recruiter_jobs(integer,integer) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_player_market.recruiter_applicants(uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
