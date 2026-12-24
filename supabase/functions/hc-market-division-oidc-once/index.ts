import {handler, MARKET_SCOPE} from "../_shared/owner-market-oidc-qa.mjs";
Deno.serve(handler(MARKET_SCOPE));
