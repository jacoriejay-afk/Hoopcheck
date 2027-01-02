# Isolated App Review gateway candidate

This source-only candidate is the **eight-route** gateway used by the native
overlay. It is a separate design from PR #2088, whose two routes are cohort and
Home/Feed. #2088 does not cover the native bootstrap, membership, purchase or
CAPTCHA calls and forbids the service-role key required by this candidate.
Its review and hosting evidence cannot authorize this candidate.

## Route contract

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/mobile/review/cohort` | POST | Signed session cohort and lease |
| `/api/mobile/review/home-feed` | POST | Signed Home/Feed scalar |
| `/api/mobile/bootstrap` | GET | Native account bootstrap |
| `/api/membership` | GET | Effective membership |
| `/api/mobile/purchases/config` | GET | Apple catalog configuration |
| `/api/mobile/purchases/intent` | POST | Purchase intent |
| `/api/mobile/purchases/sync` | POST | Signed Apple transaction sync |
| `/auth/native-captcha` | GET | Pre-login challenge |

The current native Home/Feed reader also uses a signed, restricted Supabase
scalar after obtaining the cohort. Verify its database policies and lease
alongside the API routes. CAPTCHA is a separately guarded pre-login surface.
The purchase paths require genuine Apple Sandbox verification and the
server-side service-role credential. Provider secrets stay on the server.
The source does not establish that the required Test SQL is installed.

`contract.mjs` binds route methods, source blobs, project name and service-role
requirement. The materializer checks the exact source revision and emits a
manifest with file hashes and the contract digest. The native overlay requires
the exact manifest bytes, matching revision and project, and an independently
approved manifest digest. It rejects a two-route or altered manifest.
Both approved native pins remain absent.

## Local checks

```sh
node --experimental-strip-types --test ops/app-review-native-gateway/overlay.test.mjs
node --experimental-strip-types --test ops/app-review-public-gateway/materialize.test.mjs
```

After independently establishing a distinct project identity, source can be
materialized outside a clean checkout with

```sh
node ops/app-review-public-gateway/materialize.mjs SOURCE NEW_OUTPUT EXACT_COMMIT NEW_PROJECT_ID
```

This command creates source files only. It creates no project, deployment,
secret, enrollment, purchase, build or submission. The generated artifact and
complete eight-route security scope need independent review. Verify a hard
$0 incremental hosting limit before provisioning or deployment. Trial credit
and an attached payment method do not establish such a limit. Keep the
existing protected project and production unchanged.
