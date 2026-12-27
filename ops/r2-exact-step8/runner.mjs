import {createClient} from '@supabase/supabase-js';
import {composePublicLaunchDeletionWorker} from '../../lib/server/account-deletion-public-launch.ts';
import {productionDeletionScope} from '../../lib/server/account-deletion-production-scope.ts';
const ref='oibsppyngtbfaitlxlvl',origin=`https://${ref}.supabase.co`,policy='hoopcheck-deletion-v1-owner-approved';
const e=process.env,grant=e.HOOPCHECK_D5_EXACT_STEP8_GRANT,run=e.GITHUB_RUN_ID,revision=e.GITHUB_SHA,key=e.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validKey=()=>{try{const p=key.split('.');if(p.length!==3||!p.every(x=>/^[A-Za-z0-9_-]+$/.test(x)&&Buffer.from(x,'base64url').toString('base64url')===x))return false;const h=JSON.parse(Buffer.from(p[0],'base64url')),c=JSON.parse(Buffer.from(p[1],'base64url'));return h.alg==='HS256'&&Buffer.from(p[2],'base64url').length===32&&c.iss==='supabase'&&c.role==='service_role'&&c.ref===ref&&Number.isSafeInteger(c.exp)&&c.exp*1000>Date.now();}catch{return false;}};
const enabled=()=>e.HOOPCHECK_D5_EXACT_STEP8_RUN_ENABLED==='true'&&e.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED==='true'&&e.HOOPCHECK_D5_EXACT_STEP8_GRANT===grant&&e.HOOPCHECK_D5_EXACT_STEP8_RUN===run&&e.HOOPCHECK_D5_EXACT_STEP8_REVISION===revision&&e.GITHUB_RUN_ID===run&&e.GITHUB_SHA===revision&&e.GITHUB_RUN_ATTEMPT==='1'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_ACTOR_ID==='336123767'&&e.ACCOUNT_DELETION_EXPECTED_PROJECT_REF===ref&&e.NEXT_PUBLIC_SUPABASE_URL===origin&&e.ACCOUNT_DELETION_APPROVED_POLICY_VERSION===policy&&e.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY===key&&e.ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED==='true'&&e.ACCOUNT_DELETION_WORKER_ENABLED==='true'&&e.ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED==='true'&&e.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED==='true'&&e.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED==='true'&&e.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED==='false';
const rpc=new Set(['ready_isolated_exact_step8','claim_isolated_exact_step8','checkpoint_isolated_exact_step8','assert_account_deletion_worker','verify_approved_deletion_account_frozen','scrub_approved_deletion_exports','erase_approved_deletion_arena_unverified','erase_approved_deletion_arena_venue','scrub_approved_deletion_reels','retain_approved_deletion_reviews','erase_approved_deletion_preferences','erase_approved_deletion_private_rows','erase_approved_deletion_owner_residuals','erase_approved_deletion_shared_groups','erase_approved_deletion_feed_comments','erase_isolated_approved_restricted_remaining_rows']);
const tables=new Set(['support_tickets','hoop_group_posts','identity_verification_sessions','native2_highlight_assets','native2_verification_video_assets','fan_live_chat_user_controls','user_blocks','fan_feed_archives','fan_live_game_reminders','user_watchlists','profiles']);
const native=globalThis.fetch;
const fetcher=async(input,init)=>{if(!enabled())throw Error('Exact Step8 held');const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);const method=(init?.method??input?.method??'GET').toUpperCase();const parts=u.pathname.split('/');const rpcAllowed=parts.length===5&&parts[1]==='rest'&&parts[2]==='v1'&&parts[3]==='rpc'&&rpc.has(parts[4])&&method==='POST';const tableAllowed=parts.length===4&&parts[1]==='rest'&&parts[2]==='v1'&&tables.has(parts[3])&&(method==='HEAD'||(method==='DELETE'&&parts[3]!=='support_tickets'));
 if(u.origin!==origin||u.username||u.password||u.hash||(!rpcAllowed&&!tableAllowed))throw Error('Exact Step8 target held');
 const timeout=AbortSignal.timeout(30_000);return native(input,{...init,signal:init?.signal?AbortSignal.any([init.signal,timeout]):timeout,redirect:'error',credentials:'omit',cache:'no-store'});};
try{
 if(!enabled()||!uuid.test(grant??'')||!/^[1-9][0-9]{0,29}$/.test(run??'')||!/^[a-f0-9]{40}$/.test(revision??'')||!validKey()||process.argv.length!==2)throw Error('Exact Step8 not admitted');
 globalThis.fetch=fetcher;
 const admin=createClient(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:fetcher}});
 // Wait only for the independently approved operator's exact grant. The
 // readiness RPC is read-only; no claim is retried or blindly replayed.
 const waitUntil=Date.now()+90_000;
 let ready=false;
 do {
  const check=await admin.rpc('ready_isolated_exact_step8',{p_grant:grant,p_run:run,p_revision:revision});
  if(check.error||typeof check.data!=='boolean'||!enabled())throw Error('Exact Step8 readiness held');
  if(check.data===true){ready=true;break;}
  if(Date.now()>=waitUntil)break;
  await new Promise(resolve=>setTimeout(resolve,1000));
 }while(Date.now()<waitUntil&&enabled());
 if(!ready||Date.now()>=waitUntil)throw Error('Exact Step8 readiness held');
 const tick=composePublicLaunchDeletionWorker(admin,productionDeletionScope,{enabled:true,runtimeGate:enabled,exactIsolatedStep8:{grant,run,revision}});
 const result=await tick(AbortSignal.timeout(270000));
 if(result.status!=='limit'||result.completed!==0)throw Error('Exact Step8 held');
 console.log('exact_isolated_step8: checkpointed; next_step_held');
}catch{console.error('exact_isolated_step8: held');process.exitCode=1;}finally{globalThis.fetch=native;}
