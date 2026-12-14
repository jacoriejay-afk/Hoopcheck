-- REVIEW ONLY: restores the exact legacy unaudited update boundary.
-- Use only with explicit operator authorization; see rollout order in docs.
begin;
set local lock_timeout = '3s';

do $$
begin
  if current_user <> 'postgres'
     or not exists (select 1 from pg_catalog.pg_class where oid='public.review_reports'::regclass and relrowsecurity and relowner='postgres'::pg_catalog.regrole)
     or pg_catalog.has_column_privilege('authenticated','public.review_reports','status','UPDATE')
     or exists (select 1 from pg_catalog.pg_policy where polrelid='public.review_reports'::regclass and polname='reports_admin_update')
  then raise exception 'Review-report rollback precondition differs from approved baseline.';
  end if;
end
$$;

grant update on table public.review_reports to authenticated;
create policy reports_admin_update on public.review_reports
  as permissive for update to authenticated
  using (private.is_admin_or_moderator())
  with check (private.is_admin_or_moderator());

commit;
