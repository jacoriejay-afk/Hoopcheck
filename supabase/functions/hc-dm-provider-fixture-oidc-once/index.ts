// Review-only. New separate exact scope; no existing Owner/Market authority reused.
import {handler} from '../_shared/dm-provider-oidc-qa.mjs';
Deno.serve(handler());
