# V9 isolated cleanup successor (review only)

The original one-use V9 qualification run 52283184173 stopped safely after creation and AAL1 sign-in of its first designated synthetic owner. No profile, MFA, membership, observer, source, export job, provider call or qualification proof was created. Preserve the original immutable run and revision `7436756eca65e06b6a357b1f05f89adcb8d17a0e`; do not repeat qualification.

Exact root cause: Supabase JS 2.76.1 initializes GoTrue's default bearer to the anon key on the password sign-in client. Its cold fetchJwk uses that client's fixed headers, not the JWT passed to getClaims. The reviewed scope correctly refused the anon bearer on the signed-actor JWKS request. The three protected runner files here create a distinct explicitly bearer-bound client after successful password sign-in; signed getUser, cryptographic getClaims, pinned Header/JWKS key and unchanged route guards remain mandatory. Disconnected actual SDK cold old/new proof confirmed old anon JWKS denial, corrected signed JWKS and session success, and rejection of a forged signature. No provider or network calls in that model.

Cleanup is separately scoped to the exact original synthetic subject. The reviewed SQL adds seven owner-only nullable binding columns to existing cleanup approval, verifies exact original run/revision/durable terminal receipt/marked actor and session digest, and binds one distinct future reviewed recovery revision/run only with separate actual owner attestation. Existing normal same-revision recovery is preserved. No generalized alternate revision, no fresh user or source/media/provider path, no automatic qualification. The original source revision is never spoofed or overwritten. The exceptional path can use only the exact service recovery RPC while temporary authorization is present; no signed source bind/remove or provider key. The existing terminal guard and release dependency pins are reconciled without removing established lock/privacy gates.

## Exact review artifacts

- Runner correction manifest SHA256: `b55c3dbc424a50655683575802a6fc7afc454ef975cbf07a6f12fc695fa29963`
- Successor authority manifest SHA256: `62dd089fa0d27f5642891adb32abb2541d4f61c152adc25b439e385d83135f44`
- Rollback-only SQL SHA256: `38335bb07d06c83155f118b3497d3d59d24cb510b551bfdb8aa16b5a3399abff`
- Independent read-only after-rollback SQL SHA256: `71252df0f87844075ea961705d3791452740abf275a6529c680bb1e3143ee01b`
- Held terminal-only conditional COMMIT twin SHA256: `32bf68944a1ea901a3a0ae314e489e7e4a7bee7999746be0801728b91624743d` (not tracked, cannot be run by source merge).
- Actual observed original terminal evidence SHA256: `6efbaf585163313dd99992a6fc41e2211f80bb4952d0f022072464737e5fd3ee` (not an owner attestation by itself).

## Protected operator continuation

Source-only merge does not authorize DDL, service grants or dispatch. After exact source review and CI, independently recheck original state and approved lane, perform only separately approved rollback rehearsal and independent absence readback, then exact conditional install if authorized and successful. Arm a new protected waiting cleanup run only after original expiry, with actual corrected main SHA, actual new run/TTL, independent owner-attested terminal evidence/reservation and exact original marked subject. The existing main-only protected privacy environment, reviewer, approved project, first-attempt and no competing ordinary/provider gates remain mandatory. No initial qualification rerun and no provider key/calls, new actors, membership or media data. After exact same actor logout/rekey/ban, independently prove no session/refresh/source/manual/observer/job/proof residue, revoke temporary RPC authority and seal failed (not qualified), then release the scheduler fence exactly once. Stop on ambiguity; no automatic retry or inferred success. No production, build, OTA or submission.

Both Vercel deployment maps explicitly deny this branch. All mutating SQL is stored as ROLLBACK-only candidate, not a migration. No operator arm/revoke templates, raw actor/session identity, tokens or secret values are tracked.
