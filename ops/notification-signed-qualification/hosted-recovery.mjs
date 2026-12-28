// Exact protected cleanup-only of consumed failed qualification; fixed result only.
import {createClient} from '@supabase/supabase-js';
import {recoverExactFailedNotification} from './actual-adapter.mjs';
try{const result=await recoverExactFailedNotification({env:process.env,createClient,fetchImpl:fetch});console.log('isolated DM2 recovery:',result.state);if(result.state!=='failed_qualification_cleanup_sealed')process.exitCode=1;}catch{console.error('isolated DM2 recovery: held_cleanup_reconcile');process.exitCode=1;}
