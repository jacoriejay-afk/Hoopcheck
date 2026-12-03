-- REVIEW ONLY. Do not apply to hosted database. Requires reviewed private
-- video asset table, request ownership, deletion/export and retention plan.
CREATE TABLE public.native2_verification_review_access_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 request_id uuid NOT NULL REFERENCES public.player_verification_requests(id) ON DELETE CASCADE,
 asset_id uuid NOT NULL REFERENCES public.native2_verification_video_assets(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.native2_verification_review_access_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_verification_review_access_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.native2_verification_review_access_events FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT (reviewer_id,request_id,asset_id) ON TABLE public.native2_verification_review_access_events TO service_role;
-- No user access or mutation policy. Event means grant attempt, not proof of
-- download. No URL, token, object path or raw media stored. Retention and worker
-- approval remain mandatory before activation.
