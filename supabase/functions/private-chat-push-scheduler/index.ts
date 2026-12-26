import {createClient} from "npm:@supabase/supabase-js@2.76.1";
import {runPrivateChatPushBatch} from "../../../scripts/run-private-chat-push.mjs";
import {createPrivateChatScheduler} from "./handler.mjs";

// Deployment MUST keep the independent scheduler flag off until isolated acceptance.
// The scheduler uses a short-lived, project-bound HMAC rather than an end-user JWT.
Deno.serve(createPrivateChatScheduler({env:Deno.env.toObject(),runBatch:runPrivateChatPushBatch,createClient}));
