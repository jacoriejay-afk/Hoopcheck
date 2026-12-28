import {createClient} from '@supabase/supabase-js';
import {recoverWebCompatibilityFailure} from './compat-adapter.mjs';
try{const r=await recoverWebCompatibilityFailure({env:process.env,createClient,fetchImpl:fetch});console.log('isolated web compatibility recovery:',r.state);if(!['failed_web_compatibility_cleanup_sealed','unstarted_web_compatibility_failure_held_clean'].includes(r.state))process.exitCode=1;}catch{console.error('isolated web compatibility recovery: held_cleanup_reconcile');process.exitCode=1;}
