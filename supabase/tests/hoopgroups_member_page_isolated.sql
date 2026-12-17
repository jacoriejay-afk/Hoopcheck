-- Supplemental disposable-only fixture, following private access tests.
\ir ../candidates/hoopgroups_member_page_review_only.sql
INSERT INTO auth.users(id) SELECT ('50000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid FROM generate_series(1,151) i;
INSERT INTO public.profiles SELECT id,CASE WHEN id='50000000-0000-4000-8000-000000000151' THEN 'last member needle' ELSE 'Fixture roster member' END,CASE WHEN id='50000000-0000-4000-8000-000000000150' THEN 'private' ELSE 'public' END FROM auth.users WHERE id::text LIKE '50000000%';
INSERT INTO public.hoop_group_members(space_id,user_id) SELECT '20000000-0000-4000-8000-000000000002',id FROM auth.users WHERE id::text LIKE '50000000%';
SET fixture.active='yes';SET fixture.mfa='yes';SET ROLE authenticated;SET request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
DO $f$ DECLARE p jsonb; after_id uuid; n integer:=0; steps integer:=0; BEGIN
 LOOP
 p:=public.hoop_group_member_page('20000000-0000-4000-8000-000000000002',after_id);
 n:=n+jsonb_array_length(p->'rows');steps:=steps+1;
 EXIT WHEN NOT(p->>'has_more')::boolean;
 after_id:=(p->'rows'->49->>'user_id')::uuid;
 IF steps>5 THEN RAISE EXCEPTION 'roster loop'; END IF;
 END LOOP;
 IF n<>152 OR steps<>4 THEN RAISE EXCEPTION 'roster truncated: %',n; END IF;
 IF jsonb_array_length(public.hoop_group_member_page('20000000-0000-4000-8000-000000000002',NULL,'needle')->'rows')<>1 THEN RAISE EXCEPTION 'roster search incomplete'; END IF;
 IF jsonb_array_length(public.hoop_group_member_page('20000000-0000-4000-8000-000000000002',NULL,'HoopCheck member')->'rows')<>1 THEN RAISE EXCEPTION 'private label not respected'; END IF;
 PERFORM set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',false);
 BEGIN PERFORM public.hoop_group_member_page('20000000-0000-4000-8000-000000000002'); RAISE EXCEPTION 'member saw owner roster'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.active','no',false);
 BEGIN PERFORM public.hoop_group_member_page('20000000-0000-4000-8000-000000000002'); RAISE EXCEPTION 'revoked roster'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $f$;
RESET ROLE;
SELECT 'PASS owner-only roster search and pagination beyond 100 members';

\ir ../migrations/20261217082010_hoopgroups_member_directory_privacy.sql
INSERT INTO public.user_blocks(blocker_id,blocked_id)
VALUES ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001');
INSERT INTO public.hoop_group_blocks(blocker_id,blocked_id)
VALUES ('50000000-0000-4000-8000-000000000151','10000000-0000-4000-8000-000000000001');
SET fixture.active='yes';SET fixture.mfa='yes';SET ROLE authenticated;SET request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
DO $f$
DECLARE space uuid:='20000000-0000-4000-8000-000000000002'; page jsonb; after_id uuid; total integer:=0; pages integer:=0;
BEGIN
 LOOP
  page:=public.hoop_group_member_page(space,after_id);
  IF EXISTS (SELECT FROM jsonb_array_elements(page->'rows') m WHERE m->>'user_id' IN ('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000151'))
    THEN RAISE EXCEPTION 'Blocked actor became visible in the paginated member directory'; END IF;
  total:=total+jsonb_array_length(page->'rows'); pages:=pages+1;
  EXIT WHEN NOT(page->>'has_more')::boolean;
  after_id:=(page->'rows'->49->>'user_id')::uuid;
  IF pages>5 THEN RAISE EXCEPTION 'Unexpected cursor loop'; END IF;
 END LOOP;
 IF total<>150 OR pages<>3 THEN RAISE EXCEPTION 'Blocked accounts affected roster page counts: %, %',total,pages; END IF;
 IF jsonb_array_length(public.hoop_group_member_page(space,NULL,'needle')->'rows')<>0
   THEN RAISE EXCEPTION 'Blocked reverse group actor appeared in search'; END IF;
 IF EXISTS (SELECT FROM jsonb_array_elements(public.hoop_group_access_snapshot(space)->'members') m WHERE m->>'user_id'='50000000-0000-4000-8000-000000000001')
   THEN RAISE EXCEPTION 'Blocked account appeared in the older owner snapshot'; END IF;
END $f$;
RESET ROLE;
DELETE FROM public.user_blocks WHERE blocker_id='10000000-0000-4000-8000-000000000001' AND blocked_id='50000000-0000-4000-8000-000000000001';
DELETE FROM public.hoop_group_blocks WHERE blocker_id='50000000-0000-4000-8000-000000000151' AND blocked_id='10000000-0000-4000-8000-000000000001';
SELECT 'PASS blocked actors omitted before member search, counting, pagination and the legacy snapshot';
