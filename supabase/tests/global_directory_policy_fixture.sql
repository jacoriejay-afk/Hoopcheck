-- Disposable policy-composition test only. Synthetic authorization inputs, not production implementations.
do $$ begin
 if current_database() <> 'hoopcheck_directory_acceptance' or current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Isolated fixture required'; end if;
end $$;
begin;
create role anon nologin;
create role authenticated nologin;
create role hoopcheck_market_executor nologin;
create schema hoopcheck_deletion_private;
create schema hoopcheck_security;
create schema hoopcheck_player_market;
create function hoopcheck_deletion_private.active_caller_session() returns boolean language sql stable as $$ select coalesce(current_setting('fixture.session',true),'')='on' $$;
create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$ select coalesce(current_setting('fixture.mfa',true),'')='on' $$;
create function hoopcheck_player_market.caller_session_ok() returns boolean language sql stable as $$ select coalesce(current_setting('fixture.session',true),'')='on' $$;
create function public.is_current_user_admin_or_moderator() returns boolean language sql stable as $$ select coalesce(current_setting('fixture.admin',true),'')='on' $$;
grant usage on schema public,hoopcheck_deletion_private,hoopcheck_security,hoopcheck_player_market to anon,authenticated,hoopcheck_market_executor;
alter table public.teams enable row level security;
grant select on public.teams to anon;
grant select,insert,update,delete on public.teams to authenticated;
alter table public.leagues enable row level security;
grant select on public.leagues to anon;
grant select,insert,update,delete on public.leagues to authenticated;
alter table public.womens_teams enable row level security;
grant select on public.womens_teams to anon;
grant select,insert,update,delete on public.womens_teams to authenticated;
alter table public.womens_leagues enable row level security;
grant select on public.womens_leagues to anon;
grant select,insert,update,delete on public.womens_leagues to authenticated;
create policy "hoopcheck_deletion_freeze" on public.leagues as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)) with check (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session));
create policy "hoopcheck_opted_in_mfa" on public.leagues as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)) with check (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied));
create policy "leagues_admin_delete" on public.leagues as PERMISSIVE for DELETE to "authenticated" using (is_current_user_admin_or_moderator());
create policy "leagues_admin_insert" on public.leagues as PERMISSIVE for INSERT to "authenticated" with check (is_current_user_admin_or_moderator());
create policy "leagues_admin_update" on public.leagues as PERMISSIVE for UPDATE to "authenticated" using (is_current_user_admin_or_moderator()) with check (is_current_user_admin_or_moderator());
create policy "leagues_public_read" on public.leagues as PERMISSIVE for SELECT to "anon","authenticated" using (true);
create policy "hoopcheck_deletion_freeze" on public.teams as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)) with check (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session));
create policy "hoopcheck_opted_in_mfa" on public.teams as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)) with check (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied));
create policy "pm_executor_team_read" on public.teams as PERMISSIVE for SELECT to "hoopcheck_market_executor" using ((hoopcheck_player_market.caller_session_ok() AND (active IS TRUE)));
create policy "teams_admin_delete" on public.teams as PERMISSIVE for DELETE to "authenticated" using (is_current_user_admin_or_moderator());
create policy "teams_admin_insert" on public.teams as PERMISSIVE for INSERT to "authenticated" with check (is_current_user_admin_or_moderator());
create policy "teams_admin_update" on public.teams as PERMISSIVE for UPDATE to "authenticated" using (is_current_user_admin_or_moderator()) with check (is_current_user_admin_or_moderator());
create policy "teams_public_read" on public.teams as PERMISSIVE for SELECT to "anon","authenticated" using (true);
create policy "hoopcheck_deletion_freeze" on public.womens_leagues as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)) with check (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session));
create policy "hoopcheck_opted_in_mfa" on public.womens_leagues as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)) with check (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied));
create policy "womens leagues public read" on public.womens_leagues as PERMISSIVE for SELECT to "anon","authenticated" using ((active = true));
create policy "hoopcheck_deletion_freeze" on public.womens_teams as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)) with check (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session));
create policy "hoopcheck_opted_in_mfa" on public.womens_teams as RESTRICTIVE for ALL to "authenticated" using (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)) with check (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied));
create policy "womens teams public read" on public.womens_teams as PERMISSIVE for SELECT to "anon","authenticated" using ((active = true));
insert into public.womens_leagues(name,country,active) values('Fixture inactive league','Fixture Country',false);
insert into public.womens_teams(name,country,active) values('Fixture inactive woman','Fixture Country',false);
set local role anon;
do $$ begin
 if not exists(select 1 from public.teams where name='Synthetic Existing Men') or not exists(select 1 from public.womens_teams where name='Synthetic Existing Women') or not exists(select 1 from public.leagues where name='Synthetic Men League') or not exists(select 1 from public.womens_leagues where name='Synthetic Women League') then raise exception 'Anon active read failed'; end if;
 if exists(select 1 from public.womens_teams where name='Fixture inactive woman') or exists(select 1 from public.womens_leagues where name='Fixture inactive league') then raise exception 'Inactive women records exposed'; end if;
 begin insert into public.teams(name) values('Forbidden anon'); raise exception 'Anon insert allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
set local fixture.session='on';
set local fixture.mfa='on';
set local fixture.admin='off';
do $$ declare n integer; begin
 if not exists(select 1 from public.teams where name='Synthetic Existing Men') or not exists(select 1 from public.womens_teams where name='Synthetic Existing Women') then raise exception 'Member read failed'; end if;
 begin insert into public.teams(name) values('Forbidden member'); raise exception 'Member insert allowed'; exception when insufficient_privilege then null; end;
 begin insert into public.womens_teams(name) values('Forbidden member woman'); raise exception 'Member women insert allowed'; exception when insufficient_privilege then null; end;
 update public.teams set name='Forbidden update' where name='Synthetic Existing Men'; get diagnostics n=row_count; if n<>0 then raise exception 'Member update allowed'; end if;
 delete from public.teams where name='Synthetic Existing Men'; get diagnostics n=row_count; if n<>0 then raise exception 'Member delete allowed'; end if;
end $$;
set local fixture.admin='on';
do $$ begin
 insert into public.teams(name,country) values('Fixture admin write','Fixture Country');
 if not exists(select 1 from public.teams where name='Fixture admin write') then raise exception 'Authorized admin write failed'; end if;
 begin insert into public.womens_teams(name) values('Forbidden women admin'); raise exception 'Women admin insert unexpectedly allowed'; exception when insufficient_privilege then null; end;
end $$;
set local fixture.mfa='off';
do $$ begin
 if exists(select 1 from public.teams) or exists(select 1 from public.womens_teams) then raise exception 'MFA restriction failed'; end if;
 begin insert into public.teams(name) values('Forbidden MFA'); raise exception 'MFA insert allowed'; exception when insufficient_privilege then null; end;
end $$;
set local fixture.mfa='on';
set local fixture.session='off';
do $$ begin
 if exists(select 1 from public.teams) or exists(select 1 from public.womens_teams) then raise exception 'Session restriction failed'; end if;
 begin insert into public.teams(name) values('Forbidden session'); raise exception 'Session insert allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo PASS: directory policy composition with synthetic authorization gates
