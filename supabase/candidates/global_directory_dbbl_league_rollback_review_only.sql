-- REVIEW ONLY: removes exclusively the newly inserted league, before any teams or usage exist.
-- After dependent data exists, use an approved corrective plan, not this rollback.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $rollback$
declare
  dbbl_id constant uuid := 'b9f5e4db-dc9b-4be7-81aa-dad23186c932';
  dependent record;
  affected boolean;
begin
  if current_setting('hoopcheck.approved_dbbl_league_database', true) is distinct from current_database()
     or current_setting('hoopcheck.approved_dbbl_league_action', true) is distinct from 'rollback' then
    raise exception 'DBBL rollback requires reviewed, target-bound authorization';
  end if;
  lock table public.womens_leagues in access exclusive mode;
  if not exists (select 1 from public.womens_leagues where id=dbbl_id
    and name='2. DBBL' and country='Germany' and level='Professional' and active) then
    raise exception 'DBBL league missing or changed; rollback held';
  end if;

  if not exists (select 1 from pg_constraint
    where contype='f' and conrelid='public.womens_teams'::regclass
      and confrelid='public.womens_leagues'::regclass) then
    raise exception 'Missing authoritative women team relation; rollback held';
  end if;

  -- Reject changed schemas rather than guess how a composite FK is represented.
  for dependent in
    select c.conrelid as relation, a.attname as column_name, c.confkey, c.conkey
    from pg_constraint c
    left join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
    where c.contype='f' and c.confrelid='public.womens_leagues'::regclass
    order by c.conrelid,c.conname
  loop
    if cardinality(dependent.conkey) <> 1 or cardinality(dependent.confkey) <> 1
       or dependent.column_name is null
       or not exists (select 1 from pg_attribute
                      where attrelid='public.womens_leagues'::regclass
                      and attnum=dependent.confkey[1] and attname='id') then
      raise exception 'Unknown DBBL league dependency; rollback held';
    end if;
    execute format('lock table %s in share mode',dependent.relation::regclass);
    execute format('select exists(select 1 from %s where %I=$1)',
      dependent.relation::regclass,dependent.column_name) into affected using dbbl_id;
    if affected then raise exception 'DBBL league is referenced; rollback held'; end if;
  end loop;

  -- The mirrored generic team field has no FK to womens_leagues.
  lock table public.teams in share mode;
  if exists(select 1 from public.teams where basketball_type='womens'
    and (league_id=dbbl_id OR (country='Germany' and lower(btrim(league_name))='2. dbbl'))) then
    raise exception 'DBBL league has a generic team mirror or linked label; rollback held';
  end if;
  delete from public.womens_leagues where id=dbbl_id;
end $rollback$;
commit;
