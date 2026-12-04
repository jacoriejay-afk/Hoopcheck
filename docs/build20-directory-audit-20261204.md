# Build 20 Directory Quality Audit — 2026-12-04 (Workstream 7, Item A)

## Verdict

**STRICT FAIL.** The branch audit tool (`scripts/audit-directory-quality.mjs --strict`)
exited 1 against the freshest production catalog. The active canonical directory is
usable, but 748 of 2404 active teams (31%) have no league link, the women's catalog is
split across two near-disjoint tables, 19 reviewed competitions are entirely absent,
7 reviewed rosters disagree with the directory, and logos are effectively absent
(144 of 144 leagues, 2388 of 2404 teams). No wrong-side (men/women) affiliation was
found: `wrongSidePrimary`, `unavailablePrimary`, `wrongSideMemberships`,
`invalidSideMemberships`, `invalidTeamSides` and `invalidLeagueSides` are all 0.

One mechanical, reversible fix is staged as a review-only candidate (see below).
Everything else needs owner-supplied licensed data or manual identity resolution;
no roster, season, logo or merge was inferred.

## Method and source

- Production schema dumped 2026-12-04 15:41 UTC and production data dumped 2026-12-04
  16:03–16:08 UTC via `supabase db dump --remote ucbdceaieyenljcwlhnj` (read-only).
  The CLI default dump is DDL-only and excludes Supabase-managed schemas; data was
extracted as multi-line INSERT statements.
- Restored into the disposable container `hc-b20-pm-rehearsal`, database
  `hoopcheck_pm_actual` (pinned image `supabase/postgres:17.12.0.004`). The schema
  restore reported 267 errors, all for objects the CLI dump excludes (auth, extensions,
  vault schemas; `supabase_realtime` publication; roles); 141 public tables restored.
- The directory load needed its FK parent: `leagues.source_id` / `teams.source_id`
  reference `public.directory_sources` (5 rows), which was dumped and loaded first.
  An early extraction truncated the `directory_sources` INSERT because a semicolon
  inside a license-notes value tripped the line filter; it was re-extracted with a
  line-end terminator and loads cleanly (0 errors).
- Snapshot fed to the tool: active canonical scope only — active leagues, active
  teams, active memberships — built from the restored production rows. The tool never
  connects to a database; it reads the snapshot JSON.
- Tool: `node scripts/audit-directory-quality.mjs <snapshot> --strict`, which
  transpiles `lib/owner/directory-quality.ts` (including its hardcoded verified
  rosters, cited to federation sources, verified 2026-11-28) and compares the
  snapshot against them. Exit code 1 = strict failure. Evidence files are under
  `$HOME/recon/stage2/` (snapshot, audit JSON, counts, detail, the 38-row list).

## Snapshot counts (production, active scope)

| Table | Total | Active | Notes |
| --- | ---: | ---: | --- |
| leagues | 150 | 144 | 132 mens, 12 womens |
| teams | 2561 | 2404 | 1771 mens, 633 womens |
| team_league_memberships | 313 | 247 | 0 womens teams hold an active membership |
| womens_leagues (separate catalog) | 44 | 43 | 0 id-overlap with leagues; 2 name-overlaps |
| directory_sources | 5 | 5 | Sportradar Global Basketball + 4 others |
| countries represented | 95 | — | |

## Defect classes (audit tool, active scope)

| Class | Count | Meaning |
| --- | ---: | --- |
| unlinked teams (no `league_id`) | 748 | 316 mens, 422 womens; 31% of active teams |
| — of which with a current membership | 10 | linked only via the memberships table |
| — of which in a reviewed roster | 77 | expected in a verified competition but unlinked |
| — of which share a name with a linked team | 154 | ambiguous: a same-named team is linked |
| — of which match a reviewed alias | 28 | alias of a reviewed club, still unlinked |
| unavailableMemberships | 38 | active memberships whose team is inactive; 0 point at a missing team_id, 0 at an unavailable league |
| duplicateTeamGroups | 321 | audit count; SQL by (name, country, side): 293 groups, 622 rows |
| duplicateLeagueGroups | 2 | audit count; SQL by (name, country): 1 group, 2 rows |
| missingSeason (leagues) | 15 | active leagues with no season |
| missingLeagueLogos | 144 | every active league |
| missingTeamLogos | 2388 | 99.3% of active teams |
| invalidLogoURLs | 0 | no malformed logo URL present |
| countryAliasWarnings | 4 | Bosnia & Herzegovina, Chinese Taipei, Czech Republic, Mexico City |
| duplicateMembershipRows | 0 | no duplicate (team, league) membership rows |
| wrongSidePrimary / unavailablePrimary | 0 / 0 | no team whose primary league is wrong-side or missing |
| wrongSideMemberships / invalidSideMemberships | 0 / 0 | no wrong-side or invalid-side membership |
| invalidTeamSides / invalidLeagueSides | 0 / 0 | no invalid basketball_type values |
| verifiedLeagueCount / provisionalLeagueCount | 14 / 1 | leagues with a verified / provisional roster |
| unverifiedLeagueSeasons | 130 | of 144 active leagues, only 14 have a verified season |
| missingReviewedCompetitions | 19 | reviewed competitions entirely absent (15 womens, 4 mens) |
| rosterDiscrepancies | 7 | reviewed rosters that disagree with the directory |

### Example IDs (max 10 per class)

Unlinked teams: `000b0eb8-4d6b-4a9f-b9c8-2067c7a2c155` Niš MaxBet (Serbia, mens);
`00569c78-42e1-4640-9eda-74e475e2f6d0` Treviglio Brianza Basket (Italy, mens);
`00a6c15b-ee96-4275-883f-50b793f631ec` Rilski Sportist Women (Bulgaria, womens);
`00cf23b8-0dcf-4b9e-8acc-538e499d6aba` Enisey (Russia, mens);
`00f94301-a990-4155-beaf-597f714468b5` Partizani Tirana Women (Albania, womens);
`0112d9c3-3d9c-47a1-8d21-7e720c6c1926` KK Živinice (Bosnia and Herzegovina, mens);
`01e749c6-b093-4253-ba87-0af9c3dbd666` Trefl Sopot (Poland, mens);
`020961bf-cff5-41fa-be03-6332d4ee9a99` CS Rapid Bucuresti (Romania, womens);
`02694a81-3015-4176-adea-c43ce5805a6e` Kolubara (Serbia, mens);
`028b6fa4-ffc6-4900-bf4b-831065edccf8` Vitória SC (Portugal, mens).

Unavailable memberships (membership id | team id | league id | season):
`9693ad60-3fa3-4229-aed5-9bd1e31b057e` | `cc7deb5e-2d22-405a-a456-c37931b5ba0d` |
`328270e9-dc29-4a32-a674-7810cbfa35e` | 2026-27;
`0084b330-e74e-453b-86b8-7e8d73e7630` | `11784300-78d5-4fdc-a29d-711aa91532f2` |
`8d6bf95b-7d57-44d4-a8ae-eb6541130c0c` | 2026-27;
`036b8ab3-1efb-4846-84a3-f3ccb1dbf38a` | `1185c8d6-9329-4583-809a-2ab89466f857` |
`8d6bf95b-7d57-44d4-a8ae-eb6541130c0c` | 2026-27;
`3164943-87f6-41be-9a9a-ada17f0827ca` | `17d5525c-03d3-4bad-9649-ebdeb4b7c557` |
`8d6bf95b-7d57-44d4-a8ae-eb6541130c0c` | 2026-27;
`4354129d-dc44-48cd-835b-65035e2d2a7c` | `1be2cc56-2064-4fca-a7da-40b25c585648` |
`8d6bf95b-7d57-44d4-a8ae-eb6541130c0c` | 2026-27. (Full 38-row list: `$HOME/recon/stage2/unavailable-memberships-38.txt`.)

Duplicate leagues: two active rows named "cibacopa" (Mexico):
`74b30a42-6757-4985-b0d0-7be7285442a7`, `1432ef58-2da4-4ff7-95ca-ae3de24412df`.

Duplicate team-name groups (largest): Baxi Ferrol (Spain, womens) ×4;
Impulso 360 Estepona (Spain, womens) ×4; Saarlouis Royals (Germany, womens) ×4;
Alba Berlin (Germany, womens) ×3; Astros de Jalisco (Mexico, mens) ×3.

Leagues with no season (10 of 15): `31cad88f-6136-48bf-95ed-99529ae14d8`
Basketbol Süper Ligi (Türkiye, mens); `64b7a6b9-e245-406f-92ee-4cdb0be58d80` BBL
(United Kingdom, mens); `a9f33696-b431-4e6d-ad3d-0d4df59217d8` Betclic Elite
(France, mens); `762c2863-d69c-489b-97ee-539fcbee252d` Elite League (Greece, mens);
`a986e6e9-ee07-4aa2-85b5-79e5465da7b2` LEB Oro (Spain, mens);
`07ec4919-0d31-437a-9ab5-7f8ba1c42bf6` Liga ACB (Spain, mens);
`4b322f95-1d26-432e-85d9-e125d0303c62` LNB Pro A (France, mens);
`ae3f1f15-c81a-4cf1-893a-6c854aab9b94` Nationale 1 (France, mens);
`439bfe39-93c3-47dd-a146-96b6d7aa1e7` NM1 (France, mens);
`e4313973-698c-4bc5-b8ff-9a6bb0c8e407` Premier League (Kosovo, mens).

## Roster discrepancies (7 reviewed competitions)

| League | Country | Side | Season | Expected | Actual | Missing | Unexpected | Ambiguous |
| --- | --- | --- | --- | ---: | ---: | --- | --- | ---: |
| Armenian Basketball League A | Armenia | mens | 2026-27 | 10 | 10 | BKMA | BK Erebuni | — |
| Azerbaijan Basketball League | Azerbaijan | mens | 2026-27 | 8 | 9 | — | Sheki BK | — |
| Premier League | Belarus | mens | 2026-27 | 14 | 3 | 12 incl. Borisfen Mogilev, Rubon Vitebsk, GOCOR-Soj Gomel, Grodno-93 GrSU | BC Barys | — |
| Superleague | Georgia | mens | 2026-27 | 11 | 16 | BC Orbi | Tkibuli Olympic, Cactus Tbilisi, BC Vera Tbilisi, Mega Tbilisi, BC Olimpi, Dinamo Tbilisi | — |
| Kosovo Superleague | Kosovo | mens | 2026-27 | 8 | 8 | KB Bora, KB Rahoveci 029 | KB Rahoveci, KB Borea | — |
| Liga Endesa | Spain | mens | 2026-27 | 18 | 16 | Hiopos Lleida, Kosner Baskonia, Leyma Coruña, Recoletas Salud Burgos, Valencia Basket, MoraBanc Andorra | Dreamland Gran Canaria, MoraBanc Andorra, Real Betis Baloncesto | Bàsquet Manresa |
| Primera FEB | Spain | mens | 2026-27 | 18 | 25 | Bueno Arenas Albacete, Caja Rural CB Zamora, Insolac Caja 87, Inveready Gipuzkoa, Lucentum Alicante, Gran Canaria CB, Súper Agropal Palencia | 14 incl. Melilla Ciudad del Deporte, Zamora Enamora, Iberojet Palencia, Gipuzkoa Basket, HLA Alicante | — |

## Reviewed competitions entirely absent (19)

Bónus deild karla (Iceland, mens, 2026-27, 12); Bónus deild kvenna (Iceland,
womens, 2026-27, 10); Liga Betclic Feminina (Portugal, womens, 2026-27, 12);
Segunda FEB (Spain, mens, 2026-27, 28); Serie B Nazionale (Italy, mens, 2026-27,
36); Women's National Basketball Association (WNBA) (United States, womens, 2026,
15); Brazilian LBF (Brazil, womens, 2026, 10); Basket Liga Kobiet (Poland, womens,
2026-27, 13); Argentina Women's Basketball League (Argentina, womens, 2026-27,
20); Liga Nacional Femenina (Chile) (Chile, womens, 2026, 8); LNBP Femenil
(Mexico, womens, 2026, 8); Liga Națională de Baschet Feminin (Romania, womens,
2026-27, 10); Prva ženska liga Srbije (Serbia, womens, 2026-27, 12); W League
Premier (Japan, womens, 2026-27, 8); W League Future (Japan, womens, 2026-27, 7);
A1 Liga BiH (Bosnia and Herzegovina, mens, 2026-27, 13); Druga ženska liga
Srbije (Serbia, womens, 2026-27, 9); Polish First League Women (Poland, womens,
2026-27, 13); Polish Second League Men (Poland, mens, 2026-27, 64).

## Women's catalog parity

The women's directory is split across two near-disjoint catalogs:

- 41 of 43 active `womens_leagues` rows have no matching row in the canonical
  `leagues` table (same name + country, side womens); 10 of 12 active canonical
  womens leagues have no matching row in `womens_leagues`.
- 0 active womens teams hold an active `team_league_memberships` row. Women's
  teams link to leagues only through the direct `teams.league_id` column (211
  teams); 422 of 633 active womens teams (67%) are fully unlinked, versus 316 of
  1771 active mens teams (18%).
- 15 of the 19 entirely-absent reviewed competitions are women's competitions,
  including the WNBA, Brazil LBF, and the Iceland, Portugal, Poland, Romania,
  Serbia, Argentina, Chile, Mexico and Japan women's leagues.

## Fix candidate staged

`supabase/candidates/directory_inactive_team_memberships_forward_review_only.sql`
(REVIEW ONLY, NOT APPLIED, requires separate owner authorization): deactivates
exactly the 38 active memberships that reference inactive teams. It deletes
nothing, creates nothing, and changes no team or league row. The file carries the
reference counts, a pre-condition guard (refuses to run unless exactly 38 such
memberships still exist at apply time), a post-condition (exactly 38 rows updated),
and the exact rollback (set `active = true` for the same 38 membership ids).
Validated in the disposable rehearsal database inside a rolled-back transaction:
after applying, the count of active memberships referencing inactive teams went
38 → 0, then ROLLBACK restored the rehearsal data.

## Not staged, and why

- 748 unlinked teams: linking requires licensed rosters; the audit names candidate
  matches for 269 of them (10 with a current membership, 77 in a reviewed roster,
  154 sharing a name with a linked team, 28 matching a reviewed alias) but none is
  a proven link. No inferred rosters.
- 321 duplicate team-name groups / 622 rows and the 2 duplicate "cibacopa" league
  rows: merging requires identity resolution (which row is canonical, which
  external_id survives). Manual review only.
- 15 leagues with no season: seasons must come from a licensed source, not
  assumption — even where the season looks obvious (for example Liga ACB is the
  same competition as the reviewed Liga Endesa 2026-27; the alias was not asserted).
- 144 leagues / 2388 teams with no logo: logo URLs must come from the source.
- 19 absent reviewed competitions and 7 roster discrepancies: adding or correcting
  clubs requires the licensed authoritative rosters the audit cites; the audit
  reports the gaps but does not insert data.
- Women's catalog split: reconciling `womens_leagues` into the canonical `leagues`
  table is a catalog-merge decision for the owner, not a data fix.

## What this audit does not certify

Per the tool's scope note: remote logo health, licenses, sync status and
unverified seasons are not certified by this offline check. An unavailable
membership reference means the reference is absent from this snapshot, not proven
orphaned in the database (here the 38 were confirmed against the restored
production rows: all 38 teams exist but are inactive). Inactive rows (6 leagues,
157 teams, 66 memberships, 1 womens_leagues row) were outside the audited scope.
