-- REVIEW ONLY: apply in a disposable, current-schema rehearsal, never directly to production.
-- Preserve existing function owners, ACLs, authorization and validation logic.
-- This candidate must follow the existing Google onboarding and, where installed,
-- the final Apple authorization-vault signup gate. Existing migration files are untouched.
DO $language_patch$
DECLARE
  target regprocedure;
  definition text;
  needle text;
  replacement text;
  updated text;
  locale_expression constant text := $expr$CASE WHEN metadata->>'preferred_language' = ANY(ARRAY['en','es','fr','de','tr','pt','it','el','ar','ru','az','pl','zh','ja','sr','fi','he','lt','uk']::text[]) THEN metadata->>'preferred_language' ELSE 'en' END$expr$;
BEGIN
  target := 'private.create_signup_profile(uuid,text,jsonb)'::regprocedure;
  definition := pg_get_functiondef(target);
  IF position('preferred_language' in definition) <> 0 THEN
    RAISE EXCEPTION 'Unexpected signup profile definition; reconcile language candidate before applying';
  END IF;
  needle := 'terms_accepted_at, terms_version, birthdate, gender, basketball_type)';
  replacement := 'terms_accepted_at, terms_version, birthdate, gender, basketball_type, preferred_language)';
  updated := replace(definition, needle, replacement);
  IF length(definition)-length(replace(definition,needle,'')) <> length(needle) THEN
    RAISE EXCEPTION 'Unexpected signup profile column list';
  END IF;
  needle := 'THEN ''womens'' ELSE ''mens'' END);';
  IF length(updated)-length(replace(updated,needle,'')) <> length(needle) THEN
    RAISE EXCEPTION 'Unexpected signup profile value list';
  END IF;
  updated := replace(updated,needle,'THEN ''womens'' ELSE ''mens'' END, ' || locale_expression || ');');
  EXECUTE updated;

  FOR target IN SELECT unnest(ARRAY[
    'private.complete_google_signup(jsonb)'::regprocedure,
    to_regprocedure('private.complete_apple_signup(jsonb)')
  ]) LOOP
    IF target IS NULL THEN CONTINUE; END IF;
    definition := pg_get_functiondef(target);
    IF position('preferred_language' in definition) <> 0 THEN
      RAISE EXCEPTION 'Unexpected OAuth signup definition for %; reconcile before applying', target;
    END IF;
    needle := '''terms_version'', signup->>''terms_version''';
    IF length(definition)-length(replace(definition,needle,'')) <> length(needle) THEN
      RAISE EXCEPTION 'Unexpected OAuth metadata allowlist for %', target;
    END IF;
    replacement := needle || $expr$,
    'preferred_language', CASE WHEN signup->>'preferred_language' = ANY(ARRAY['en','es','fr','de','tr','pt','it','el','ar','ru','az','pl','zh','ja','sr','fi','he','lt','uk']::text[]) THEN signup->>'preferred_language' ELSE 'en' END$expr$;
    EXECUTE replace(definition,needle,replacement);
  END LOOP;
END
$language_patch$;
