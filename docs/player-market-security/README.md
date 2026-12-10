# Player Market security corrections (SB-1) — prepare only

- **SB-1 (confirmed, narrower than first reported):**
  `pm_recruiter_authorizations_select` on
  `hoopcheck_player_market.recruiter_authorizations` reads
  `((recruiter_id = caller_uid()) OR (expires_at > now()))` for role
  `hoopcheck_market_executor` — any unexpired authorization row is
  readable through the executor/API path regardless of caller. It is the
  only non-owner-scoped policy among the 37 in the schema.
  Fix package: `sb1-recruiter-authorizations-fix-forward.sql` +
  `-rollback.sql` in this directory (SECURITY DEFINER helper +
  live-text policy transform + owner-only policy). Rehearsal on a
  disposable copy of the current production schema is required before
  any application; application is owner-SHA-gated and sequenced after
  the v3.3 decision.
- **SB-2 (WITHDRAWN 2026-12-10):** the Dec 8-9 reconciliation claimed a
  policy `account_deletion_requests_pm_eligibility_read` exposing all
  deletion requests. Direct dashboard reads show that policy **does not
  exist**; `public.account_deletion_requests` carries admin-read and
  own-read policies plus the deletion-freeze restrictive policy. No fix
  is needed or included. The Dec 8-9 draft fix package (forward
  edfa22d4..., rollback 27779437...) was built on the faulty extraction —
  **do not use it**.
