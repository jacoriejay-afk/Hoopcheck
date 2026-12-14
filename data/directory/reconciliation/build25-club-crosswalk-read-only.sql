-- Run only on an authorized restored, production-shaped PostgreSQL snapshot.
-- Advisory evidence only, never identity clearance. No user/review/payment data returned.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '12s';
SET LOCAL lock_timeout = '2s';

WITH recorded(club, side, country_keys, labels, candidate_ids) AS (
  VALUES
    ('abb-ego-spor','mens',ARRAY['turkiye','turkey'],ARRAY['A.B.B. EGO Spor','ABB EGO Spor','Ankara Büyükşehir Belediyesi EGO Spor'],ARRAY['9923ee7d-33ac-4db7-b1fe-2f483be166a6','b79a5635-4531-4cc9-981d-103f9b61b9c2']::uuid[]),
    ('abejas-de-leon','mens',ARRAY['mexico'],ARRAY['Abejas de León','Abejas de Leon','Abejas Femenil','Abejas de León Femenil'],ARRAY['80161595-aad0-44fa-948d-c0255b172a05','acdf3d7f-4799-4beb-bc0e-2ab5136ed4be','f449af8c-97f1-49fb-adca-4c66d096d3d4']::uuid[]),
    ('abra-weavers','mens',ARRAY['philippines'],ARRAY['Abra Weavers','Abra Solid North Weavers'],ARRAY['6775b2bf-ba33-4244-9bdf-f3ffec7bd2ef']::uuid[]),
    ('achilleas-kaimakliou','mens',ARRAY['cyprus'],ARRAY['Achilleas Kaimakliou','Frederick Achilleas Kaimakliou','Αχιλλέας Καϊμακλίου'],ARRAY['0bc23aeb-847e-4f58-a6b3-78e4ea3f273f','0bd6444d-90b0-4a33-a290-76355f42ab73']::uuid[])
), directory AS (
    SELECT 'teams'::text AS relation, id, name, country, city, basketball_type::text AS side, league_id, league_name, active FROM public.teams
    UNION ALL
    SELECT 'womens_teams', id, name, country, city, 'womens', league_id, league_name, active FROM public.womens_teams
), normalized AS (
    SELECT d.*,
      regexp_replace(regexp_replace(lower(normalize(d.name,NFKD)), '[̀-ͯ]', '', 'g'), '[^[:alnum:]]+', '', 'g') AS name_key,
      regexp_replace(regexp_replace(lower(normalize(d.country,NFKD)), '[̀-ͯ]', '', 'g'), '[^[:alnum:]]+', '', 'g') AS country_key
    FROM directory d
), matches AS (
    SELECT r.club, d.relation, d.id, d.name, d.country, d.city, d.side, d.league_id, d.league_name, d.active,
      CASE WHEN d.id = ANY(r.candidate_ids) THEN 'historical_uuid'
           WHEN d.side IS DISTINCT FROM r.side THEN 'separate_side_name_match'
           ELSE 'name_candidate_only' END AS match_reason,
      coalesce(d.side = r.side AND d.country_key = ANY(r.country_keys),false) AS expected_side_and_country
    FROM recorded r JOIN normalized d ON d.id = ANY(r.candidate_ids)
      OR (d.country_key = ANY(r.country_keys) AND EXISTS(
            SELECT FROM unnest(r.labels) AS label(value)
            WHERE d.name_key = regexp_replace(regexp_replace(lower(normalize(label.value,NFKD)), '[̀-ͯ]', '', 'g'), '[^[:alnum:]]+', '', 'g')
         ))
), missing AS (
    SELECT r.club, candidate.id
    FROM recorded r CROSS JOIN LATERAL unnest(r.candidate_ids) AS candidate(id)
    WHERE NOT EXISTS (SELECT FROM normalized d WHERE d.id = candidate.id)
)
SELECT *, 'hold_review_only'::text AS disposition FROM matches
UNION ALL
SELECT club, null, id, null, null, null, null, null, null, null, 'historical_uuid_not_found', false, 'hold_review_only' FROM missing
ORDER BY club, match_reason, relation, id;

-- Get FK origin columns/constraints including composite keys, unique constraints
-- and cascading deletes. No row values are exposed. Look for unkeyed/JSON references
-- (including billing/payment metadata) in a separately approved schema/repository audit.
SELECT k.confrelid::regclass AS club_relation, k.conrelid::regclass AS referencing_relation,
       k.conname AS foreign_key, pg_get_constraintdef(k.oid) AS definition,
       (SELECT array_agg(pg_get_indexdef(ix.indexrelid) ORDER BY ix.indexrelid)
        FROM pg_index ix WHERE ix.indrelid=k.conrelid AND ix.indisunique) AS collision_indexes
FROM pg_constraint k
WHERE k.contype='f' AND k.confrelid IN ('public.teams'::regclass,'public.womens_teams'::regclass)
ORDER BY 1,2,3;

SELECT table_schema, table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema IN ('public','private')
  AND (column_name ~* '(^|_)(team|club)(_|$)' OR
       (table_name ~* 'billing|payment|roster|membership|review|season|history|ownership|provider' AND data_type IN ('json','jsonb','ARRAY')))
ORDER BY 1,2,3;
ROLLBACK;
