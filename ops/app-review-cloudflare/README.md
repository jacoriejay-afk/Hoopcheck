# Cloudflare App Review source candidate

This port preserves the eight-route contract from the reviewed Vercel source.
The Vercel candidate remains available unchanged. The Cloudflare source at
`f3367f3f456281ee7ee3056baa41ff1f00db0641` received an independent source
review. The Worker account identity is bound below that reviewed source.
Deployment and native authorization remain disabled.

## Source layout

The materializer derives an external source tree from an exact clean Git
revision using the existing protected-source materializer. Its standalone
Worker entry dispatches only the eight reviewed paths and methods to the
existing handlers. It does not expose the Next application or an ordinary
fallback. The handlers retain signed Auth, MFA, owner, lease, proof, Sandbox
and transaction checks. CAPTCHA remains the sole pre-login route.

The Worker uses the Cloudflare version metadata binding and the account and
subdomain in `approved-worker.mjs`. It accepts only the matching version URL.
Stable worker aliases, custom domains, query strings and other versions are
rejected. The account and subdomain were observed in the dashboard. Runtime scope uses
AsyncLocalStorage to keep concurrent requests separate.

Apple's public trust roots are embedded from exact Git-pinned certificate
files. Apple verification still uses the original server library and its
online verification. Provider secrets belong only in Worker secret bindings.
No secrets, credentials or account access are included in this source.

The native planner requires the exact Cloudflare manifest, account,
version ID, origin, security review and hosting evidence. Both approved pins
are null. The generated manifest always denies deployment authorization.

## Offline checks

```sh
node --experimental-strip-types --test ops/app-review-cloudflare/port.test.mjs
```

After committing the source, the materializer can produce a source-only
artifact in a new directory outside the checkout.

```sh
node ops/app-review-cloudflare/materialize.mjs SOURCE NEW_OUTPUT EXACT_COMMIT
```

It does not install packages, bundle, build, upload, deploy, configure
secrets, access Test or submit to Apple. The generated package has no scripts.
The bound source manifest and its digest are in `bound-source-manifest.json`
and `bound-source-evidence.json`. The evidence records the generation method.
The source artifact is not authorized for deployment.

Run the offline Node source execution check against a generated artifact with
the recorded manifest digest. It uses synthetic, read-only Auth and Data
fixtures and blocks network access.

```sh
node --experimental-transform-types ops/app-review-cloudflare/runtime-check.mjs ARTIFACT DEPENDENCY_ROOT MANIFEST_SHA256
```

This check exercises the generated handlers and rejects forged Apple proofs.
It does not verify a genuine Apple-signed receipt or measure Workers CPU time.

## Remaining verification

Before any deployment, confirm the generated manifest and the source-only
binding against the recorded review and account evidence. Confirm the account remains on Workers Free,
with no paid products or automatic upgrades, and verify incremental Supabase
and Apple-related costs. Workers Free has a 10 ms CPU limit and 100,000 daily
requests across the account. The existing Apple verification, Node crypto,
network and dependency behavior require a real Workers runtime check. Free
hosting alone does not prove end-to-end $0 cost or sufficient CPU.

After separate authorization, verify the runtime against the exact version
URL, actual secret bindings, denied aliases, signed QA Player, Home/Feed,
membership and Sandbox receipt handling. Configuration or secret changes can
create a new version and require a new pin. The native overlay, iPhone build,
Test qualification, restoration and App Store submission remain held until
their existing checks pass.
