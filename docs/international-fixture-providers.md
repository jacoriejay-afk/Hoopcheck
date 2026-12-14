# International schedule provider integration

Candidate only. Existing API-Sports production sync remains unchanged. Added schedule-only adapters for Highlightly, SportAPI.ai and sportdb.io. No live-score or artwork ingestion, no direct database writes, no new paid service.

Provider onboarding:
- Highlightly: https://highlightly.net/basketball-api/documentation/matches/ ; server secret HIGHLIGHTLY_API_KEY
- SportAPI: https://sportapi.ai/docs ; server secret SPORTAPI_API_KEY
- SportDB: https://sportdb.io/docs/basketball/fixtures ; server secret SPORTDB_API_KEY

Before any live request, confirm free-plan evaluation rights for the precise league and configure a durable quota pool and cooldown for that provider. Before any storage or publication, record cache, web-display and app-display rights; notifications require separate rights. Verify actual coverage with a single league/date request and compare existing canonical fixture identity and both reviewed club mappings. Do not infer identity from names, do not create duplicate games, and do not replace API-Sports or team-managed fixtures. Partial pages are rejected; add bounded pagination against the durable quota before selecting leagues with more than a page. Unknown or missing tipoffs and non-schedule statuses are not imported. No raw response retention. Do not activate a cron until the staging writer, canonical reconciliation, and fixture-only scheduling/independent reminder cadence are implemented and accepted.

Proposed cadence after acceptance: one daily rolling-window refresh with per-provider limits, increasing only if needed; no continuous live-score polling. Keep existing reminders separately scheduled so a reduced provider cadence cannot delay them. No production keys or rights grants are committed here.
