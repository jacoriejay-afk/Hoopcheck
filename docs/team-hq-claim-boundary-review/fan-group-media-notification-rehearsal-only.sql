-- Review-only extension inside the isolated group identity transaction.
-- No object copies, signing grants, notification delivery, or production DDL.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_post_map') IS NULL
 THEN RAISE EXCEPTION 'Only isolated media/notification rehearsal is permitted'; END IF;
END $guard$;
-- New media namespace binds directory, independent group, author and post.
-- A legacy reference is not evidence that the corresponding object exists.
CREATE TABLE private.fan_group_scoped_media_plan(
 post_id uuid PRIMARY KEY,
 group_id uuid NOT NULL,
 legacy_path text NOT NULL,
 proposed_path text UNIQUE,
 disposition text NOT NULL CHECK(disposition IN ('verify_object','held_invalid_reference')),
 FOREIGN KEY(post_id,group_id) REFERENCES private.fan_group_scoped_post_map(legacy_id,group_id) ON DELETE CASCADE,
 CHECK((disposition='verify_object')=(proposed_path IS NOT NULL))
);
INSERT INTO private.fan_group_scoped_media_plan(post_id,group_id,legacy_path,proposed_path,disposition)
SELECT p.id,m.group_id,p.image_url,
 CASE WHEN safe.ok THEN (CASE WHEN i.men_team_id IS NOT NULL THEN 'men' ELSE 'women' END)||'/'||m.group_id||'/'||p.author_id||'/'||p.id||'.'||lower(split_part(p.image_url,'.',2)) END,
 CASE WHEN safe.ok THEN 'verify_object' ELSE 'held_invalid_reference' END
FROM public.team_fan_group_posts p JOIN private.fan_group_scoped_post_map m ON m.legacy_id=p.id
JOIN private.fan_group_scoped_identity i ON i.id=m.group_id
CROSS JOIN LATERAL (SELECT p.author_id IS NOT NULL
 AND p.image_url ~ ('^'||p.team_id||'/'||p.author_id||'/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.](jpg|jpeg|png|webp)$') AS ok) safe
WHERE p.image_url IS NOT NULL;

-- Existing alerts stay in their original table and are never redelivered.
-- Group-related alert types only; normal team/HoopGroups alerts unaffected.
CREATE TABLE private.fan_group_scoped_notification_plan(
 legacy_id uuid PRIMARY KEY REFERENCES public.notifications(id) ON DELETE CASCADE,
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE
);
INSERT INTO private.fan_group_scoped_notification_plan
SELECT n.id,i.id FROM public.notifications n
JOIN private.fan_group_scoped_identity i ON i.legacy_team_id=n.target_id
WHERE n.target_type='team' AND n.notification_type IN ('group_request','group_approved','group_report') AND i.migration_state='mapped';

-- Private coverage views make held rows explicit without copying alert bodies.
CREATE VIEW private.fan_group_media_migration_coverage WITH(security_invoker=true) AS
 SELECT p.id AS post_id,m.group_id,coalesce(m.disposition,'held_group') AS disposition
 FROM public.team_fan_group_posts p LEFT JOIN private.fan_group_scoped_media_plan m ON m.post_id=p.id
 WHERE p.image_url IS NOT NULL;
CREATE VIEW private.fan_group_notification_migration_coverage WITH(security_invoker=true) AS
 SELECT n.id AS legacy_id,m.group_id,CASE WHEN m.legacy_id IS NOT NULL THEN 'mapped_history' ELSE 'held_group' END AS disposition
 FROM public.notifications n LEFT JOIN private.fan_group_scoped_notification_plan m ON m.legacy_id=n.id
 WHERE n.target_type='team' AND n.notification_type IN ('group_request','group_approved','group_report');
DO $acl$ DECLARE rel text; BEGIN
 FOREACH rel IN ARRAY ARRAY['fan_group_scoped_media_plan','fan_group_scoped_notification_plan'] LOOP
 EXECUTE format('ALTER TABLE private.%I ENABLE ROW LEVEL SECURITY',rel);
 EXECUTE format('ALTER TABLE private.%I FORCE ROW LEVEL SECURITY',rel);
 EXECUTE format('REVOKE ALL ON private.%I FROM PUBLIC,anon,authenticated,service_role',rel);
 END LOOP;
END $acl$;
REVOKE ALL ON private.fan_group_media_migration_coverage,private.fan_group_notification_migration_coverage FROM PUBLIC,anon,authenticated,service_role;
DO $coverage$ BEGIN
 IF (SELECT count(*) FROM private.fan_group_media_migration_coverage)<>(SELECT count(*) FROM public.team_fan_group_posts WHERE image_url IS NOT NULL)
 OR (SELECT count(*) FROM private.fan_group_notification_migration_coverage)<>(SELECT count(*) FROM public.notifications WHERE target_type='team' AND notification_type IN ('group_request','group_approved','group_report'))
 OR EXISTS(SELECT FROM private.fan_group_scoped_media_plan m JOIN private.fan_group_scoped_identity i ON i.id=m.group_id WHERE i.migration_state<>'mapped')
 OR EXISTS(SELECT FROM private.fan_group_scoped_notification_plan n JOIN private.fan_group_scoped_identity i ON i.id=n.group_id WHERE i.migration_state<>'mapped')
 THEN RAISE EXCEPTION 'Media or alert coverage mismatch'; END IF;
END $coverage$;
