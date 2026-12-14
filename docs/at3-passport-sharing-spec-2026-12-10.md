# AT-3 — Career Passport share links

Date: 2026-12-10. Status: implemented behind a default-off flag on
`dev/social-20261210`. The existing PDF share
(`apps/mobile/src/native/passportSharing.ts` → `sharePlayerPassport`) is
unchanged and stays available regardless of this feature's flag.

## Approved defaults (owner, 2026-12-10)

1. **Opaque expiring tokens.** A share link carries a single opaque token.
   The token is a bearer secret; the database stores only its SHA-256 hash.
2. **Verified-entries-only public view.** An unauthenticated viewer resolving
   a link sees only the player's *verified* career entries — never listed or
   self-reported ones, never private stops, never contact/identity data.
3. **Immediate logged revocation.** Revoking a link kills it at the next
   resolve attempt (no caching grace period) and appends an immutable entry
   to a revocation log.

## 1. Current state (surveyed 2026-12-10)

- Passport model: `apps/mobile/src/native/playerPassport.ts` builds a narrow
  owner-only export allowlist (name, position, current team, years pro,
  verified flag). `passportEntries.ts` classifies timeline entries into
  `verified` / `listed` / `self-reported` (PASSPORT-M, P-7 fail-closed):
  *verified* means backed by a directory/club-confirmed affiliation or a
  Verification Center-approved claim.
- The database source of "verified" is
  `public.player_team_affiliations` (`20261005220000_…`): a row with
  `verified = true` for `(user_id, team_id)` — the same source
  `apps/mobile/src/native/ownAffiliations.ts` reads and the review gate
  `can_user_review_team` uses. Career stops live in
  `public.player_career_stops` (`20261122100133_…`, owner-private RLS;
  public reads only where `is_public is true`).

## 2. Token model

- Generation: 32 bytes from a CSPRNG (`crypto.getRandomValues` native /
  `node:crypto` server), base64url-encoded (43 chars). The raw token exists
  only in the owner's client and in the link URL — never in the database,
  logs, or analytics.
- Storage: `public.passport_share_tokens.token_hash` = lowercase hex
  SHA-256 of the raw token, unique. Lookups hash the presented token and
  compare hashes; the raw token is never stored or compared.
- Scope: `scope text not null default 'verified_entries'` — the only scope
  that exists. The column is present so a future scope is an explicit schema
  decision, not a silent broadening.
- Expiry: `expires_at timestamptz not null`, chosen at issue time, bounded:
  minimum 1 hour, maximum 90 days (`check` constraint). Default issued by
  the client: 30 days. An expired token resolves exactly like a revoked one
  (404, no distinguishing oracle).
- One active link per player per scope is *not* imposed; a player may hold
  several links (e.g. one per agent) and revoke them independently.

## 3. Tables

Migration `supabase/migrations/20261210140000_at3_passport_share_tokens.sql`:

- `public.passport_share_tokens` — `id`, `player_id → profiles`,
  `token_hash`, `scope`, `expires_at`, `created_at`, `revoked_at null`.
  RLS enabled: owner (`player_id = auth.uid()`) may select/insert/update
  **own** rows; no anon policy exists and no direct anon/authenticated grant
  exposes `token_hash` enumeration — the table is revoked from `anon`, and
  authenticated select is owner-scoped by policy. Public resolution never
  touches the table from a client; it goes through the server route (§4)
  using the service role after hash lookup.
- `public.passport_share_revocation_log` — append-only: `id`, `token_id`,
  `player_id`, `action` (`'issued' | 'revoked'`), `created_at`. RLS:
  owner may select own rows; insert only through the issue/revoke
  functions/route path; **no update or delete policy for any client role**,
  and the migration revokes update/delete grants, so the log cannot be
  rewritten by the owner either. Revocation is a state change on the token
  row (`revoked_at`) *plus* a log append, in one transaction via
  `public.revoke_passport_share_token(p_token_id uuid)` (SECURITY DEFINER,
  owner-checked).

## 4. Server routes

Following the token-validation discipline of `app/api/review-access`
(bearer regex, scoped anon-key client for identity, service role only
server-side, `Cache-Control: private, no-store`, fail-closed 503 when
unconfigured):

- `POST /api/passport-share` — authenticated player issues a link.
  Body: `{expiresInHours}` (1–2160). Returns `{token, expiresAt, shareUrl}`
  exactly once (the only moment the raw token exists server-side).
  Flag: `HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED` must be `"true"`, else 404.
- `DELETE /api/passport-share` — authenticated owner revokes.
  Body: `{tokenId}`. Calls `revoke_passport_share_token`; revocation is
  effective immediately because the public route re-reads the token row on
  every resolve and responses are `no-store`.
- `GET /api/passport-share/public/[token]` — unauthenticated resolve.
  Hashes the presented token, loads the token row with the service role,
  rejects (404) when missing / revoked / expired / player ineligible
  (suspended or non-player account), then returns the public view (§5).
  Per-token and per-IP abuse limits: the route rejects malformed tokens
  before any database work (shape check: 43-char base64url), caps resolves
  through the same in-route fixed-window counter pattern used by other
  public routes, and returns a constant-shape 404 for every failure mode so
  the endpoint is not an existence oracle.

## 5. Public view contract

Response (200) — and nothing else:

```json
{
  "player": { "name": "…", "position": "…" | null, "verified": true },
  "entries": [
    { "team": "…", "league": "…" | null, "country": "…" | null,
      "seasons": "…", "state": "verified" }
  ],
  "expiresAt": "…"
}
```

An entry is included **iff all** of the following hold:

1. the stop belongs to the token's player and `is_public is true`
   (owner opt-in, same predicate as the existing public-read policy);
2. the stop has a `team_id`, and a `player_team_affiliations` row exists
   with `user_id = player`, `team_id = stop.team_id`, `verified = true`
   — the PASSPORT-M "verified" state, tied to the same source as
   `passportEntries.ts` (`clubConfirmed`) and `ownAffiliations.ts`;
3. the player's profile is a public, non-suspended player profile.

`listed` and `self-reported` stops are excluded even when `is_public`.
No email, user id, avatar path, evidence URL, or affiliation metadata is
returned. `player.verified` mirrors `profiles.player_verified`.

## 6. Native wiring

`apps/mobile/src/native/passportSharing.ts` gains a link-sharing section
(the PDF flow is untouched):

- `passportShareLinksEnabled` — `EXPO_PUBLIC_HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED === "true"`.
- `createPassportShareLink(io)` / `revokePassportShareLink(io, tokenId)` —
  pure-IO style matching `PassportShareIO`: the caller injects the
  authenticated fetch; the module validates the returned token shape,
  expiry bounds, and that the echoed expiry matches the request window
  before handing the link to the share sheet / clipboard.

## 7. Abuse limits & failure behaviour

- Token entropy 256 bits; hash-only storage; constant-shape failures.
- Expiry hard-capped at 90 days by check constraint and by route validation.
- Revocation is immediate and logged; the log is append-only.
- Resolve responses are `no-store`; no CDN caching of the public view.
- Flag-off (server env or native env) removes the surface entirely: routes
  404 and the native entry point is hidden.

## 8. Verification

- `node --test scripts/test-passport-share-tokens.mjs` — token generation
  shape, hashing, expiry bounds, malformed-token rejection (pure logic in
  `lib/passport-share-tokens.mjs`).
- `apps/mobile/scripts/passport-share-links.test.mjs` — native module
  contract (flag-off throws before any request; response validation).
- `supabase/tests/at3_passport_share_isolated.sql` — disposable-PG
  rehearsal: anon cannot select the token table; a non-owner cannot revoke;
  a revoked token's row shows `revoked_at` and the log has the append;
  expired tokens are identifiable by the resolve predicate; rollback
  restores prior state.
- Device-only residue: share-sheet / clipboard hand-off of the link on a
  physical device is not verifiable in this environment.
