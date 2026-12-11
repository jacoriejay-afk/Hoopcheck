-- Review only: establish source-to-scoped-group mappings, never grant access.
-- Run after the scoped identity foundation in the same isolated transaction.
-- No content or moderator privileges are copied. Legacy content remains intact.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_identity') IS NULL
 THEN RAISE EXCEPTION 'Only the isolated content mapping rehearsal is permitted'; END IF;
END $guard$;

CREATE TABLE private.fan_group_scoped_post_map(
 legacy_id uuid PRIMARY KEY REFERENCES public.team_fan_group_posts(id) ON DELETE CASCADE,
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 UNIQUE(legacy_id,group_id)
);
CREATE TABLE private.fan_group_scoped_comment_map(
 legacy_id uuid PRIMARY KEY REFERENCES public.team_fan_group_comments(id) ON DELETE CASCADE,
 post_id uuid NOT NULL, group_id uuid NOT NULL,
 FOREIGN KEY(post_id,group_id) REFERENCES private.fan_group_scoped_post_map(legacy_id,group_id) ON DELETE CASCADE
);
CREATE TABLE private.fan_group_scoped_report_map(
 legacy_id uuid PRIMARY KEY REFERENCES public.team_fan_group_reports(id) ON DELETE CASCADE,
 post_id uuid NOT NULL, group_id uuid NOT NULL,
 FOREIGN KEY(post_id,group_id) REFERENCES private.fan_group_scoped_post_map(legacy_id,group_id) ON DELETE CASCADE
);
CREATE TABLE private.fan_group_scoped_request_map(
 legacy_id uuid PRIMARY KEY REFERENCES public.team_fan_group_join_requests(id) ON DELETE CASCADE,
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE
);
-- Mapping is NOT an appointment. All appointments require current role,
-- membership and exact claim reconciliation before any authorization grant.
CREATE TABLE private.fan_group_scoped_moderator_review(
 legacy_id uuid PRIMARY KEY REFERENCES public.team_fan_group_moderators(id) ON DELETE CASCADE,
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE
);
DO $acl$ DECLARE rel text; BEGIN
 FOREACH rel IN ARRAY ARRAY['fan_group_scoped_post_map','fan_group_scoped_comment_map','fan_group_scoped_report_map','fan_group_scoped_request_map','fan_group_scoped_moderator_review'] LOOP
 EXECUTE format('ALTER TABLE private.%I ENABLE ROW LEVEL SECURITY',rel);
 EXECUTE format('ALTER TABLE private.%I FORCE ROW LEVEL SECURITY',rel);
 EXECUTE format('REVOKE ALL ON private.%I FROM PUBLIC,anon,authenticated,service_role',rel);
 END LOOP;
END $acl$;
INSERT INTO private.fan_group_scoped_post_map
SELECT p.id,i.id FROM public.team_fan_group_posts p JOIN private.fan_group_scoped_identity i ON i.legacy_team_id=p.team_id WHERE i.migration_state='mapped';
INSERT INTO private.fan_group_scoped_comment_map
SELECT c.id,p.legacy_id,p.group_id FROM public.team_fan_group_comments c JOIN private.fan_group_scoped_post_map p ON p.legacy_id=c.post_id;
-- A legacy report with a conflicting team/post association is not mapped.
INSERT INTO private.fan_group_scoped_report_map
SELECT r.id,p.legacy_id,p.group_id FROM public.team_fan_group_reports r
JOIN private.fan_group_scoped_post_map p ON p.legacy_id=r.post_id
JOIN private.fan_group_scoped_identity i ON i.id=p.group_id AND i.legacy_team_id=r.team_id;
INSERT INTO private.fan_group_scoped_request_map
SELECT r.id,i.id FROM public.team_fan_group_join_requests r JOIN private.fan_group_scoped_identity i ON i.legacy_team_id=r.team_id WHERE i.migration_state='mapped';
INSERT INTO private.fan_group_scoped_moderator_review
SELECT m.id,i.id FROM public.team_fan_group_moderators m JOIN private.fan_group_scoped_identity i ON i.legacy_team_id=m.team_id WHERE i.migration_state='mapped';

-- Coverage: every source row is either mapped or held, with the reason
-- computed from the actual parent identity; no deletion or reassignment.
CREATE VIEW private.fan_group_content_migration_coverage WITH (security_invoker=true) AS
 SELECT 'posts' AS kind,p.id AS legacy_id,m.group_id,CASE WHEN m.legacy_id IS NOT NULL THEN 'mapped' ELSE 'held_group' END AS disposition
 FROM public.team_fan_group_posts p LEFT JOIN private.fan_group_scoped_post_map m ON m.legacy_id=p.id
 UNION ALL SELECT 'comments',c.id,m.group_id,CASE WHEN m.legacy_id IS NOT NULL THEN 'mapped' ELSE 'held_group' END
 FROM public.team_fan_group_comments c LEFT JOIN private.fan_group_scoped_comment_map m ON m.legacy_id=c.id
 UNION ALL SELECT 'reports',r.id,m.group_id,CASE WHEN m.legacy_id IS NOT NULL THEN 'mapped' WHEN p.team_id IS DISTINCT FROM r.team_id THEN 'held_scope_mismatch' ELSE 'held_group' END
 FROM public.team_fan_group_reports r LEFT JOIN private.fan_group_scoped_report_map m ON m.legacy_id=r.id LEFT JOIN public.team_fan_group_posts p ON p.id=r.post_id
 UNION ALL SELECT 'requests',r.id,m.group_id,CASE WHEN m.legacy_id IS NOT NULL THEN 'mapped' ELSE 'held_group' END
 FROM public.team_fan_group_join_requests r LEFT JOIN private.fan_group_scoped_request_map m ON m.legacy_id=r.id
 UNION ALL SELECT 'moderators',r.id,m.group_id,CASE WHEN m.legacy_id IS NOT NULL THEN 'review_appointment' ELSE 'held_group' END
 FROM public.team_fan_group_moderators r LEFT JOIN private.fan_group_scoped_moderator_review m ON m.legacy_id=r.id;
REVOKE ALL ON private.fan_group_content_migration_coverage FROM PUBLIC,anon,authenticated,service_role;
DO $coverage$ BEGIN
 IF (SELECT count(*) FROM private.fan_group_content_migration_coverage) <>
 ((SELECT count(*) FROM public.team_fan_group_posts)+(SELECT count(*) FROM public.team_fan_group_comments)+(SELECT count(*) FROM public.team_fan_group_reports)+(SELECT count(*) FROM public.team_fan_group_join_requests)+(SELECT count(*) FROM public.team_fan_group_moderators))
 OR EXISTS(SELECT FROM private.fan_group_content_migration_coverage c JOIN private.fan_group_scoped_identity i ON i.id=c.group_id WHERE i.migration_state<>'mapped')
 THEN RAISE EXCEPTION 'Content mapping coverage mismatch'; END IF;
END $coverage$;
