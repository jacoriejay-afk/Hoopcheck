import type {SupabaseClient} from "@supabase/supabase-js";
import type {FeedCommentAlertKind} from "../../../../lib/mobile-copy/feed-comment-alert-copy.ts";
import {verifiedAlertSession} from "./notifications.ts";

// Only explicit UI actions invoke these RPCs. No default opt-in, and no
// account ID in the body: the server derives the signed current owner.
export async function updateFeedCommentAlertConsent(client:SupabaseClient,uid:string,kind:FeedCommentAlertKind,enabled:boolean|null,signal:AbortSignal):Promise<boolean>{
 if((kind!=="comment"&&kind!=="reply")||(enabled!==null&&typeof enabled!=="boolean"))throw Error("Invalid preference.");
 const scope=await verifiedAlertSession(client,signal,uid);
 const query=enabled===null?client.rpc("hoopfeed_comment_alert_status",{p_kind:kind}):client.rpc("hoopfeed_comment_alert_consent",{p_kind:kind,p_enabled:enabled});
 const response=await query.setHeader("Authorization",scope.bearer).abortSignal(signal);
 const latest=await client.auth.getSession();
 if(signal.aborted||latest.error||latest.data.session?.user.id!==uid||"Bearer "+latest.data.session.access_token!==scope.bearer)throw Error("Account session changed.");
 if(response.error||typeof response.data!=="boolean"||(enabled!==null&&response.data!==enabled))throw Error("Preference unavailable.");
 return response.data;
}
