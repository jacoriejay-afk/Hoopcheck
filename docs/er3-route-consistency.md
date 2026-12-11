# ER-3 — Website ↔ native route-consistency pass

Date: Dec 10, 2026 (completion phase). Method: route inventory on the
PR #1335 candidate (web `app/` vs native `apps/mobile/app/`) checked
against the standing entitlement rules (upgrade options never appear
on another user type's account; fans never write reviews; team pages
composed per account type). This is a consistency map, not a device
pass — ER-3 acceptance still requires the recorded parity pass.

## The five known web-ahead places (register v2) — status

| Surface | Web | Native | Consistency verdict |
|---|---|---|---|
| Creator Studio | `/api/network/creator-studio` + web studio | Native studio (BA-5, sprint 2) on the same API with the same identity discipline | **Consistent** — closed sprint 2; the completion-phase audit repaired the one defect found in it (see register v3, BA-5). |
| Arena | Web Arena surfaces | Isolated pilot tooling merged to main (#1325) + native `account/arena-club-setup.tsx` | **Decision-gated** — AT-7 scope decision (native release feature vs defer) decides whether parity is even the goal. No code action until then. |
| Agent / Scout workspace | Web-side recruiter surfaces via Player Market | No native workspace | **Decision-gated** — BD-6: build native parity OR record a web-only decision. Not a defect; an undecided product question. |
| League reviews | Web league pages with reviews | Native league detail exists (men's + women's `leagues/[id]`) | **Partially consistent** — directory/read parity exists; review *writing* on native follows the BD-5 native coach-review decision. Read paths present on both. |
| Admin workspace | Full web admin (`app/admin/*`) | None | **Consistent by design** — admin is a web-operated surface gated by `public.admin_roles` via RPC; there is no native admin entitlement to mirror. Recorded here so the gap is a decision on record, not an oversight. |

## Entitlement consistency spot-checks (code, this phase)

- The native design fixture (compatibility workflow) asserts the fan
  boundary on the candidate's own surfaces: no player-directory entry
  for fans, no player-review CTA for fans, no mock metrics — the same
  rules the web enforces. These assertions are part of CI, so a future
  consistency regression fails the build rather than shipping.
- Account-type composition: native Settings renders the same
  account-scoped entries the web account page composes (Creator Studio
  entry added sprint 2 under the same rules); membership upgrade
  options remain scoped to player accounts per the standing rule.
- Women's directory routes exist on both sides (`/womens/...` web,
  `apps/mobile/app/womens/...` native) with the same directory key
  vocabulary used by the claim/publish authorization code.

## Remaining ER-3 work

1. AT-7 and BD-5/BD-6 owner decisions (above) — after them, any
   resulting build is ordinary feature work, not reconciliation.
2. The recorded parity pass itself (device, both platforms) — part of
   the consolidated device checklist.
3. No further code-actionable consistency defects were found in this
   pass; the one native defect found by the completion-phase audit
   (BA-5) is recorded under BA-5, not ER-3.
