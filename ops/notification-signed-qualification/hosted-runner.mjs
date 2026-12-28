// Protected main-only entry; no raw error, token, actor or response logging.
import {createClient} from '@supabase/supabase-js';
import {runNotificationQualificationReview} from './runner-review.mjs';
import {createActualNotificationAdapter,isolatedKeys} from './actual-adapter.mjs';
try{
 const env=process.env;
 const {anon}=isolatedKeys(env);
 const adapter=createActualNotificationAdapter({env,createClient});
 const result=await runNotificationQualificationReview({env,permit:env.HC_NOTIFICATION_PERMIT,expiresAt:env.HC_NOTIFICATION_EXPIRES_AT,anonKey:anon,adapter,fetchImpl:fetch});
 console.log('isolated DM2 qualification:',result.state);
 if(result.state!=='dm2_only_signed_and_physical_source_pass_cleanup_sealed')process.exitCode=1;
}catch{console.error('isolated DM2 qualification: held_admission');process.exitCode=1;}
