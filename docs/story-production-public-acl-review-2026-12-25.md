# Review only — Story production exact PUBLIC ACL prerequisite (2026-12-25)

**No production SQL execution, credential provisioning or worker activation is authorized by this source PR.** This is separate from the additive credential boundary (#1821), the legacy supplemental production hard-refusal draft (#1822), and the held isolated runner (#1801).

## Read-only findings

The production PUBLIC role has no usable non-system relation privileges or schema/database CREATE. PUBLIC USAGE is only on public; six legacy routines have executable PUBLIC grants, all SECURITY INVOKER. That differs from the isolated bootstrap's no-extra-effective-function requirement. The exact six signatures are:

- public.can_view_player_feed_post(uuid)
- public.touch_last_seen()
- public.check_profile_text_safety()
- public.lock_player_identity_fields()
- public.prevent_user_moderation_fields()
- public.prevent_user_privileged_profile_fields()

Each already explicitly grants EXECUTE to postgres, anon, authenticated and service_role, independently of PUBLIC. The production catalog found only four profile triggers, all owner postgres and active, with exactly the pinned definitions. No other stored function or RLS policy references the six. Current source's AnalyticsTracker uses touch_last_seen after a real signed session; named authenticated/other existing app grants remain. The specialized Market role has only partial profile read and no necessary authorization helper; pg_read_all_data and managed read-only/ETL roles cannot call the nested admin helper and cannot write last-seen columns; pg_write_all_data lacks profile identity SELECT. Trigger checks remain attached. No observed supported caller relies on PUBLIC. Untracked external direct SQL callers cannot be exhaustively excluded; independent owner/source review must assess that before actual ACL execution.

## Narrow source correction

The candidate pins all six existing signatures, source hashes, result types, owners, volatility, SECURITY INVOKER and search-path settings, exact before ACLs and the four exact active trigger definitions and caller inventory. It refuses any drift. The entire non-system raw PUBLIC function fingerprint is pinned **in the candidate's explicit `search_path=public,pg_catalog` context** before (140; 2aa9f31af3d0e86f00dbc99516d1319d) and expected after (134; 982e0c1ec97f316b54824979e3710054). The approved 2026-12-25 rollback rehearsal stopped at the first pre-revoke fingerprint guard, before any DDL. Independent readback was unchanged. Read-only same-context comparison proved exactly two argument renderings differed from the connector default: `extensions.gtrgm_out(gtrgm)` and `extensions.gtrgm_same(gtrgm, gtrgm, internal)` use qualified `extensions.gtrgm` when `extensions` is absent from search_path. Counts, all OIDs, all other catalog tuple fields, grants and default ACL remained identical. The old default-context fingerprints were e3eff148c5c68702d0a374ef561ac9e1 and ef78805e1309d3f163f257dfcb712ae4. No grant/function/trigger/DDL logic changed; the expected fingerprints now match the actual transaction context. The existing default ACL fingerprint remains ff15822edbd1bf55b147e0e3ef3b679f. The only change is REVOKE EXECUTE on the six exact functions FROM PUBLIC, not from named roles; no function body, trigger, table, RLS, default privileges or other function ACL changes. Afterward zero non-system PUBLIC-accessible executable functions must remain, and every named grant and definition must still match. Any mismatch rolls back. No global revocation, consent bypass, or expansion of role access.

The disconnected PostgreSQL 17/PGlite fixture uses exact function and trigger source definitions, synthetic profiles and mock auth context. It rejects the real production-wide fingerprint when run on the detached database, then substitutes only its local raw-public and default-ACL fingerprints for the fixture. It adds two inaccessible extension-like PUBLIC functions using a custom type to reproduce the identity-argument qualification difference and proves that a fingerprint from the wrong search path is refused before the revoke, while the explicitly pinned actual context succeeds. It executes the actual narrow revoke with all six body/ACL and trigger guards intact; verifies unchanged named role access, function definitions, signed self-view/last-seen, safe profile updates, rejected identity/privileged/text updates and service-role moderation; checks a new restricted role cannot call either RPC. No real user, media, provider or database session was used. Run with the approved installed PGlite module (or DM_PGLITE path):

```sh
node supabase/candidates/tests/story_clear_production_public_acl_isolated.mjs
```

Source SQL SHA256 1a8d2c0468db92a462567589340d029a0038db988e012e45d78df36fcc1322a2; portable test SHA256 ddeb1cdd1da3d6d5f7cedb2f65c2ac095a5cceda5c0ba4ce05766d875b91b41a; fixture definitions SHA256 01af6acfd45115b3bb57c67f3679c5d697514617efda3dd1fade6a8ef6b0b2f8.

## Held next steps

Review the exact source and actual external-caller caveat, then stop until separate owner authorization for only these six ACL changes, a production rollback-only rehearsal, current exact live metadata, and #1822's approved hard-refusal gate. Any mismatch holds. After a future authorized ACL correction and separately authorized #1821 additive NOLOGIN boundary install, repeat actual effective global privilege proof against the new production role (not Test's raw fingerprint), ensure PostgreSQL/TLS exact project isolation, and use a separate approved credential-only bootstrap. No worker or provider activation is implied.
