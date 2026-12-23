import {handler, OWNER_SCOPE} from "../_shared/owner-market-oidc-qa.mjs";
Deno.serve(handler(OWNER_SCOPE));
