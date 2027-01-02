import { withCloudflareReviewRuntime } from "./lib/server/apple/cloudflare-review-runtime";
import { reviewAdmission, reviewCohortFor, reviewDeploymentGateway, requireReviewDatabaseKey } from "./lib/server/apple/review-admission";
import { POST as cohort } from "./app/api/mobile/review/cohort/route";
import { POST as home } from "./app/api/mobile/review/home-feed/route";
import { GET as bootstrap } from "./app/api/mobile/bootstrap/route";
import { GET as membership } from "./app/api/membership/route";
import { GET as catalog } from "./app/api/mobile/purchases/config/route";
import { POST as intent } from "./app/api/mobile/purchases/intent/route";
import { POST as sync } from "./app/api/mobile/purchases/sync/route";
import { GET as captcha } from "./app/auth/native-captcha/route";

const routes = new Map<string, { method: string; handle: (request: Request) => Response | Promise<Response> }>([
  ["/api/mobile/review/cohort", { method: "POST", handle: cohort }],
  ["/api/mobile/review/home-feed", { method: "POST", handle: home }],
  ["/api/mobile/bootstrap", { method: "GET", handle: bootstrap }],
  ["/api/membership", { method: "GET", handle: membership }],
  ["/api/mobile/purchases/config", { method: "GET", handle: catalog }],
  ["/api/mobile/purchases/intent", { method: "POST", handle: intent }],
  ["/api/mobile/purchases/sync", { method: "POST", handle: sync }],
  ["/auth/native-captcha", { method: "GET", handle: captcha }],
]);
const deny = () => Response.json({ error: "Review unavailable." }, {
  status: 403, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
});

export default {
  async fetch(request: Request, env: { CF_VERSION_METADATA?: unknown }): Promise<Response> {
    try {
      return await withCloudflareReviewRuntime(request, env.CF_VERSION_METADATA, async () => {
        const path = new URL(request.url).pathname;
        const route = routes.get(path);
        if (!route || route.method !== request.method || request.signal.aborted ||
            ["cookie", "x-hoopcheck-apple-step6-oidc", "x-hoopcheck-dm-oidc"].some(h => request.headers.has(h)) ||
            ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "MUX_TOKEN_ID", "MUX_TOKEN_SECRET",
             "APPLE_AUTHORIZATION_VAULT_KEY"].some(k => process.env[k] !== undefined)) return deny();
        const admission = reviewAdmission(process.env);
        if (!admission) return deny();
        if (path === "/auth/native-captcha") {
          if (request.body !== null || ["authorization", "x-hoopcheck-review-cohort"].some(h => request.headers.has(h)) ||
              process.env.HOOPCHECK_APP_REVIEW_CAPTCHA_ENABLED !== "true") return deny();
          reviewCohortFor(admission, process.env);
          requireReviewDatabaseKey(admission, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", "publishable");
          requireReviewDatabaseKey(admission, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", "service");
        } else if (reviewDeploymentGateway(request, path, process.env) !== "review") return deny();
        return await route.handle(request);
      });
    } catch { return deny(); }
  },
};
