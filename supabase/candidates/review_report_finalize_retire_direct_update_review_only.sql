-- REVIEW ONLY. Apply last, after the additive RPC and server deployment have
-- both been approved and independently verified. Review docs before running.
begin;
set local lock_timeout = '3s';

do $$
declare
  reports regclass := 'public.review_reports'::regclass;
  rpc regprocedure := 'public.decide_review_report_with_audit(uuid,uuid,text)'::regprocedure;
  auth_oid oid := 'authenticated'::pg_catalog.regrole;
  legacy_policy pg_catalog.pg_policy%rowtype;
begin
  if current_user <> 'postgres'
     or not exists (select 1 from pg_catalog.pg_class c where c.oid=reports and c.relrowsecurity and c.relowner='postgres'::pg_catalog.regrole)
     or not exists (select 1 from pg_catalog.pg_proc f where f.oid=rpc and not f.prosecdef and f.prorettype='pg_catalog.text'::pg_catalog.regtype)
     or not pg_catalog.has_function_privilege('service_role',rpc,'EXECUTE')
     or pg_catalog.has_function_privilege('authenticated',rpc,'EXECUTE')
     or pg_catalog.has_function_privilege('anon',rpc,'EXECUTE')
     or not pg_catalog.has_table_privilege('service_role',reports,'UPDATE')
     or not pg_catalog.has_table_privilege('authenticated',reports,'INSERT')
     or not pg_catalog.has_table_privilege('authenticated',reports,'SELECT') then
    raise exception 'Review-report boundary differs from the approved baseline.';
  end if;

  select * into strict legacy_policy from pg_catalog.pg_policy p
    where p.polrelid=reports and p.polname='reports_admin_update';
  if legacy_policy.polcmd <> 'w' or not legacy_policy.polpermissive
     or legacy_policy.polroles <> array[auth_oid]
     or pg_catalog.pg_get_expr(legacy_policy.polqual, reports) is distinct from 'private.is_admin_or_moderator()'
     or pg_catalog.pg_get_expr(legacy_policy.polwithcheck, reports) is distinct from 'private.is_admin_or_moderator()'
     or (select count(*) from pg_catalog.pg_class c
         cross join lateral pg_catalog.aclexplode(c.relacl) a
         where c.oid=reports and a.grantee=auth_oid and a.privilege_type='UPDATE') <> 1
     or not exists (select 1 from pg_catalog.pg_class c
                    cross join lateral pg_catalog.aclexplode(c.relacl) a
                    where c.oid=reports and a.grantee=auth_oid and a.grantor='postgres'::pg_catalog.regrole and a.privilege_type='UPDATE' and not a.is_grantable)
     or exists (select 1 from pg_catalog.pg_attribute c
                cross join lateral pg_catalog.aclexplode(c.attacl) a
                where c.attrelid=reports and c.attnum>0 and a.grantee=auth_oid and a.privilege_type='UPDATE') then
    raise exception 'Legacy report policy or exact authenticated UPDATE grant changed; stop for review.';
  end if;
end
$$;

-- The live role has one table-wide UPDATE grant and no column UPDATE grants.
-- A column-only REVOKE could not remove status permission through that grant.
-- Remove only UPDATE from authenticated; let existing INSERT and SELECT work.
drop policy reports_admin_update on public.review_reports;
revoke update on table public.review_reports from authenticated;

do $$
begin
  if pg_catalog.has_column_privilege('authenticated','public.review_reports','status','UPDATE')
     or not pg_catalog.has_table_privilege('authenticated','public.review_reports','INSERT')
     or not pg_catalog.has_table_privilege('authenticated','public.review_reports','SELECT')
     or not pg_catalog.has_table_privilege('service_role','public.review_reports','UPDATE')
     or not exists (select 1 from pg_catalog.pg_class c where c.oid='public.review_reports'::regclass and c.relrowsecurity)
     or not exists (select 1 from pg_catalog.pg_policy p where p.polrelid='public.review_reports'::regclass and p.polname='reports_own_insert')
     or not exists (select 1 from pg_catalog.pg_policy p where p.polrelid='public.review_reports'::regclass and p.polname='reports_owner_or_admin_read') then
    raise exception 'Review report boundary post-check failed. Roll back everything.';
  end if;
end
$$;
commit;
