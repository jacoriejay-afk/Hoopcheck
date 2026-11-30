-- Review-only operation candidate. No public wrapper, no client/service grants.
-- Apply after private foundation on disposable baseline only.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='25s';
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_player_market.availability') IS NULL OR
 to_regclass('public.user_blocks') IS NULL OR to_regclass('public.account_deletion_requests') IS NULL OR
 to_regclass('auth.sessions') IS NULL OR to_regprocedure('auth.uid()') IS NULL OR to_regprocedure('auth.jwt()') IS NULL
 THEN RAISE EXCEPTION 'Player Market authorization baseline incomplete'; END IF;
END $guard$;
CREATE FUNCTION hoopcheck_player_market.actor()
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p.id FROM public.profiles p
 JOIN auth.sessions s ON s.user_id=p.id AND s.id::text=auth.jwt()->>'session_id'
 WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND p.account_type IN ('player','coach','agent','scout','team_manager')
 AND (s.not_after IS NULL OR s.not_after>now())
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
$$;
CREATE FUNCTION hoopcheck_player_market.eligible(p_id uuid,p_roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_id AND p.account_type=ANY(p_roles)
 AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed')))
$$;
CREATE FUNCTION hoopcheck_player_market.unblocked(a uuid,b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT a IS NOT NULL AND b IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_blocks x WHERE (x.blocker_id=a AND x.blocked_id=b) OR (x.blocker_id=b AND x.blocked_id=a))
$$;
CREATE FUNCTION hoopcheck_player_market.set_availability(p_days integer,p_regions text[],p_from date)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a uuid:=hoopcheck_player_market.actor();
BEGIN
 IF a IS NULL OR NOT hoopcheck_player_market.eligible(a,ARRAY['player']) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_days=0 THEN DELETE FROM hoopcheck_player_market.availability WHERE player_id=a; RETURN; END IF;
 IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 90 OR p_from IS NULL OR p_from<current_date OR p_from>current_date+p_days
 OR p_regions IS NULL OR cardinality(p_regions)>12 OR EXISTS(SELECT 1 FROM unnest(p_regions) v WHERE v IS NULL OR char_length(btrim(v)) NOT BETWEEN 1 AND 80)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=a AND profile_visibility='public')
 THEN RAISE EXCEPTION 'Invalid consent or profile visibility' USING ERRCODE='22023'; END IF;
 INSERT INTO hoopcheck_player_market.availability(player_id,consented_at,expires_at,available_from,preferred_regions)
 VALUES(a,now(),now()+make_interval(days=>p_days),p_from,p_regions)
 ON CONFLICT(player_id) DO UPDATE SET consented_at=excluded.consented_at,expires_at=excluded.expires_at,available_from=excluded.available_from,preferred_regions=excluded.preferred_regions;
END $$;
CREATE FUNCTION hoopcheck_player_market.discover(p_position text,p_region text,p_limit integer,p_offset integer)
RETURNS TABLE(player_id uuid,username text,display_name text,"position" text,years_pro integer,available_from date,expires_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p.id,p.username,p.display_name,p.position,p.years_pro,a.available_from,a.expires_at
 FROM hoopcheck_player_market.availability a JOIN public.profiles p ON p.id=a.player_id
 CROSS JOIN (SELECT hoopcheck_player_market.actor() AS id) viewer
 WHERE viewer.id IS NOT NULL AND p.profile_visibility='public' AND hoopcheck_player_market.eligible(p.id,ARRAY['player'])
 AND hoopcheck_player_market.unblocked(viewer.id,p.id) AND a.expires_at>now()
 AND char_length(coalesce(p_position,''))<=40 AND char_length(coalesce(p_region,''))<=80
 AND (nullif(btrim(p_position),'') IS NULL OR lower(btrim(p.position))=lower(btrim(p_position)))
 AND (nullif(btrim(p_region),'') IS NULL OR EXISTS(SELECT 1 FROM unnest(a.preferred_regions) v WHERE lower(btrim(v))=lower(btrim(p_region))))
 ORDER BY a.available_from,p.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$$;
CREATE FUNCTION hoopcheck_player_market.job_visible(p_job uuid,p_viewer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p_viewer IS NOT NULL AND p_viewer=hoopcheck_player_market.actor() AND EXISTS(
 SELECT 1 FROM hoopcheck_player_market.opportunities j
 JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)
 JOIN public.teams t ON t.id=j.team_id
 WHERE j.id=p_job AND j.status='active' AND j.deadline>now()
 AND j.vacancy_verified_at IS NOT NULL AND j.moderation_approved_at IS NOT NULL AND NOT j.upfront_fee_required
 AND a.expires_at>now() AND t.active IS TRUE AND hoopcheck_player_market.eligible(j.recruiter_id,ARRAY['coach','agent','scout','team_manager'])
 AND hoopcheck_player_market.unblocked(p_viewer,j.recruiter_id))
$$;
CREATE FUNCTION hoopcheck_player_market.jobs(p_position text,p_limit integer,p_offset integer)
RETURNS TABLE(id uuid,team_name text,country text,title text,"position" text,description text,deadline timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT j.id,t.name,t.country,j.title,j.position,j.description,j.deadline FROM hoopcheck_player_market.opportunities j
 JOIN public.teams t ON t.id=j.team_id
 WHERE hoopcheck_player_market.job_visible(j.id,hoopcheck_player_market.actor())
 AND char_length(coalesce(p_position,''))<=40 AND (nullif(btrim(p_position),'') IS NULL OR lower(btrim(j.position))=lower(btrim(p_position)))
 ORDER BY j.deadline,j.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$$;
CREATE FUNCTION hoopcheck_player_market.apply(p_job uuid,p_share boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a uuid:=hoopcheck_player_market.actor(); result uuid;
BEGIN
 IF p_share IS DISTINCT FROM true OR NOT hoopcheck_player_market.eligible(a,ARRAY['player']) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_player_market.opportunities WHERE id=p_job FOR UPDATE;
 IF NOT hoopcheck_player_market.job_visible(p_job,a) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoopcheck_player_market.applications(opportunity_id,player_id,share_consented_at) VALUES(p_job,a,now()) RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION hoopcheck_player_market.withdraw(p_application uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 WITH changed AS (UPDATE hoopcheck_player_market.applications SET status='withdrawn'
 WHERE id=p_application AND player_id=hoopcheck_player_market.actor() AND status IN ('submitted','viewed','shortlisted') RETURNING id)
 SELECT EXISTS(SELECT FROM changed)
$$;
CREATE FUNCTION hoopcheck_player_market.save_job(p_job uuid,p_save boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a uuid:=hoopcheck_player_market.actor();
BEGIN
 IF a IS NULL OR p_save IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT p_save THEN DELETE FROM hoopcheck_player_market.saved_opportunities WHERE user_id=a AND opportunity_id=p_job; RETURN; END IF;
 IF NOT hoopcheck_player_market.job_visible(p_job,a) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoopcheck_player_market.saved_opportunities(user_id,opportunity_id) VALUES(a,p_job) ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION hoopcheck_player_market.recruiter_for(p_team uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a
 JOIN public.teams t ON t.id=a.team_id WHERE a.recruiter_id=hoopcheck_player_market.actor()
 AND a.team_id=p_team AND a.expires_at>now() AND t.active IS TRUE
 AND hoopcheck_player_market.eligible(a.recruiter_id,ARRAY['coach','agent','scout','team_manager']))
$$;
CREATE FUNCTION hoopcheck_player_market.draft_job(p_team uuid,p_title text,p_position text,p_description text,p_deadline timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a uuid:=hoopcheck_player_market.actor(); result uuid;
BEGIN
 IF NOT hoopcheck_player_market.recruiter_for(p_team) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoopcheck_player_market.opportunities(recruiter_id,team_id,title,position,description,deadline)
 VALUES(a,p_team,p_title,p_position,p_description,p_deadline) RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION hoopcheck_player_market.close_job(p_job uuid,p_filled boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 WITH changed AS (UPDATE hoopcheck_player_market.opportunities j SET status=CASE WHEN p_filled THEN 'filled' ELSE 'closed' END
 WHERE j.id=p_job AND j.recruiter_id=hoopcheck_player_market.actor() AND p_filled IS NOT NULL
 AND j.status IN ('draft','active') AND (NOT p_filled OR j.status='active')
 AND hoopcheck_player_market.recruiter_for(j.team_id) RETURNING id)
 SELECT EXISTS(SELECT FROM changed)
$$;
CREATE FUNCTION hoopcheck_player_market.recruiter_transition(p_application uuid,p_status text)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 WITH changed AS (UPDATE hoopcheck_player_market.applications x SET status=p_status
 FROM hoopcheck_player_market.opportunities j WHERE x.id=p_application AND j.id=x.opportunity_id
 AND j.recruiter_id=hoopcheck_player_market.actor() AND hoopcheck_player_market.recruiter_for(j.team_id)
 AND hoopcheck_player_market.eligible(x.player_id,ARRAY['player'])
 AND hoopcheck_player_market.unblocked(j.recruiter_id,x.player_id)
 AND ((x.status='submitted' AND p_status IN ('viewed','shortlisted','closed')) OR
 (x.status='viewed' AND p_status IN ('shortlisted','closed')) OR
 (x.status='shortlisted' AND p_status='closed'))
 AND (p_status='closed' OR hoopcheck_player_market.job_visible(j.id,j.recruiter_id))
 RETURNING x.id)
 SELECT EXISTS(SELECT FROM changed)
$$;
CREATE FUNCTION hoopcheck_player_market.save_player(p_player uuid,p_save boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a uuid:=hoopcheck_player_market.actor();
BEGIN
 IF NOT hoopcheck_player_market.eligible(a,ARRAY['coach','agent','scout','team_manager']) OR p_save IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT p_save THEN DELETE FROM hoopcheck_player_market.saved_players WHERE user_id=a AND player_id=p_player; RETURN; END IF;
 IF a=p_player OR NOT EXISTS(SELECT 1 FROM hoopcheck_player_market.availability x JOIN public.profiles p ON p.id=x.player_id
 WHERE x.player_id=p_player AND x.expires_at>now() AND p.profile_visibility='public' AND hoopcheck_player_market.eligible(p.id,ARRAY['player'])
 AND hoopcheck_player_market.unblocked(a,p.id)) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoopcheck_player_market.saved_players(user_id,player_id) VALUES(a,p_player) ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION hoopcheck_player_market.my_applications()
RETURNS TABLE(id uuid,opportunity_id uuid,status text,submitted_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT x.id,x.opportunity_id,x.status,x.submitted_at FROM hoopcheck_player_market.applications x
 WHERE x.player_id=hoopcheck_player_market.actor() ORDER BY x.submitted_at DESC,x.id LIMIT 100
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market FROM PUBLIC,anon,authenticated,service_role;
-- Still no grants, API wrapper or activation. Actual authorization, session schema,
-- transaction locking, deletion/export and moderator publication must be reviewed.
