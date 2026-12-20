-- The original signup lock predates editable self-reported player positions.
-- Keep the username and professional-years locks; other verification and
-- affiliation triggers, the PG/SG/SF/PF/C constraint and RLS remain unchanged.
DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_proc p ON p.oid=t.tgfoid
    WHERE t.tgrelid='public.profiles'::regclass
      AND t.tgname='profiles_lock_player_identity_fields'
      AND t.tgenabled='O'
      AND p.proname='lock_player_identity_fields'
      AND p.prosrc LIKE '%new.position is distinct from old.position or new.years_pro is distinct from old.years_pro%'
  ) THEN
    RAISE EXCEPTION 'Unexpected profile identity trigger baseline; stop and inspect';
  END IF;
END
$guard$;
CREATE OR REPLACE FUNCTION public.lock_player_identity_fields()
RETURNS trigger LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$begin
  if tg_op = 'UPDATE' then
    if old.username is not null and new.username is distinct from old.username then
      raise exception 'Username is locked after account creation';
    end if;
    if old.account_type = 'player' and new.years_pro is distinct from old.years_pro then
      raise exception 'Professional years are locked after account creation';
    end if;
  end if;
  return new;
end;$function$;
