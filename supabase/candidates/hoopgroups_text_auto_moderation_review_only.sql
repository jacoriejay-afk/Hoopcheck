-- Review only. Requires the posting-roles candidate. Worker and communities stay opt-in.
BEGIN;
CREATE SCHEMA hoopgroups_text_scan_private;
REVOKE ALL ON SCHEMA hoopgroups_text_scan_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE hoopgroups_text_scan_private.control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false,
  budget_minute timestamptz, claims_in_minute integer NOT NULL DEFAULT 0 CHECK(claims_in_minute BETWEEN 0 AND 10)
);
INSERT INTO hoopgroups_text_scan_private.control(singleton) VALUES(true);
CREATE TABLE hoopgroups_text_scan_private.space_opt_in (
  space_id uuid PRIMARY KEY REFERENCES public.hoop_group_spaces(id) ON DELETE CASCADE,
  enabled_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hoopgroups_text_scan_private.leases (
  post_id uuid PRIMARY KEY REFERENCES public.hoop_group_posts(id) ON DELETE CASCADE,
  lease_id uuid NOT NULL UNIQUE, expires_at timestamptz NOT NULL,
  digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'), attempts smallint NOT NULL CHECK(attempts BETWEEN 1 AND 3)
);
CREATE TABLE hoopgroups_text_scan_private.system_events (
  post_id uuid PRIMARY KEY REFERENCES public.hoop_group_posts(id) ON DELETE CASCADE,
  policy_version text NOT NULL CHECK(policy_version='hoopgroups-public-text-v1'),
  actor_kind text NOT NULL CHECK(actor_kind='automated_moderation'),
  provider text NOT NULL CHECK(provider='openai'), model text NOT NULL,
  digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
  decision text NOT NULL CHECK(decision IN ('approved','flagged')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hoopgroups_text_scan_private.control ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopgroups_text_scan_private.space_opt_in ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopgroups_text_scan_private.leases ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopgroups_text_scan_private.system_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopgroups_text_scan_private FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION hoopgroups_text_scan_private.pin_post_time() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $pin$
BEGIN
  IF current_user='authenticated' THEN
    NEW.created_at := statement_timestamp();
    NEW.posting_slot := floor(extract(epoch FROM NEW.created_at)/20)::bigint;
  END IF;
  RETURN NEW;
END $pin$;
REVOKE ALL ON FUNCTION hoopgroups_text_scan_private.pin_post_time() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hoopcheck_pin_group_post_time BEFORE INSERT ON public.hoop_group_posts
FOR EACH ROW EXECUTE FUNCTION hoopgroups_text_scan_private.pin_post_time();
CREATE FUNCTION hoopgroups_text_scan_private.eligible(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $eligible$
SELECT EXISTS (
  SELECT 1 FROM public.hoop_group_posts p
    JOIN public.hoop_group_channels c ON c.id=p.channel_id
    JOIN public.hoop_group_spaces g ON g.id=c.space_id
    JOIN hoopgroups_text_scan_private.space_opt_in a ON a.space_id=g.id
    JOIN public.hoop_group_members m ON m.space_id=g.id AND m.user_id=p.author_id
    JOIN public.profiles pr ON pr.id=p.author_id
    JOIN auth.users u ON u.id=p.author_id
  WHERE p.id=p_id AND p.moderation_status='pending' AND c.visibility='public' AND g.visibility='public'
    AND p.created_at>=a.enabled_at AND p.created_at>=now()-interval '24 hours' AND p.created_at<=now()
    AND p.reply_to_id IS NULL AND p.was_reply IS FALSE
    AND pr.is_adult IS TRUE AND pr.moderation_status='normal'
    AND hoopgroups_posting_private.role_matches(pr.account_type::text,g.category::text)
    AND u.role='authenticated' AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
    AND NOT EXISTS (SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p.author_id)
    AND char_length(btrim(p.body)) BETWEEN 1 AND 1200
    AND p.body !~* '(https?:|ftp:|data:|blob:|www[.]|[<>@]|[[:alnum:]-]+[.][[:alpha:]]{2,}([/[:space:]]|$))'
    AND replace(p.body,chr(10),'') !~ '[[:cntrl:]]'
);
$eligible$;
REVOKE ALL ON FUNCTION hoopgroups_text_scan_private.eligible(uuid) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.claim_hoop_group_text_scan(p_limit integer DEFAULT 5)
RETURNS TABLE(post_id uuid,lease_id uuid,body text,content_digest text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $claim$
DECLARE cfg hoopgroups_text_scan_private.control%ROWTYPE;
  candidate record; locked_body text; offered integer:=0; seen uuid[]:='{}';
  minute_at timestamptz:=date_trunc('minute',statement_timestamp());
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Invalid limit' USING ERRCODE='22023'; END IF;
  SELECT * INTO cfg FROM hoopgroups_text_scan_private.control ctl WHERE ctl.singleton FOR UPDATE;
  IF cfg.enabled IS NOT TRUE THEN RETURN; END IF;
  IF cfg.budget_minute IS DISTINCT FROM minute_at THEN cfg.claims_in_minute:=0; END IF;
  IF cfg.claims_in_minute>=10 THEN RETURN; END IF;
  FOR candidate IN
    SELECT p.id,p.author_id FROM public.hoop_group_posts p
      JOIN public.hoop_group_channels c ON c.id=p.channel_id
      JOIN hoopgroups_text_scan_private.space_opt_in a ON a.space_id=c.space_id
      LEFT JOIN hoopgroups_text_scan_private.leases l ON l.post_id=p.id
      LEFT JOIN hoopgroups_text_scan_private.system_events e ON e.post_id=p.id
    WHERE p.moderation_status='pending' AND p.created_at>=greatest(a.enabled_at,now()-interval '24 hours')
      AND e.post_id IS NULL AND (l.post_id IS NULL OR (l.attempts<3 AND l.expires_at<=now()))
      AND hoopgroups_text_scan_private.eligible(p.id)
    ORDER BY p.created_at,p.id LIMIT 40
  LOOP
    EXIT WHEN offered>=least(p_limit,10-cfg.claims_in_minute);
    CONTINUE WHEN candidate.author_id=ANY(seen);
    SELECT p.body INTO locked_body FROM public.hoop_group_posts p
      JOIN public.hoop_group_channels c ON c.id=p.channel_id
      JOIN public.hoop_group_spaces g ON g.id=c.space_id
      JOIN hoopgroups_text_scan_private.space_opt_in a ON a.space_id=g.id
      WHERE p.id=candidate.id FOR UPDATE OF p,c,g,a SKIP LOCKED;
    IF NOT FOUND OR NOT hoopgroups_text_scan_private.eligible(candidate.id) THEN CONTINUE; END IF;
    post_id:=candidate.id; lease_id:=gen_random_uuid(); body:=locked_body;
    content_digest:=encode(sha256(convert_to(body,'UTF8')),'hex');
    INSERT INTO hoopgroups_text_scan_private.leases AS q(post_id,lease_id,expires_at,digest,attempts)
      VALUES(post_id,lease_id,now()+interval '2 minutes',content_digest,1)
      ON CONFLICT ON CONSTRAINT leases_pkey DO UPDATE SET lease_id=EXCLUDED.lease_id,expires_at=EXCLUDED.expires_at,
        digest=EXCLUDED.digest,attempts=q.attempts+1
      WHERE q.attempts<3 AND q.expires_at<=now();
    IF NOT FOUND THEN CONTINUE; END IF;
    offered:=offered+1; seen:=array_append(seen,candidate.author_id);
    RETURN NEXT;
  END LOOP;
  UPDATE hoopgroups_text_scan_private.control SET budget_minute=minute_at,claims_in_minute=cfg.claims_in_minute+offered WHERE singleton;
END $claim$;
CREATE FUNCTION public.decide_hoop_group_text_scan(p_post_id uuid,p_lease_id uuid,p_content_digest text,p_decision text,p_model text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $decide$
DECLARE gate boolean; expected text; actual text;
BEGIN
  IF p_post_id IS NULL OR p_lease_id IS NULL OR p_content_digest IS NULL OR p_content_digest !~ '^[0-9a-f]{64}$'
     OR p_decision IS NULL OR p_decision NOT IN ('approved','flagged')
     OR p_model IS NULL OR p_model !~ '^omni-moderation-(latest|[0-9]{4}-[0-9]{2}-[0-9]{2})$'
  THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE='22023'; END IF;
  SELECT enabled INTO gate FROM hoopgroups_text_scan_private.control WHERE singleton FOR SHARE;
  IF gate IS NOT TRUE THEN RETURN 'stale'; END IF;
  SELECT encode(sha256(convert_to(p.body,'UTF8')),'hex'), l.digest INTO actual,expected
    FROM public.hoop_group_posts p
    JOIN public.hoop_group_channels c ON c.id=p.channel_id
    JOIN public.hoop_group_spaces g ON g.id=c.space_id
    JOIN hoopgroups_text_scan_private.space_opt_in a ON a.space_id=g.id
    JOIN hoopgroups_text_scan_private.leases l ON l.post_id=p.id
    WHERE p.id=p_post_id AND l.lease_id=p_lease_id AND l.expires_at>statement_timestamp()
    FOR UPDATE OF p,c,g,a,l;
  IF NOT FOUND OR actual IS DISTINCT FROM p_content_digest OR expected IS DISTINCT FROM p_content_digest
     OR NOT hoopgroups_text_scan_private.eligible(p_post_id)
     OR EXISTS(SELECT 1 FROM hoopgroups_text_scan_private.system_events e WHERE e.post_id=p_post_id)
  THEN RETURN 'stale'; END IF;
  UPDATE public.hoop_group_posts SET moderation_status=CASE p_decision WHEN 'approved' THEN 'approved' ELSE 'rejected' END
    WHERE id=p_post_id AND moderation_status='pending';
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  INSERT INTO hoopgroups_text_scan_private.system_events(post_id,policy_version,actor_kind,provider,model,digest,decision)
    VALUES(p_post_id,'hoopgroups-public-text-v1','automated_moderation','openai',p_model,p_content_digest,p_decision);
  DELETE FROM hoopgroups_text_scan_private.leases WHERE post_id=p_post_id AND lease_id=p_lease_id;
  RETURN p_decision;
END $decide$;
REVOKE ALL ON FUNCTION public.claim_hoop_group_text_scan(integer), public.decide_hoop_group_text_scan(uuid,uuid,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_hoop_group_text_scan(integer), public.decide_hoop_group_text_scan(uuid,uuid,text,text,text) TO service_role;
COMMIT;
