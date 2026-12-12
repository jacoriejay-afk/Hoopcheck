-- REVIEW ONLY: default off; no hosted execution authorized.
-- Exact team name/city/country, approved logo and primary league corrections.
-- Men's league name/country/logo and current season label, women's league name/country.
-- Historical membership windows, schedules, and women's league fields without columns remain separate.
DO $guard$ BEGIN
 IF to_regnamespace('hoopcheck_directory_correction_private') IS NOT NULL
 OR to_regclass('public.support_tickets') IS NULL
 OR to_regclass('public.directory_sources') IS NULL
 OR to_regclass('public.womens_teams') IS NULL
 OR to_regclass('public.leagues') IS NULL
 OR to_regclass('public.womens_leagues') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 THEN RAISE EXCEPTION 'Directory correction baseline drift';END IF;
END $guard$;
CREATE SCHEMA hoopcheck_directory_correction_private;
REVOKE ALL ON SCHEMA hoopcheck_directory_correction_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_directory_correction_private.config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_directory_correction_private.config DEFAULT VALUES;
CREATE TABLE hoopcheck_directory_correction_private.receipts(
 ticket_id uuid PRIMARY KEY REFERENCES public.support_tickets(id) ON DELETE CASCADE,
 reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 directory text NOT NULL CHECK(directory IN ('teams','womens','leagues','womens/leagues')),
 record_id uuid NOT NULL,
 field text NOT NULL CHECK(field IN ('name','city','country','league','logo','season')),
 decision text NOT NULL DEFAULT 'applied' CHECK(decision IN ('applied','rejected')),
 prior_value text, applied_value text, source_id uuid, reason text,
 CHECK ((decision='applied' AND applied_value IS NOT NULL AND source_id IS NOT NULL AND reason IS NULL)
     OR (decision='rejected' AND applied_value IS NULL AND source_id IS NULL AND reason IS NOT NULL)),
 evidence_url text NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hoopcheck_directory_correction_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_directory_correction_private.config FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_directory_correction_private.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_directory_correction_private.receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_directory_correction_private FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.review_directory_team_correction(
 p_action text,p_ticket_id uuid,p_description text,p_source_id uuid DEFAULT NULL,
 p_expected_value text DEFAULT NULL,p_new_value text DEFAULT NULL,p_confirm boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); ticket public.support_tickets%ROWTYPE;
DECLARE parts text[]; target_kind text; target_id uuid; target_field text; evidence text;
DECLARE current_value text; current_country text; current_name text; approved_origin text; enabled boolean;
DECLARE next_country text; next_name text;
DECLARE receipt hoopcheck_directory_correction_private.receipts%ROWTYPE;
BEGIN
 IF actor IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id=actor AND lower(btrim(role))='admin')
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=actor AND is_adult IS TRUE AND moderation_status='normal')
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=actor AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=actor)
 THEN RAISE EXCEPTION 'Directory approval denied' USING ERRCODE='42501';END IF;
 SELECT c.enabled INTO enabled FROM hoopcheck_directory_correction_private.config c WHERE singleton FOR SHARE;
 IF enabled IS DISTINCT FROM true THEN RAISE EXCEPTION 'Directory correction held' USING ERRCODE='42501';END IF;
 IF p_action IS NULL OR p_action NOT IN ('preview','apply','read','reject','history') OR p_ticket_id IS NULL OR p_description IS NULL
 THEN RAISE EXCEPTION 'Invalid correction' USING ERRCODE='22023';END IF;
 -- Serialize reviewed corrections before acquiring record locks.
 PERFORM pg_catalog.pg_advisory_xact_lock(17043,1);
 SELECT * INTO ticket FROM public.support_tickets WHERE id=p_ticket_id FOR UPDATE;
 IF NOT FOUND OR ticket.requester_id=actor OR ticket.subject<>'Basketball data correction' OR ticket.category<>'team_request'
 OR ticket.description IS DISTINCT FROM p_description
 THEN RAISE EXCEPTION 'Correction changed or denied' USING ERRCODE='42501';END IF;
 parts:=regexp_match(ticket.description,
 E'^Directory record: https://hoopcheck[.]online/(teams|womens/leagues|womens|leagues)/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\nField: (name|city|country|league|logo|season)\\nProposed correction: (.+)\\nPublic evidence: ([^\\r\\n]+)$');
 IF parts IS NULL OR char_length(parts[4]) NOT BETWEEN 10 AND 1000 OR parts[4]<>btrim(parts[4])
 OR parts[4] ~ E'\\r' OR parts[4] ~ E'(^|\\n)(Directory record:|Field:|Proposed correction:|Public evidence:)'
 THEN RAISE EXCEPTION 'Unsupported correction' USING ERRCODE='22023';END IF;
 target_kind:=parts[1];target_id:=parts[2]::uuid;target_field:=parts[3];evidence:=parts[5];
 IF (target_kind IN ('leagues','womens/leagues') AND target_field IN ('city','league'))
 OR (target_field='season' AND target_kind<>'leagues')
 OR (target_field='logo' AND target_kind='womens/leagues') THEN RAISE EXCEPTION 'Unsupported league field' USING ERRCODE='22023';END IF;
 SELECT * INTO receipt FROM hoopcheck_directory_correction_private.receipts r WHERE r.ticket_id=p_ticket_id;
 IF p_action='history' THEN
  IF NOT FOUND OR receipt.directory<>target_kind OR receipt.record_id<>target_id OR receipt.field<>target_field
  THEN RAISE EXCEPTION 'No matching directory decision' USING ERRCODE='40001'; END IF;
  RETURN jsonb_build_object('ticket_id',receipt.ticket_id,'directory',receipt.directory,'record_id',receipt.record_id,
    'field',receipt.field,'status',receipt.decision,'prior',receipt.prior_value,'value',receipt.applied_value,
    'reason',receipt.reason,'source_id',receipt.source_id,'reviewed_at',receipt.applied_at);
 END IF;
 IF target_kind='teams' THEN
  SELECT CASE target_field WHEN 'name' THEN t.name WHEN 'city' THEN t.city WHEN 'league' THEN t.league_id::text WHEN 'logo' THEN t.logo_url ELSE t.country END,t.country,t.name INTO current_value,current_country,current_name
  FROM public.teams t WHERE t.id=target_id AND t.active IS TRUE AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' FOR UPDATE;
 ELSIF target_kind='womens' THEN
  SELECT CASE target_field WHEN 'name' THEN t.name WHEN 'city' THEN t.city WHEN 'league' THEN t.league_id::text WHEN 'logo' THEN t.logo_url ELSE t.country END,t.country,t.name INTO current_value,current_country,current_name
  FROM public.womens_teams t WHERE t.id=target_id AND t.active IS TRUE FOR UPDATE;
 ELSIF target_kind='leagues' THEN
  SELECT CASE target_field WHEN 'name' THEN t.name WHEN 'logo' THEN t.logo_url WHEN 'season' THEN t.season ELSE t.country END,t.country,t.name INTO current_value,current_country,current_name
  FROM public.leagues t WHERE t.id=target_id AND t.active IS TRUE AND t.basketball_type='mens' FOR UPDATE;
 ELSIF target_kind='womens/leagues' THEN
  SELECT CASE target_field WHEN 'name' THEN t.name ELSE t.country END,t.country,t.name INTO current_value,current_country,current_name
  FROM public.womens_leagues t WHERE t.id=target_id AND t.active IS TRUE FOR UPDATE;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact directory record unavailable' USING ERRCODE='40001';END IF;
 SELECT * INTO receipt FROM hoopcheck_directory_correction_private.receipts r WHERE r.ticket_id=p_ticket_id;
 IF p_action='read' THEN
  IF NOT FOUND OR receipt.decision<>'applied' OR receipt.directory<>target_kind OR receipt.record_id<>target_id OR receipt.field<>target_field
   OR ticket.status<>'resolved' OR current_value IS DISTINCT FROM receipt.applied_value
  THEN RAISE EXCEPTION 'Applied correction not confirmed' USING ERRCODE='40001';END IF;
  RETURN jsonb_build_object('ticket_id',p_ticket_id,'directory',target_kind,'record_id',target_id,'field',target_field,'value',current_value,'status','applied');
 END IF;
 IF FOUND OR ticket.status NOT IN ('open','in_progress','waiting_on_user') THEN RAISE EXCEPTION 'Correction already decided' USING ERRCODE='40001';END IF;
 IF p_action='preview' THEN
  RETURN jsonb_build_object('ticket_id',p_ticket_id,'directory',target_kind,'record_id',target_id,'field',target_field,'value',current_value,'status','preview');
 END IF;
 IF p_action='reject' THEN
  IF p_confirm IS DISTINCT FROM true OR p_expected_value IS DISTINCT FROM current_value OR p_new_value IS NULL
   OR char_length(p_new_value) NOT BETWEEN 2 AND 240 OR p_new_value<>btrim(p_new_value) OR p_new_value ~ '[[:cntrl:]]'
  THEN RAISE EXCEPTION 'Review the current record and enter a rejection reason' USING ERRCODE='40001'; END IF;
  INSERT INTO hoopcheck_directory_correction_private.receipts(ticket_id,reviewer_id,directory,record_id,field,prior_value,decision,reason,evidence_url)
  VALUES(p_ticket_id,actor,target_kind,target_id,target_field,current_value,'rejected',p_new_value,evidence);
  UPDATE public.support_tickets SET status='closed',updated_at=clock_timestamp() WHERE id=p_ticket_id;
  RETURN jsonb_build_object('ticket_id',p_ticket_id,'directory',target_kind,'record_id',target_id,'field',target_field,'value',NULL,'status','rejected');
 END IF;
 IF p_confirm IS DISTINCT FROM true OR p_source_id IS NULL OR p_new_value IS NULL
 OR char_length(p_new_value)<2 OR char_length(p_new_value)>500
 OR (target_field<>'logo' AND char_length(p_new_value)>120) OR p_new_value<>btrim(p_new_value)
 OR p_new_value ~ '[[:cntrl:]]' OR p_new_value IS NOT DISTINCT FROM current_value OR p_expected_value IS DISTINCT FROM current_value
 THEN RAISE EXCEPTION 'Review confirmation or current value changed' USING ERRCODE='40001';END IF;
 -- Evidence must use an already approved redistributable HTTPS source.
 -- Attribution-required sources stay held until presentation is accepted.
 SELECT (regexp_match(s.base_url,'^(https://[a-zA-Z0-9.-]+)(/[^?#[:space:]]*)?$'))[1] INTO approved_origin
 FROM public.directory_sources s WHERE s.id=p_source_id AND s.active IS TRUE AND s.license_status='approved'
 AND s.commercial_use_allowed IS TRUE AND s.redistribution_allowed IS TRUE AND s.attribution_required IS FALSE FOR SHARE;
 IF approved_origin IS NULL OR evidence !~ '^https://[a-zA-Z0-9.-]+(/[^?#[:space:]]*)?$'
 OR NOT (evidence=approved_origin OR left(evidence,char_length(approved_origin)+1)=approved_origin||'/')
 THEN RAISE EXCEPTION 'Approved evidence source required' USING ERRCODE='42501';END IF;
 -- Direct raster asset from the same approved public source origin.
 IF target_field='logo' AND (p_new_value !~ '^https://[a-zA-Z0-9.-]+/[a-zA-Z0-9_./~-]+[.](png|jpg|jpeg|webp)$'
 OR left(p_new_value,char_length(approved_origin)+1)<>approved_origin||'/'
 OR p_new_value ~ '(^|/)[.][.]?(/|$)')
 THEN RAISE EXCEPTION 'Exact approved raster logo URL required' USING ERRCODE='22023';END IF;
 IF target_field='season' THEN
  IF p_new_value !~ '^(19[0-9]{2}|20[0-9]{2})(-(19[0-9]{2}|20[0-9]{2}))?$'
  THEN RAISE EXCEPTION 'Use YYYY or YYYY-YYYY' USING ERRCODE='22023'; END IF;
  IF char_length(p_new_value)=9 AND right(p_new_value,4)::integer<>left(p_new_value,4)::integer+1
  THEN RAISE EXCEPTION 'Season years must be consecutive' USING ERRCODE='22023'; END IF;
 END IF;
 next_name:=CASE WHEN target_field='name' THEN p_new_value ELSE current_name END;
 next_country:=CASE WHEN target_field='country' THEN p_new_value ELSE current_country END;
 IF target_field IN ('name','country') THEN
  IF (target_kind='teams' AND EXISTS(SELECT FROM public.teams t WHERE t.id<>target_id AND t.active IS TRUE AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='womens' AND EXISTS(SELECT FROM public.womens_teams t WHERE t.id<>target_id AND t.active IS TRUE AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='leagues' AND EXISTS(SELECT FROM public.leagues t WHERE t.id<>target_id AND t.active IS TRUE AND t.basketball_type='mens' AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='womens/leagues' AND EXISTS(SELECT FROM public.womens_leagues t WHERE t.id<>target_id AND t.active IS TRUE AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
  THEN RAISE EXCEPTION 'Ambiguous directory identity' USING ERRCODE='40001';END IF;
 END IF;
 IF target_field='logo' THEN
  IF target_kind='teams' THEN UPDATE public.teams SET logo_url=p_new_value WHERE id=target_id AND basketball_type='mens' AND source IS DISTINCT FROM 'womens_teams_mirror';
  ELSIF target_kind='womens' THEN UPDATE public.womens_teams SET logo_url=p_new_value WHERE id=target_id;
  ELSE UPDATE public.leagues SET logo_url=p_new_value WHERE id=target_id AND basketball_type='mens'; END IF;
 ELSIF target_field='season' THEN
  -- Only the explicit league label, never historical membership or review eligibility.
  UPDATE public.leagues SET season=p_new_value WHERE id=target_id AND basketball_type='mens';
 ELSIF target_field='league' THEN
  IF p_new_value !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  THEN RAISE EXCEPTION 'Exact league UUID required' USING ERRCODE='22023'; END IF;
  -- Change the primary directory link only. Season memberships carry their own evidence.
  IF target_kind='teams' THEN
   SELECT l.name INTO next_name FROM public.leagues l WHERE l.id=p_new_value::uuid AND l.active IS TRUE
     AND l.basketball_type='mens' FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active mens league unavailable' USING ERRCODE='40001'; END IF;
   PERFORM 1 FROM public.team_league_memberships m WHERE m.team_id=target_id AND m.league_id=p_new_value::uuid AND m.active IS TRUE FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active membership required' USING ERRCODE='40001'; END IF;
   UPDATE public.teams SET league_id=p_new_value::uuid,league_name=next_name WHERE id=target_id;
  ELSE
   SELECT l.name INTO next_name FROM public.womens_leagues l WHERE l.id=p_new_value::uuid AND l.active IS TRUE FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active womens league unavailable' USING ERRCODE='40001'; END IF;
   UPDATE public.womens_teams SET league_id=p_new_value::uuid,league_name=next_name WHERE id=target_id;
  END IF;
 ELSIF target_kind='teams' THEN
  UPDATE public.teams t SET name=next_name,country=next_country,city=CASE WHEN target_field='city' THEN p_new_value ELSE t.city END WHERE t.id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror';
 ELSIF target_kind='womens' THEN
  UPDATE public.womens_teams t SET name=next_name,country=next_country,city=CASE WHEN target_field='city' THEN p_new_value ELSE t.city END WHERE t.id=target_id;
 ELSIF target_kind='leagues' THEN
  IF target_field='name' THEN
   PERFORM 1 FROM public.teams t WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' ORDER BY t.id FOR UPDATE;
   IF EXISTS(SELECT FROM public.teams t WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' AND t.league_name IS NOT NULL AND t.league_name IS DISTINCT FROM current_name)
    THEN RAISE EXCEPTION 'Linked club label requires reconciliation' USING ERRCODE='40001';END IF;
   UPDATE public.teams t SET league_name=next_name WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror';
  END IF;
  UPDATE public.leagues t SET name=next_name,country=next_country WHERE t.id=target_id AND t.basketball_type='mens';
 ELSIF target_kind='womens/leagues' THEN
  IF target_field='name' THEN
   PERFORM 1 FROM public.womens_teams t WHERE t.league_id=target_id ORDER BY t.id FOR UPDATE;
   IF EXISTS(SELECT FROM public.womens_teams t WHERE t.league_id=target_id AND t.league_name IS NOT NULL AND t.league_name IS DISTINCT FROM current_name)
    THEN RAISE EXCEPTION 'Linked club label requires reconciliation' USING ERRCODE='40001';END IF;
   UPDATE public.womens_teams t SET league_name=next_name WHERE t.league_id=target_id;
  END IF;
  UPDATE public.womens_leagues t SET name=next_name,country=next_country WHERE t.id=target_id;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction not applied' USING ERRCODE='40001';END IF;
 INSERT INTO hoopcheck_directory_correction_private.receipts(ticket_id,reviewer_id,directory,record_id,field,prior_value,applied_value,source_id,evidence_url)
 VALUES(p_ticket_id,actor,target_kind,target_id,target_field,current_value,p_new_value,p_source_id,evidence);
 UPDATE public.support_tickets SET status='resolved',resolved_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=p_ticket_id;
 RETURN jsonb_build_object('ticket_id',p_ticket_id,'directory',target_kind,'record_id',target_id,'field',target_field,'value',p_new_value,'status','applied');
END $f$;
REVOKE ALL ON FUNCTION public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean) TO authenticated;

 OR left(p_new_value,char_length(approved_origin)+1)<>approved_origin||'/'
 OR p_new_value ~ '(^|/)[.][.]?(/|$)' OR p_new_value ~* '%(2e|2f|5c|00)')
 THEN RAISE EXCEPTION 'Exact approved raster logo URL required' USING ERRCODE='22023';END IF;
 IF target_field='season' THEN
  IF p_new_value !~ '^(19[0-9]{2}|20[0-9]{2})(-(19[0-9]{2}|20[0-9]{2}))? THEN p_new_value ELSE current_name END;
 next_country:=CASE WHEN target_field='country' THEN p_new_value ELSE current_country END;
 IF target_field IN ('name','country') THEN
  IF (target_kind='teams' AND EXISTS(SELECT FROM public.teams t WHERE t.id<>target_id AND t.active IS TRUE AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='womens' AND EXISTS(SELECT FROM public.womens_teams t WHERE t.id<>target_id AND t.active IS TRUE AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='leagues' AND EXISTS(SELECT FROM public.leagues t WHERE t.id<>target_id AND t.active IS TRUE AND t.basketball_type='mens' AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='womens/leagues' AND EXISTS(SELECT FROM public.womens_leagues t WHERE t.id<>target_id AND t.active IS TRUE AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
  THEN RAISE EXCEPTION 'Ambiguous directory identity' USING ERRCODE='40001';END IF;
 END IF;
 IF target_field='league' THEN
  IF p_new_value !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  THEN RAISE EXCEPTION 'Exact league UUID required' USING ERRCODE='22023'; END IF;
  -- Change the primary directory link only. Season memberships carry their own evidence.
  IF target_kind='teams' THEN
   SELECT l.name INTO next_name FROM public.leagues l WHERE l.id=p_new_value::uuid AND l.active IS TRUE
     AND l.basketball_type='mens' FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active mens league unavailable' USING ERRCODE='40001'; END IF;
   PERFORM 1 FROM public.team_league_memberships m WHERE m.team_id=target_id AND m.league_id=p_new_value::uuid AND m.active IS TRUE FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active membership required' USING ERRCODE='40001'; END IF;
   UPDATE public.teams SET league_id=p_new_value::uuid,league_name=next_name WHERE id=target_id;
  ELSE
   SELECT l.name INTO next_name FROM public.womens_leagues l WHERE l.id=p_new_value::uuid AND l.active IS TRUE FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active womens league unavailable' USING ERRCODE='40001'; END IF;
   UPDATE public.womens_teams SET league_id=p_new_value::uuid,league_name=next_name WHERE id=target_id;
  END IF;
 ELSIF target_kind='teams' THEN
  UPDATE public.teams t SET name=next_name,country=next_country,city=CASE WHEN target_field='city' THEN p_new_value ELSE t.city END WHERE t.id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror';
 ELSIF target_kind='womens' THEN
  UPDATE public.womens_teams t SET name=next_name,country=next_country,city=CASE WHEN target_field='city' THEN p_new_value ELSE t.city END WHERE t.id=target_id;
 ELSIF target_kind='leagues' THEN
  IF target_field='name' THEN
   PERFORM 1 FROM public.teams t WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' ORDER BY t.id FOR UPDATE;
   IF EXISTS(SELECT FROM public.teams t WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' AND t.league_name IS NOT NULL AND t.league_name IS DISTINCT FROM current_name)
    THEN RAISE EXCEPTION 'Linked club label requires reconciliation' USING ERRCODE='40001';END IF;
   UPDATE public.teams t SET league_name=next_name WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror';
  END IF;
  UPDATE public.leagues t SET name=next_name,country=next_country WHERE t.id=target_id AND t.basketball_type='mens';
 ELSIF target_kind='womens/leagues' THEN
  IF target_field='name' THEN
   PERFORM 1 FROM public.womens_teams t WHERE t.league_id=target_id ORDER BY t.id FOR UPDATE;
   IF EXISTS(SELECT FROM public.womens_teams t WHERE t.league_id=target_id AND t.league_name IS NOT NULL AND t.league_name IS DISTINCT FROM current_name)
    THEN RAISE EXCEPTION 'Linked club label requires reconciliation' USING ERRCODE='40001';END IF;
   UPDATE public.womens_teams t SET league_name=next_name WHERE t.league_id=target_id;
  END IF;
  UPDATE public.womens_leagues t SET name=next_name,country=next_country WHERE t.id=target_id;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction not applied' USING ERRCODE='40001';END IF;
 INSERT INTO hoopcheck_directory_correction_private.receipts(ticket_id,reviewer_id,directory,record_id,field,prior_value,applied_value,source_id,evidence_url)
 VALUES(p_ticket_id,actor,target_kind,target_id,target_field,current_value,p_new_value,p_source_id,evidence);
 UPDATE public.support_tickets SET status='resolved',resolved_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=p_ticket_id;
 RETURN jsonb_build_object('ticket_id',p_ticket_id,'directory',target_kind,'record_id',target_id,'field',target_field,'value',p_new_value,'status','applied');
END $f$;
REVOKE ALL ON FUNCTION public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean) TO authenticated;
 THEN RAISE EXCEPTION 'Use YYYY or YYYY-YYYY' USING ERRCODE='22023'; END IF;
  IF char_length(p_new_value)=9 AND right(p_new_value,4)::integer<>left(p_new_value,4)::integer+1 THEN RAISE EXCEPTION 'Season years must be consecutive' USING ERRCODE='22023'; END IF;
 END IF;
 next_name:=CASE WHEN target_field='name' THEN p_new_value ELSE current_name END;
 next_country:=CASE WHEN target_field='country' THEN p_new_value ELSE current_country END;
 IF target_field IN ('name','country') THEN
  IF (target_kind='teams' AND EXISTS(SELECT FROM public.teams t WHERE t.id<>target_id AND t.active IS TRUE AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='womens' AND EXISTS(SELECT FROM public.womens_teams t WHERE t.id<>target_id AND t.active IS TRUE AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='leagues' AND EXISTS(SELECT FROM public.leagues t WHERE t.id<>target_id AND t.active IS TRUE AND t.basketball_type='mens' AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
   OR (target_kind='womens/leagues' AND EXISTS(SELECT FROM public.womens_leagues t WHERE t.id<>target_id AND t.active IS TRUE AND lower(btrim(t.name))=lower(btrim(next_name)) AND lower(btrim(coalesce(t.country,'')))=lower(btrim(coalesce(next_country,'')))))
  THEN RAISE EXCEPTION 'Ambiguous directory identity' USING ERRCODE='40001';END IF;
 END IF;
 IF target_field='league' THEN
  IF p_new_value !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  THEN RAISE EXCEPTION 'Exact league UUID required' USING ERRCODE='22023'; END IF;
  -- Change the primary directory link only. Season memberships carry their own evidence.
  IF target_kind='teams' THEN
   SELECT l.name INTO next_name FROM public.leagues l WHERE l.id=p_new_value::uuid AND l.active IS TRUE
     AND l.basketball_type='mens' FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active mens league unavailable' USING ERRCODE='40001'; END IF;
   PERFORM 1 FROM public.team_league_memberships m WHERE m.team_id=target_id AND m.league_id=p_new_value::uuid AND m.active IS TRUE FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active membership required' USING ERRCODE='40001'; END IF;
   UPDATE public.teams SET league_id=p_new_value::uuid,league_name=next_name WHERE id=target_id;
  ELSE
   SELECT l.name INTO next_name FROM public.womens_leagues l WHERE l.id=p_new_value::uuid AND l.active IS TRUE FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active womens league unavailable' USING ERRCODE='40001'; END IF;
   UPDATE public.womens_teams SET league_id=p_new_value::uuid,league_name=next_name WHERE id=target_id;
  END IF;
 ELSIF target_kind='teams' THEN
  UPDATE public.teams t SET name=next_name,country=next_country,city=CASE WHEN target_field='city' THEN p_new_value ELSE t.city END WHERE t.id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror';
 ELSIF target_kind='womens' THEN
  UPDATE public.womens_teams t SET name=next_name,country=next_country,city=CASE WHEN target_field='city' THEN p_new_value ELSE t.city END WHERE t.id=target_id;
 ELSIF target_kind='leagues' THEN
  IF target_field='name' THEN
   PERFORM 1 FROM public.teams t WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' ORDER BY t.id FOR UPDATE;
   IF EXISTS(SELECT FROM public.teams t WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror' AND t.league_name IS NOT NULL AND t.league_name IS DISTINCT FROM current_name)
    THEN RAISE EXCEPTION 'Linked club label requires reconciliation' USING ERRCODE='40001';END IF;
   UPDATE public.teams t SET league_name=next_name WHERE t.league_id=target_id AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror';
  END IF;
  UPDATE public.leagues t SET name=next_name,country=next_country WHERE t.id=target_id AND t.basketball_type='mens';
 ELSIF target_kind='womens/leagues' THEN
  IF target_field='name' THEN
   PERFORM 1 FROM public.womens_teams t WHERE t.league_id=target_id ORDER BY t.id FOR UPDATE;
   IF EXISTS(SELECT FROM public.womens_teams t WHERE t.league_id=target_id AND t.league_name IS NOT NULL AND t.league_name IS DISTINCT FROM current_name)
    THEN RAISE EXCEPTION 'Linked club label requires reconciliation' USING ERRCODE='40001';END IF;
   UPDATE public.womens_teams t SET league_name=next_name WHERE t.league_id=target_id;
  END IF;
  UPDATE public.womens_leagues t SET name=next_name,country=next_country WHERE t.id=target_id;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction not applied' USING ERRCODE='40001';END IF;
 INSERT INTO hoopcheck_directory_correction_private.receipts(ticket_id,reviewer_id,directory,record_id,field,prior_value,applied_value,source_id,evidence_url)
 VALUES(p_ticket_id,actor,target_kind,target_id,target_field,current_value,p_new_value,p_source_id,evidence);
 UPDATE public.support_tickets SET status='resolved',resolved_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=p_ticket_id;
 RETURN jsonb_build_object('ticket_id',p_ticket_id,'directory',target_kind,'record_id',target_id,'field',target_field,'value',p_new_value,'status','applied');
END $f$;
REVOKE ALL ON FUNCTION public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean) TO authenticated;
