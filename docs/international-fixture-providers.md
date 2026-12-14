# International schedule provider integration

Candidate only. Existing API-Sports production sync remains unchanged. Added schedule-only adapters for Highlightly, SportAPI.ai and sportdb.io. No live-score or artwork ingestion, no direct database writes, no new paid service.

Provider onboarding:
- Highlightly: https://highlightly.net/basketball-api/documentation/matches/ ; server secret HIGHLIGHTLY_API_KEY
- SportAPI: https://sportapi.ai/docs ; server secret SPORTAPI_API_KEY
- SportDB: https://sportdb.io/docs/basketball/fixtures ; server secret SPORTDB_API_KEY

Before any live request, confirm free-plan evaluation rights for the precise league and configure a durable quota pool and cooldown for that provider. Before any storage or publication, record cache, web-display and app-display rights; notifications require separate rights. Verify actual coverage with a single league/date request and compare existing canonical fixture identity and both reviewed club mappings. Do not infer identity from names, do not create duplicate games, and do not replace API-Sports or team-managed fixtures. Partial pages are rejected; add bounded pagination against the durable quota before selecting leagues with more than a page. Unknown or missing tipoffs and non-schedule statuses are not imported. No raw response retention. Do not activate a cron until the staging writer, canonical reconciliation, and fixture-only scheduling/independent reminder cadence are implemented and accepted.

Proposed cadence after acceptance: one daily rolling-window refresh with per-provider limits, increasing only if needed; no continuous live-score polling. Keep existing reminders separately scheduled so a reduced provider cadence cannot delay them. No production keys or rights grants are committed here.

## Connection probe

The three production key names were verified as sensitive Vercel variables on 2026-12-14 (not decrypted or tested). The protected POST /api/cron/hoopdata-international-probe route stays disabled unless HOOPDATA_INTERNATIONAL_PROBE_ENABLED=true. It uses existing LIVE_SCORES_CRON_SECRET authorization, reviewed HOOPDATA_INTERNATIONAL_RIGHTS and HOOPDATA_INTERNATIONAL_PLAN, and an existing durable quota RPC with one new disabled pool per provider. Supply one upcoming date and reviewed provider league ID. It returns a fixture count/state only, not provider payloads, and never writes fixtures. The review-only quota SQL assumes the original two-pool constraint; compare the deployed catalog before application. No quota rows are enabled by this proposal. Free-tier results may omit games, so a successful probe is not coverage certification. Next: test on a reviewed exact candidate with securely scoped credentials, then integrate canonical fixture persistence and separate reminders before any schedule activation.
