# BD-9 — Directory data-quality repair package: preparation outline

Date: Dec 10, 2026 (completion phase). Status: **preparation only.**
The repair itself is production work and stays gated (STOP order);
the measurements it must fix are production data and can only be
re-derived from a current full schema/data export.

## Baseline (Dec 4 snapshot — the numbers the repair must move)

- 748 teams unlinked to leagues
- 321 duplicate team groups
- 2,388 of 2,404 team logos missing
- 15 active leagues without a season window (blocks BD-4 derivation
  and BI-6 season surfaces)

## Package shape (to be built when the export lands)

1. **Re-measurement first.** Every figure above is re-derived from
   the current export before any repair SQL is written; the Dec 4
   numbers are a baseline, not a work order. Output: a fresh census
   with the same four counts plus per-league breakdowns.
2. **Unlinked teams (748).** Deterministic matching pass (name +
   city + country normalization against league rosters), producing a
   reviewable mapping file — never a blind UPDATE. Ambiguous matches
   go to a manual queue. Repair SQL is generated from the approved
   mapping only, with a rollback that restores the prior league_id
   values from a pre-repair snapshot table.
3. **Duplicates (321 groups).** Canonical-record selection rules
   (most-linked record wins; ties broken by oldest created_at),
   dependent-row re-pointing (reviews, rosters, follows, claims) in
   one transaction per group, loser rows tombstoned, not deleted, so
   the merge is reversible.
4. **Logos (2,388 missing).** Not a SQL problem: a sourcing pipeline
   (Wikidata-first per the data-licensing order) plus the existing
   team-logos bucket. The package defines the coverage report only;
   logo acquisition is its own workstream.
5. **Seasons (15 leagues).** Season windows are editorial data
   (start/end per league per season). The package ships the window
   table population script with the windows supplied by the owner/
   research pass; BD-4's derivation code consumes them once present.

## Sequencing and gates

- Depends on: the full schema export (DL01 + DL03–DL20) for
  re-measurement and rehearsal — the same dependency as Gates 15/18.
- Rehearsal: every repair script runs against the isolated PG 17
  restore first, with before/after counts asserted.
- Production application: separate owner authorization after the
  STOP order lifts; the package is designed so each of the four
  repairs applies and rolls back independently.
