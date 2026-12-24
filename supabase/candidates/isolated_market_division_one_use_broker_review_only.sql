-- REVIEW ONLY, Test oibsppyngtbfaitlxlvl; no production migration or identity creation.
-- Operator controls single private permit and independent proof, exact GitHub run+revision.
BEGIN;
CREATE SCHEMA hoopcheck_market_qa_private;
REVOKE ALL ON SCHEMA hoopcheck_market_qa_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_market_qa_private.once (
 singleton bool PRIMARY KEY CHECK(singleton),
 permit uuid NOT NULL UNIQUE, project text NOT NULL CHECK(project='oibsppyngtbfaitlxlvl'),
 run_id text NOT NULL CHECK(run_id ~ '^[0-9]{1,24}$'), revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),
 proof_hash bytea NOT NULL CHECK(octet_length(proof_hash)=32), expires_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'armed' CHECK(state IN ('armed','claimed','seeded','enabled','private','blocked','expired','pro','free','fan','retired','closed')),
 claimed_at timestamptz, stopped_at timestamptz, expiry_job_id bigint, started integer NOT NULL DEFAULT 0 CHECK(started BETWEEN 0 AND 5),
 users uuid[] NOT NULL DEFAULT '{}', men_team uuid, women_team uuid, men_job uuid,women_job uuid, viewer_entitlement uuid,recruiter_entitlement uuid
);
REVOKE ALL ON TABLE hoopcheck_market_qa_private.once FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_market_qa_private.empty_market() RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT FROM hoopcheck_player_market.alert_preferences)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.applications)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.availability)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.dismissed_alerts)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.operation_background_counters)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.opportunities)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.recruiter_authorizations)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.recruiter_publish_opt_in)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.saved_opportunities)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.saved_players)
 AND (SELECT count(*)=16 FROM hoopcheck_player_market.operation_quota_limits)
$$;
REVOKE ALL ON FUNCTION hoopcheck_market_qa_private.empty_market() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_market_qa_private.exact_auth(p_permit uuid,p_slot text,p_claimed timestamptz,p_expiry timestamptz) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid; matches integer; em text:='market-qa-'||p_permit::text||'-'||p_slot||'@example.invalid';
BEGIN
 SELECT count(*) INTO matches FROM auth.users WHERE lower(email)=em
 OR (raw_app_meta_data->>'market_qa_permit'=p_permit::text AND raw_app_meta_data->>'market_qa_slot'=p_slot);
 IF matches<>1 THEN RAISE EXCEPTION 'QA exact identity unknown' USING ERRCODE='42501'; END IF;
 SELECT id INTO STRICT uid FROM auth.users WHERE email=em AND role='authenticated' AND email_confirmed_at IS NOT NULL
 AND raw_app_meta_data->>'market_qa_permit'=p_permit::text AND raw_app_meta_data->>'market_qa_slot'=p_slot
 AND created_at>=p_claimed AND created_at<=p_expiry;
 RETURN uid;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_market_qa_private.exact_auth(uuid,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
-- All FK-based references must be absent before exact profile/team/Auth deletion;
-- never delete unrelated rows through a cascade. Auth managed children are handled only via official Admin API.
CREATE FUNCTION hoopcheck_market_qa_private.no_refs(p_target regclass,p_ids uuid[],p_skip_auth bool DEFAULT false) RETURNS bool
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE f record; b bool;
BEGIN
 FOR f IN SELECT n.nspname s,t.relname t,c.conkey k,c.confkey target,a.attname col,z.attname targetcol
 FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace
 LEFT JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
 LEFT JOIN pg_attribute z ON z.attrelid=c.confrelid AND z.attnum=c.confkey[1]
 WHERE c.contype='f' AND c.confrelid=p_target AND NOT(p_skip_auth AND n.nspname='auth')
 LOOP
 IF array_length(f.k,1) IS DISTINCT FROM 1 OR array_length(f.target,1) IS DISTINCT FROM 1 OR f.targetcol IS DISTINCT FROM 'id' THEN RETURN false; END IF;
 EXECUTE format('SELECT EXISTS(SELECT FROM %I.%I WHERE %I=ANY($1))',f.s,f.t,f.col) INTO b USING p_ids;
 IF b THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_market_qa_private.no_refs(regclass,uuid[],bool) FROM PUBLIC,anon,authenticated,service_role;

-- Native private Test-only runtime fence. Original permanent policy is preserved.
-- Exact caller and wall-clock expiry remain enforced even if the JS process/cron scheduler dies.
CREATE FUNCTION hoopcheck_market_qa_private.live_scope() RETURNS bool
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM hoopcheck_market_qa_private.once r
 WHERE singleton AND project='oibsppyngtbfaitlxlvl'
 AND r.state IN ('enabled','private','blocked','expired','pro','free','fan')
 AND r.stopped_at IS NULL AND clock_timestamp()<r.expires_at
 AND auth.uid() IN(r.users[1],r.users[5]))
$$;
REVOKE ALL ON FUNCTION hoopcheck_market_qa_private.live_scope() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_market_qa_private.live_scope() TO hoopcheck_market_executor;
CREATE POLICY market_qa_exact_caller_expiry ON hoopcheck_player_market.division_config
 AS RESTRICTIVE FOR SELECT TO hoopcheck_market_executor USING(hoopcheck_market_qa_private.live_scope());
-- Same atomic stop for runner and independent scheduler. Only the broker's exact
-- manual subscription IDs/owner pairs with NULL Stripe IDs and saved permit expiry.
CREATE FUNCTION hoopcheck_market_qa_private.end_manual(p_permit uuid,p_run text,p_revision text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r hoopcheck_market_qa_private.once%ROWTYPE;
BEGIN
 SELECT * INTO r FROM hoopcheck_market_qa_private.once WHERE singleton AND permit=p_permit AND project='oibsppyngtbfaitlxlvl'
 AND run_id=p_run AND revision=p_revision FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'QA manual source scope denied'; END IF;
 DELETE FROM public.subscriptions q WHERE
 ((q.id=r.viewer_entitlement AND q.user_id=r.users[1]) OR(q.id=r.recruiter_entitlement AND q.user_id=r.users[5]))
 AND q.stripe_customer_id IS NULL AND q.stripe_subscription_id IS NULL AND q.stripe_price_id IS NULL
 AND q.billing_interval='month' AND q.current_period_end=r.expires_at AND NOT q.cancel_at_period_end
 AND q.status='active' AND q.plan IN ('premium','pro') AND q.access_status=q.plan;
 -- Unexpected altered rows stay held; never delete a different source or customer.
 RETURN NOT EXISTS(SELECT FROM public.subscriptions WHERE id IN(r.viewer_entitlement,r.recruiter_entitlement))
 AND NOT EXISTS(SELECT FROM public.membership_sources WHERE user_id=ANY(r.users)
 AND plan IN ('premium','pro') AND status IN ('active','trialing') AND (current_period_end IS NULL OR current_period_end>clock_timestamp()));
END $$;
REVOKE ALL ON FUNCTION hoopcheck_market_qa_private.end_manual(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_market_executor;
CREATE FUNCTION hoopcheck_market_qa_private.manual_dark(p_permit uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM hoopcheck_market_qa_private.once r WHERE singleton AND permit=p_permit
 AND NOT EXISTS(SELECT FROM public.subscriptions q WHERE q.id IN(r.viewer_entitlement,r.recruiter_entitlement))
 AND NOT EXISTS(SELECT FROM public.membership_sources e WHERE e.user_id=ANY(r.users)
 AND e.plan IN ('premium','pro') AND e.status IN ('active','trialing') AND(e.current_period_end IS NULL OR e.current_period_end>clock_timestamp())))
$$;
REVOKE ALL ON FUNCTION hoopcheck_market_qa_private.manual_dark(uuid) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_market_executor;

-- One exact expiry job only, posts no external calls. Job identity and SQL pinned to same permit/run/revision.
CREATE FUNCTION hoopcheck_market_qa_private.expire_exact(p_permit uuid,p_run text,p_revision text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r hoopcheck_market_qa_private.once%ROWTYPE;
 expected_name text:='hc-market-qa-expiry-'||p_permit::text;
 expected_cmd text:=format('SELECT hoopcheck_market_qa_private.expire_exact(%L::uuid,%L,%L)',p_permit::text,p_run,p_revision);
BEGIN
 SELECT * INTO r FROM hoopcheck_market_qa_private.once WHERE singleton AND permit=p_permit
 AND project='oibsppyngtbfaitlxlvl' AND run_id=p_run AND revision=p_revision FOR UPDATE;
 IF NOT FOUND OR r.expiry_job_id IS NULL THEN RAISE EXCEPTION 'QA expiry identity held'; END IF;
 IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expected_name AND j.command=expected_cmd
   AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres' AND j.active)
 THEN RAISE EXCEPTION 'QA expiry schedule held'; END IF;
 IF r.stopped_at IS NULL AND clock_timestamp()<r.expires_at THEN RETURN; END IF;
 UPDATE hoopcheck_market_qa_private.once SET stopped_at=coalesce(stopped_at,clock_timestamp()) WHERE singleton;
 UPDATE hoopcheck_player_market.division_config SET enabled=false WHERE singleton AND enabled;
 PERFORM hoopcheck_market_qa_private.end_manual(p_permit,p_run,p_revision);
 -- Exact self-retirement; unschedule failure cannot roll back the committed stop.
 BEGIN PERFORM cron.unschedule(r.expiry_job_id); EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_market_qa_private.expire_exact(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_market_executor;

CREATE FUNCTION public.hc_market_qa_step(p_action text,p_permit uuid,p_run text,p_revision text,p_proof text,p_user uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r hoopcheck_market_qa_private.once%ROWTYPE; slots text[]:=ARRAY['viewer','mens','womens','unknown','recruiter']; uid uuid; i integer; n integer;
 marker text:='market-qa-'||p_permit::text; seeded bool;
 expiry_name text:='hc-market-qa-expiry-'||p_permit::text;
 expiry_cmd text:=format('SELECT hoopcheck_market_qa_private.expire_exact(%L::uuid,%L,%L)',p_permit::text,p_run,p_revision);
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_proof IS NULL OR p_proof !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'QA scope denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM hoopcheck_market_qa_private.once WHERE singleton AND permit=p_permit AND project='oibsppyngtbfaitlxlvl' AND run_id=p_run AND revision=p_revision AND proof_hash=sha256(convert_to(p_proof,'UTF8')) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'QA scope denied' USING ERRCODE='42501'; END IF;
 IF p_action NOT IN ('stop','retire','finish') AND r.expires_at<=now() THEN RAISE EXCEPTION 'QA expired' USING ERRCODE='42501'; END IF;
 IF p_action NOT IN ('stop','retire','finish') AND EXISTS(SELECT FROM public.membership_entitlements e WHERE e.plan='premium' AND e.status IN ('active','trialing') AND (e.current_period_end IS NULL OR e.current_period_end>now()) AND NOT coalesce(e.user_id=ANY(r.users),false)) THEN RAISE EXCEPTION 'QA other Premium scope held' USING ERRCODE='42501'; END IF;
 IF r.stopped_at IS NOT NULL AND p_action NOT IN ('stop','retire','finish') THEN RAISE EXCEPTION 'QA stopped' USING ERRCODE='42501'; END IF;
 IF p_action='claim' THEN
  IF r.state<>'armed' OR r.expires_at>now()+interval '10 minutes' OR r.expires_at<=now()+interval '2 minutes' OR NOT hoopcheck_market_qa_private.empty_market()
   OR NOT EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE singleton AND NOT enabled)
   OR EXISTS(SELECT FROM auth.users WHERE raw_app_meta_data->>'market_qa_permit'=p_permit::text OR lower(email) LIKE marker||'-%@example.invalid')
   THEN RAISE EXCEPTION 'QA claim held' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT FROM cron.job WHERE jobname=expiry_name) THEN RAISE EXCEPTION 'QA expiry job collision'; END IF;
  r.expiry_job_id:=cron.schedule(expiry_name,'* * * * *',expiry_cmd);
  IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expiry_name AND j.command=expiry_cmd AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres' AND j.active) THEN RAISE EXCEPTION 'QA expiry job not proven'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='claimed',claimed_at=clock_timestamp(),expiry_job_id=r.expiry_job_id WHERE singleton;
 ELSIF p_action='begin_create' THEN
  IF r.state<>'claimed' OR r.started<>cardinality(r.users) OR r.started>=5 THEN RAISE EXCEPTION 'QA create replay denied' USING ERRCODE='42501'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET started=started+1 WHERE singleton;
 ELSIF p_action='bind' THEN
  IF r.state<>'claimed' OR r.started<>cardinality(r.users)+1 OR p_user IS NULL THEN RAISE EXCEPTION 'QA bind held' USING ERRCODE='42501'; END IF;
  uid:=hoopcheck_market_qa_private.exact_auth(p_permit,slots[r.started],r.claimed_at,r.expires_at);
  IF uid<>p_user OR uid=ANY(r.users) OR EXISTS(SELECT FROM auth.sessions WHERE user_id=uid)
   OR NOT hoopcheck_market_qa_private.no_refs('auth.users'::regclass,ARRAY[uid],true)
   OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=uid)
   THEN RAISE EXCEPTION 'QA bind held' USING ERRCODE='42501'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET users=array_append(users,uid) WHERE singleton;
 ELSIF p_action='seed' THEN
  IF r.state<>'claimed' OR r.started<>5 OR cardinality(r.users)<>5 OR NOT hoopcheck_market_qa_private.empty_market() OR NOT EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'QA seed held' USING ERRCODE='42501'; END IF;
  FOR i IN 1..5 LOOP
   IF hoopcheck_market_qa_private.exact_auth(p_permit,slots[i],r.claimed_at,r.expires_at)<>r.users[i] OR NOT hoopcheck_market_qa_private.no_refs('auth.users'::regclass,ARRAY[r.users[i]],true) OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=r.users[i]) THEN RAISE EXCEPTION 'QA seed identity held' USING ERRCODE='42501'; END IF;
  END LOOP;
  r.men_team:=gen_random_uuid();r.women_team:=gen_random_uuid();r.men_job:=gen_random_uuid();r.women_job:=gen_random_uuid();r.viewer_entitlement:=gen_random_uuid();r.recruiter_entitlement:=gen_random_uuid();
  INSERT INTO public.teams(id,name,country,basketball_type,active) VALUES(r.men_team,marker||'-mens','QA','mens',true),(r.women_team,marker||'-womens','QA','womens',true);
  INSERT INTO public.womens_teams(id,name,country,active) VALUES(r.women_team,marker||'-womens','QA',true);
  FOR i IN 1..5 LOOP
   INSERT INTO public.profiles(id,username,display_name,is_adult,moderation_status,account_type,profile_visibility,position,years_pro,player_verified,selected_team_verified,selected_team_id,selected_womens_team_id,free_agent)
   VALUES(r.users[i],marker||'-'||slots[i],CASE WHEN i=5 THEN 'Club Insider' ELSE 'Pro Hooper' END,true,'normal',CASE WHEN i=5 THEN 'agent' ELSE 'player' END,CASE WHEN i IN(1,5) THEN 'private' ELSE 'public' END,'PG',2,i IN(2,3),i IN(2,3),CASE i WHEN 2 THEN r.men_team WHEN 3 THEN r.women_team END,CASE WHEN i=3 THEN r.women_team END,i=4);
  END LOOP;
  INSERT INTO public.subscriptions(id,user_id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,stripe_customer_id,stripe_subscription_id,stripe_price_id)
   VALUES(r.viewer_entitlement,r.users[1],'premium','active','premium',r.expires_at,false,'month',NULL,NULL,NULL),(r.recruiter_entitlement,r.users[5],'premium','active','premium',r.expires_at,false,'month',NULL,NULL,NULL);
  INSERT INTO hoopcheck_player_market.availability(player_id,expires_at) SELECT unnest(r.users[2:4]),r.expires_at;
  INSERT INTO hoopcheck_player_market.recruiter_authorizations(recruiter_id,team_id,expires_at) VALUES(r.users[5],r.men_team,r.expires_at),(r.users[5],r.women_team,r.expires_at);
  INSERT INTO hoopcheck_player_market.recruiter_publish_opt_in(recruiter_id) VALUES(r.users[5]);
  INSERT INTO hoopcheck_player_market.opportunities(id,recruiter_id,team_id,title,position,description,deadline,status,vacancy_verified_at,moderation_approved_at)
   VALUES(r.men_job,r.users[5],r.men_team,marker||'-mens vacancy','PG','Isolated synthetic fixture; not a real vacancy',r.expires_at,'active',now(),now()),(r.women_job,r.users[5],r.women_team,marker||'-womens vacancy','PG','Isolated synthetic fixture; not a real vacancy',r.expires_at,'active',now(),now());
  IF (SELECT count(*) FROM public.membership_entitlements WHERE id IN(r.viewer_entitlement,r.recruiter_entitlement) AND user_id IN(r.users[1],r.users[5]) AND provider='manual' AND plan='premium' AND status='active' AND access_status='premium')<>2 OR (SELECT count(*) FROM public.membership_sources WHERE user_id=ANY(r.users))<>2 THEN RAISE EXCEPTION 'QA manual entitlement source parity held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='seeded',men_team=r.men_team,women_team=r.women_team,men_job=r.men_job,women_job=r.women_job,viewer_entitlement=r.viewer_entitlement,recruiter_entitlement=r.recruiter_entitlement WHERE singleton;
 ELSIF p_action='enable' AND r.state='seeded' THEN
  IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expiry_name AND j.command=expiry_cmd AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres' AND j.active) THEN RAISE EXCEPTION 'QA expiry job not proven'; END IF;
  UPDATE hoopcheck_player_market.division_config SET enabled=true WHERE singleton AND NOT enabled; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA config held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='enabled' WHERE singleton;
 ELSIF p_action='private' AND r.state='enabled' THEN
  UPDATE public.profiles SET profile_visibility='private' WHERE id=r.users[3] AND username=marker||'-womens' AND profile_visibility='public'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA private held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='private' WHERE singleton;
 ELSIF p_action='blocked' AND r.state='private' THEN
  UPDATE public.profiles SET profile_visibility='public' WHERE id=r.users[3] AND username=marker||'-womens' AND profile_visibility='private'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA blocked held'; END IF;
  IF EXISTS(SELECT FROM hoop_dm_private.conversations WHERE participant_a_id=ANY(r.users) OR participant_b_id=ANY(r.users)) THEN RAISE EXCEPTION 'QA unexpected conversation held'; END IF;
  INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES(r.users[3],r.users[1]);
  UPDATE hoopcheck_market_qa_private.once SET state='blocked' WHERE singleton;
 ELSIF p_action='expired' AND r.state='blocked' THEN
  DELETE FROM public.user_blocks WHERE blocker_id=r.users[3] AND blocked_id=r.users[1]; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA block held'; END IF;
  UPDATE hoopcheck_player_market.availability SET consented_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE player_id=r.users[3] AND expires_at=r.expires_at; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA availability held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='expired' WHERE singleton;
 ELSIF p_action='pro' AND r.state='expired' THEN
  UPDATE public.subscriptions SET plan='pro',access_status='pro' WHERE id=r.viewer_entitlement AND user_id=r.users[1] AND stripe_customer_id IS NULL AND stripe_subscription_id IS NULL AND stripe_price_id IS NULL AND plan='premium'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA entitlement held'; END IF;
  IF NOT EXISTS(SELECT FROM public.membership_entitlements WHERE id=r.viewer_entitlement AND user_id=r.users[1] AND provider='manual' AND plan='pro' AND access_status='pro' AND status='active') THEN RAISE EXCEPTION 'QA Pro view held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='pro' WHERE singleton;
 ELSIF p_action='free' AND r.state='pro' THEN
  DELETE FROM public.subscriptions WHERE id=r.viewer_entitlement AND user_id=r.users[1] AND stripe_customer_id IS NULL AND stripe_subscription_id IS NULL AND stripe_price_id IS NULL AND plan='pro'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA entitlement held'; END IF;
  IF EXISTS(SELECT FROM public.membership_sources WHERE user_id=r.users[1]) THEN RAISE EXCEPTION 'QA free source held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='free' WHERE singleton;
 ELSIF p_action='fan' AND r.state='free' THEN
  INSERT INTO public.subscriptions(id,user_id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,stripe_customer_id,stripe_subscription_id,stripe_price_id) VALUES(r.viewer_entitlement,r.users[1],'premium','active','premium',r.expires_at,false,'month',NULL,NULL,NULL);
  UPDATE public.profiles SET account_type='fan' WHERE id=r.users[1] AND username=marker||'-viewer' AND account_type='player'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA role held'; END IF;
  IF NOT EXISTS(SELECT FROM public.membership_entitlements WHERE id=r.viewer_entitlement AND user_id=r.users[1] AND provider='manual' AND plan='premium' AND access_status='premium' AND status='active') THEN RAISE EXCEPTION 'QA Fan view held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='fan' WHERE singleton;
 ELSIF p_action='check_quota' AND r.state='fan' THEN
  IF (SELECT count(*) FROM hoopcheck_player_market.operation_quota_counters)<>4
   OR NOT EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=r.users[1] AND action='discover' AND used=7)
   OR NOT EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=r.users[1] AND action='jobs' AND used=4)
   OR NOT EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=r.users[5] AND action='recruiter_teams' AND used=1)
   OR NOT EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=r.users[5] AND action='recruiter_jobs' AND used=1)
   OR EXISTS(SELECT FROM hoopcheck_player_market.operation_background_counters) THEN RAISE EXCEPTION 'QA quota drift'; END IF;
 ELSIF p_action='stop' AND r.state IN ('claimed','seeded','enabled','private','blocked','expired','pro','free','fan') THEN
  -- Separate committed stop before cleanup; a later cleanup rollback cannot reopen the lane.
  UPDATE hoopcheck_player_market.division_config SET enabled=false WHERE singleton AND enabled;
  UPDATE hoopcheck_market_qa_private.once SET stopped_at=coalesce(stopped_at,clock_timestamp()) WHERE singleton;
  PERFORM hoopcheck_market_qa_private.end_manual(p_permit,p_run,p_revision);
  -- Cron remains independently capable of expiry until exact job retires itself or cleanup finishes.
 ELSIF p_action='retire' AND r.stopped_at IS NOT NULL AND r.state IN ('claimed','seeded','enabled','private','blocked','expired','pro','free','fan') THEN
  -- Reconcile exact attempted slots only; ambiguous absent creates fail closed.
  FOR i IN 1..r.started LOOP
   uid:=hoopcheck_market_qa_private.exact_auth(p_permit,slots[i],r.claimed_at,r.expires_at);
   IF i<=cardinality(r.users) THEN IF r.users[i]<>uid THEN RAISE EXCEPTION 'QA identity changed'; END IF;
   ELSE r.users:=array_append(r.users,uid); END IF;
  END LOOP;
  IF NOT hoopcheck_market_qa_private.manual_dark(p_permit) THEN RAISE EXCEPTION 'QA manual source not stopped'; END IF;
  IF EXISTS(SELECT FROM auth.sessions WHERE user_id=ANY(r.users)) THEN RAISE EXCEPTION 'QA active sessions held'; END IF;
  seeded:=r.state<>'claimed';
  IF seeded THEN
   -- First stop the isolated lane. All known exact fixture dependencies retired; no unrelated cascades.
   IF NOT EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'QA stop required'; END IF;
   IF EXISTS(SELECT FROM hoopcheck_player_market.applications) OR EXISTS(SELECT FROM hoopcheck_player_market.alert_preferences) OR EXISTS(SELECT FROM hoopcheck_player_market.dismissed_alerts) OR EXISTS(SELECT FROM hoopcheck_player_market.saved_players) OR EXISTS(SELECT FROM hoopcheck_player_market.saved_opportunities)
    OR EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE NOT actor_id=ANY(r.users)) OR EXISTS(SELECT FROM hoopcheck_player_market.operation_background_counters WHERE NOT actor_id=ANY(r.users))
    OR EXISTS(SELECT FROM hoopcheck_player_market.opportunities WHERE id NOT IN(r.men_job,r.women_job) OR recruiter_id<>r.users[5])
    OR EXISTS(SELECT FROM hoopcheck_player_market.availability WHERE NOT(player_id=ANY(r.users[2:4])))
    OR EXISTS(SELECT FROM hoopcheck_player_market.recruiter_authorizations WHERE recruiter_id<>r.users[5] OR team_id NOT IN(r.men_team,r.women_team))
    OR EXISTS(SELECT FROM hoopcheck_player_market.recruiter_publish_opt_in WHERE recruiter_id<>r.users[5])
    THEN RAISE EXCEPTION 'QA unexpected market rows held'; END IF;
   DELETE FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=ANY(r.users);
   DELETE FROM hoopcheck_player_market.operation_background_counters WHERE actor_id=ANY(r.users);
   DELETE FROM hoopcheck_player_market.opportunities WHERE id IN(r.men_job,r.women_job) AND recruiter_id=r.users[5] AND title LIKE marker||'-% vacancy'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>2 THEN RAISE EXCEPTION 'QA vacancy drift'; END IF;
   DELETE FROM hoopcheck_player_market.recruiter_authorizations WHERE recruiter_id=r.users[5] AND team_id IN(r.men_team,r.women_team); GET DIAGNOSTICS n=ROW_COUNT; IF n<>2 THEN RAISE EXCEPTION 'QA recruiter drift'; END IF;
   DELETE FROM hoopcheck_player_market.recruiter_publish_opt_in WHERE recruiter_id=r.users[5]; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA opt-in drift'; END IF;
   DELETE FROM hoopcheck_player_market.availability WHERE player_id=ANY(r.users[2:4]); GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'QA availability drift'; END IF;
   IF EXISTS(SELECT FROM hoop_dm_private.conversations WHERE participant_a_id=ANY(r.users) OR participant_b_id=ANY(r.users)) THEN RAISE EXCEPTION 'QA unexpected conversation held'; END IF;
   DELETE FROM public.user_blocks WHERE blocker_id=r.users[3] AND blocked_id=r.users[1];
   IF EXISTS(SELECT FROM public.membership_sources WHERE user_id=ANY(r.users)) OR NOT hoopcheck_market_qa_private.no_refs('public.profiles'::regclass,r.users) THEN RAISE EXCEPTION 'QA profile references held'; END IF;
   FOR i IN 1..5 LOOP
    DELETE FROM public.profiles WHERE id=r.users[i] AND username=marker||'-'||slots[i]; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA profile drift'; END IF;
   END LOOP;
   IF NOT hoopcheck_market_qa_private.no_refs('public.womens_teams'::regclass,ARRAY[r.women_team]) OR NOT hoopcheck_market_qa_private.no_refs('public.teams'::regclass,ARRAY[r.men_team,r.women_team]) THEN RAISE EXCEPTION 'QA club references held'; END IF;
   DELETE FROM public.womens_teams WHERE id=r.women_team AND name=marker||'-womens'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'QA women mirror drift'; END IF;
   DELETE FROM public.teams WHERE (id=r.men_team AND name=marker||'-mens') OR(id=r.women_team AND name=marker||'-womens'); GET DIAGNOSTICS n=ROW_COUNT; IF n<>2 THEN RAISE EXCEPTION 'QA clubs drift'; END IF;
  END IF;
  IF NOT hoopcheck_market_qa_private.no_refs('auth.users'::regclass,r.users,true) OR EXISTS(SELECT FROM storage.objects o WHERE o.owner=ANY(r.users) OR o.owner_id=ANY(ARRAY(SELECT unnest(r.users)::text))) OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=ANY(r.users)) OR NOT hoopcheck_market_qa_private.empty_market() THEN RAISE EXCEPTION 'QA Auth references held'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET users=r.users,state='retired' WHERE singleton;
 ELSIF p_action='finish' AND r.state='retired' THEN
  IF EXISTS(SELECT FROM auth.users WHERE id=ANY(r.users) OR raw_app_meta_data->>'market_qa_permit'=p_permit::text OR lower(email) LIKE marker||'-%@example.invalid')
   OR EXISTS(SELECT FROM auth.sessions WHERE user_id=ANY(r.users)) OR EXISTS(SELECT FROM auth.identities WHERE user_id=ANY(r.users)) OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id=ANY(r.users))
   OR EXISTS(SELECT FROM storage.objects o WHERE o.owner=ANY(r.users) OR o.owner_id=ANY(ARRAY(SELECT unnest(r.users)::text))) OR EXISTS(SELECT FROM public.profiles WHERE id=ANY(r.users)) OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=ANY(r.users))
   OR EXISTS(SELECT FROM public.teams WHERE id IN(r.men_team,r.women_team)) OR EXISTS(SELECT FROM public.womens_teams WHERE id=r.women_team)
   OR NOT hoopcheck_market_qa_private.empty_market() OR NOT EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE singleton AND NOT enabled)
   THEN RAISE EXCEPTION 'QA retirement held'; END IF;
  IF EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id) THEN
   IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expiry_name AND j.command=expiry_cmd AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres') THEN RAISE EXCEPTION 'QA expiry retirement identity held'; END IF;
   IF NOT cron.unschedule(r.expiry_job_id) THEN RAISE EXCEPTION 'QA expiry retirement held'; END IF;
  END IF;
  IF EXISTS(SELECT FROM cron.job WHERE jobname=expiry_name) THEN RAISE EXCEPTION 'QA expiry job remains'; END IF;
  UPDATE hoopcheck_market_qa_private.once SET state='closed' WHERE singleton;
 ELSE RAISE EXCEPTION 'QA transition denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM hoopcheck_market_qa_private.once WHERE singleton;
 RETURN jsonb_build_object('permit',r.permit,'project',r.project,'run_id',r.run_id,'revision',r.revision,'state',r.state,'started',r.started,'users',r.users,'men_job',r.men_job,'women_job',r.women_job,'men_team',r.men_team,'women_team',r.women_team,'expires_at',r.expires_at,'stopped',r.stopped_at IS NOT NULL,'config_dark',EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE singleton AND NOT enabled),'entitlements_dark',hoopcheck_market_qa_private.manual_dark(p_permit),'expiry_job_id',r.expiry_job_id,'expiry_job_absent',NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id OR j.jobname=expiry_name));
END $$;
REVOKE ALL ON FUNCTION public.hc_market_qa_step(text,uuid,text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $guard$ BEGIN
 IF to_regprocedure('cron.schedule(text,text,text)') IS NULL OR to_regprocedure('cron.unschedule(bigint)') IS NULL OR NOT hoopcheck_market_qa_private.empty_market() OR NOT EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal)
 OR md5(pg_get_viewdef('public.membership_entitlements'::regclass,true)) IS DISTINCT FROM 'aaf7294825bc5a5804ed457e4ad62601'
 OR md5(pg_get_viewdef('public.membership_sources'::regclass,true)) IS DISTINCT FROM '179f126272d0c4d06c03317158046f46'
 OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.subscriptions'::regclass AND NOT tgisinternal)
 OR md5(pg_get_functiondef('hoop_dm_private.before_profile_dm_erasure()'::regprocedure)) IS DISTINCT FROM '94c93f6bc43437db02365eca70cf6edd'
 OR md5(pg_get_functiondef('hoop_dm_private.block_changed()'::regprocedure)) IS DISTINCT FROM '7cba90ed9e1816f12764e669240bae27'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_player_market.execute_operation(jsonb)'::regprocedure) IS DISTINCT FROM '8ae4b83960918e643a92c852ff51a0e5'
 THEN RAISE EXCEPTION 'Market QA baseline drift'; END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION public.hc_market_qa_step(text,uuid,text,text,text,uuid) TO service_role;
ROLLBACK;
