-- Review only. Requires directory-scoped approved team claims; no automatic migration.
BEGIN;
CREATE TABLE public.club_branding (
 directory text NOT NULL CHECK(directory IN ('men','women')),
 club_id uuid NOT NULL,
 claim_id uuid NOT NULL REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 revision uuid NOT NULL DEFAULT gen_random_uuid(),
 style text NOT NULL CHECK(style IN ('courtside','baseline','hardwood')),
 intro text NOT NULL CHECK(char_length(intro)<=280),
 cover_jpeg bytea CHECK(cover_jpeg IS NULL OR octet_length(cover_jpeg) BETWEEN 12 AND 98304),
 PRIMARY KEY(directory,club_id)
);
CREATE TABLE public.club_branding_limits (
 claim_id uuid PRIMARY KEY REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 last_attempt timestamptz NOT NULL
);
ALTER TABLE public.club_branding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_branding FORCE ROW LEVEL SECURITY;
ALTER TABLE public.club_branding_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_branding_limits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.club_branding,public.club_branding_limits FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.club_branding TO service_role;
CREATE VIEW public.club_branding_summary WITH (security_invoker=true) AS
 SELECT directory,club_id,claim_id,revision,style,intro,(cover_jpeg IS NOT NULL) AS has_cover FROM public.club_branding;
REVOKE ALL ON public.club_branding_summary FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.club_branding_summary TO service_role;

-- Only a server-verified actor may claim a moderation slot. A manager title or unrelated grant is insufficient.
CREATE FUNCTION public.reserve_club_branding(p_actor uuid,p_directory text,p_club uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_claim uuid; v_observed uuid;
BEGIN
 SELECT c.id INTO v_claim FROM public.profile_claim_requests c JOIN public.profiles p ON p.id=c.requester_id
 WHERE c.entity_type='team' AND c.team_directory=p_directory AND c.entity_id=p_club
 AND c.requester_id=p_actor AND c.status='approved' AND p.account_type IN ('manager','club_admin')
 AND p.moderation_status IN ('normal','warned') FOR UPDATE OF c;
 IF v_claim IS NULL THEN RETURN false; END IF;
 INSERT INTO public.club_branding_limits(claim_id,last_attempt) VALUES(v_claim,clock_timestamp())
 ON CONFLICT(claim_id) DO UPDATE SET last_attempt=excluded.last_attempt
 WHERE club_branding_limits.last_attempt<=clock_timestamp()-interval '45 seconds' RETURNING claim_id INTO v_observed;
 RETURN v_observed IS NOT NULL;
END $$;

CREATE FUNCTION public.save_club_branding(p_actor uuid,p_directory text,p_club uuid,p_expected uuid,
 p_style text,p_intro text,p_action text,p_cover bytea)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_claim uuid; v_existing public.club_branding%ROWTYPE; v_cover bytea; v_revision uuid;
BEGIN
 IF p_directory NOT IN ('men','women') OR p_style NOT IN ('courtside','baseline','hardwood')
 OR p_intro IS NULL OR char_length(p_intro)>280 OR p_action NOT IN ('keep','remove','replace')
 OR ((p_cover IS NOT NULL) IS DISTINCT FROM (p_action='replace')) THEN RETURN NULL; END IF;
 SELECT c.id INTO v_claim FROM public.profile_claim_requests c JOIN public.profiles p ON p.id=c.requester_id
 WHERE c.entity_type='team' AND c.team_directory=p_directory AND c.entity_id=p_club
 AND c.requester_id=p_actor AND c.status='approved' AND p.account_type IN ('manager','club_admin')
 AND p.moderation_status IN ('normal','warned') FOR UPDATE OF c;
 IF v_claim IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO v_existing FROM public.club_branding b WHERE b.directory=p_directory AND b.club_id=p_club FOR UPDATE;
 IF (CASE WHEN v_existing.claim_id=v_claim THEN v_existing.revision END) IS DISTINCT FROM p_expected THEN RETURN NULL; END IF;
 v_cover:=CASE WHEN p_action='replace' THEN p_cover WHEN p_action='keep' AND v_existing.claim_id=v_claim THEN v_existing.cover_jpeg ELSE NULL END;
 v_revision:=gen_random_uuid();
 INSERT INTO public.club_branding(directory,club_id,claim_id,revision,style,intro,cover_jpeg)
 VALUES(p_directory,p_club,v_claim,v_revision,p_style,p_intro,v_cover)
 ON CONFLICT(directory,club_id) DO UPDATE SET (claim_id,revision,style,intro,cover_jpeg)=
 (excluded.claim_id,excluded.revision,excluded.style,excluded.intro,excluded.cover_jpeg);
 RETURN v_revision;
END $$;
REVOKE ALL ON FUNCTION public.reserve_club_branding(uuid,text,uuid),public.save_club_branding(uuid,text,uuid,uuid,text,text,text,bytea) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_club_branding(uuid,text,uuid),public.save_club_branding(uuid,text,uuid,uuid,text,text,text,bytea) TO service_role;
COMMIT;
