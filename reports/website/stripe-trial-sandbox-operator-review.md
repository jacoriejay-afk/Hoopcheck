# Seven-day trial: isolated sandbox operator checklist

**Review only. Not deployed, enabled, or accepted.** Keep the production runtime acceptance constant false and the public offer off. Do not use a live key, a production account or database, or disable Vercel Deployment Protection.

## Bind the exact existing environment

- Vercel project: `hoopcheck-stripe-sandbox` (`prj_TalEGlZgWszUAeot43ivOICtkbAZ`), **Preview** only.
- Historical approved test Git branch: `fix/website-membership-layout-20261121`.
- Exact historical branch URL and request origin: `https://hoopcheck-stripe-sandbox-git-fix-website-membe-b926cc-hoopcheck.vercel.app`. A newer or unique deployment URL is not interchangeable. Verify the project, branch and generated alias before making any changes; stop if the alias no longer matches. Vercel-supplied `VERCEL_ENV`, `VERCEL_PROJECT_ID`, `VERCEL_GIT_COMMIT_REF` and `VERCEL_BRANCH_URL` must agree; do not override them.
- Test Supabase: `HoopCheck-PR17-Test` (`vcprqpjkyubzzcjatdpx`). Verify the claims table and reservation/binding/redeem/expiry RPCs with isolated data and service-role-only grants. Prior inspection is not current acceptance.
- Confirm a real staff-authorized, email-verified, role-eligible first-time account exists in this isolated Supabase project. Use its UUID as the only permitted tester. Do not create or reuse a production profile for acceptance.

## Preview variables only, on that branch in that project

| Variable | Required value or source |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Exact Preview alias above; HTTPS and no trailing slash |
| `NEXT_PUBLIC_SUPABASE_URL`, `HOOPCHECK_STRIPE_TEST_SUPABASE_URL` | Both `https://vcprqpjkyubzzcjatdpx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or existing `NEXT_PUBLIC_SUPABASE_ANON_KEY`), `SUPABASE_SERVICE_ROLE_KEY` | Existing isolated Supabase keys only |
| `STRIPE_CHECKOUT_MODE`, `STRIPE_CHECKOUT_ENABLED` | `test`, `true` for the isolated rehearsal |
| `STRIPE_SECRET_KEY` | Existing strictly test-mode key, with required restricted permissions where applicable |
| `STRIPE_WEBHOOK_SECRET` | Existing test endpoint’s signing secret, stored server-side; a `whsec_` prefix alone does not prove test mode or delivery |
| `HOOPCHECK_STRIPE_SANDBOX_TRIAL_TESTER_ID` | UUID of the reviewed isolated tester only |
| `HOOPCHECK_STRIPE_SANDBOX_TRIAL_ENABLED` | Leave absent until all bindings are verified, then `true` only for the scheduled test |

Never print or store actual secret values in evidence. Do not change `HOOPCHECK_SEVEN_DAY_TRIAL_ENABLED`, production configuration, trial copy, or production runtime acceptance for this test. No bypass token is required or authorized by this checklist. If Deployment Protection prevents the signed Stripe test webhook from reaching its separately verified endpoint, stop; do not weaken protection or expose secrets. No existing endpoint is assumed to work.

## Acceptance and teardown

1. Verify the exact test Stripe key/account, endpoint's signed test delivery (`event.livemode=false`), test Tax status and approved USD test Price amount/interval. The presence of a signing secret and test Price cannot demonstrate delivery/collection.
2. With the verified isolated account, launch eligible monthly Checkout and read the provider-hosted trial duration, amount due today and first billing date. Stop if the hosted page does not show the seven-day trial before entering a payment method. Ineligible or misconfigured traffic can still take the normal test-mode Checkout path.
3. Confirm one reservation, one bound session, and matching signed redemption before entitlement persistence. Exercise retry/concurrency, cancellation or expiry, and a negative role/history/term without creating live objects. Record redacted evidence, not customer/card data or signing details.
4. Turn off the sandbox trial flag and isolate rehearsal artifacts under the existing retention policy. Keep public checkout trials held pending separate approval.
