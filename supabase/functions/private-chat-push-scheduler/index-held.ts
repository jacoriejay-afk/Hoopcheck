import {createClient} from "npm:@supabase/supabase-js@2.76.1";
import {runPrivateChatPushBatch} from "../../../scripts/run-private-chat-push.mjs";
import {createPrivateChatScheduler} from "./handler.mjs";

// Isolated bundling/installation entrypoint only. No environment credentials
// are read, and no configuration can enable this deployed version.
Deno.serve(createPrivateChatScheduler({
 env:{HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_ENABLED:"false"},
 runBatch:runPrivateChatPushBatch,
 createClient
}));
