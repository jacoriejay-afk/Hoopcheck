# In-app Stripe Identity

HoopCheck starts Stripe's hosted document and selfie flow from the signed-in Verification Center, in the system in-app browser. No second HoopCheck sign-in is needed to submit. Stripe collects the evidence directly. The app never receives ID photos, a Stripe client secret, or a native bridge key. The short-lived Stripe URL goes only to the browser, is allowed only on Stripe's exact HTTPS verification origin, and must not be stored, logged or shared.

Returning from Stripe never verifies an account. The app reads the server's current Stripe-backed status on return or foreground. If the provider return page has no website session, it displays a neutral instruction to close the browser and check the app, with an optional link for web users. The existing website flow remains a separate option.

The release gates are off by default: `HOOPCHECK_HOSTED_IDENTITY_ENABLED` on the server and `EXPO_PUBLIC_HOOPCHECK_HOSTED_IDENTITY_ENABLED` in the mobile bundle. No new camera permissions, Stripe native SDK, paid service or change to New Architecture are needed by this path. Before enabling, use the existing isolated backend with a Stripe test key. Confirm the actual hosted link's origin, same-account launch, Apple's Done/close path, Android foreground return, no second sign-in, sample document and selfie, server-confirmed status, cancel/retry, and no automatic approval on callback. Do not use real identity documents.

## Professional verification

The separate `EXPO_PUBLIC_HOOPCHECK_PROFESSIONAL_VERIFICATION_ENABLED` mobile gate exposes the existing private basketball evidence workflow. Eligible players pick an existing men's or women's team, submit permitted evidence up to 10 MB, and read the saved staff decision. Coaches see their existing coach verification result. No new approval policy, additional bucket, or Stripe approval rule is created.

Test the latter with a synthetic basketball PDF and test accounts; verify the pending request, staff decision and app readback in the isolated environment. Do not upload government ID or selfies into professional verification.
