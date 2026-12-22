// Isolated Edge deployment only. Null pin must not start.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import postgres from 'npm:postgres@3.4.7';
import {createStoryCleanupBroker,createStoryCleanupExecutor} from './story-mux-cleanup-broker.mjs';
import {exactStoryCleanupReview} from './story-mux-paid-broker.mjs';
import {pin} from './cleanup-pin.mjs';
const project='oibsppyngtbfaitlxlvl';
if(!pin||Deno.env.get('SUPABASE_URL')!=='https://'+project+'.supabase.co')throw Error('Held');
const url=new URL(Deno.env.get('SUPABASE_DB_URL')??'');
if(!['postgres:','postgresql:'].includes(url.protocol)||url.hostname!=='db.'+project+'.supabase.co'||(url.port!==''&&url.port!=='5432')||url.pathname!=='/postgres'||url.hash||decodeURIComponent(url.username)!=='postgres'||!url.password)throw Error('Held');
const db=postgres({host:url.hostname,port:5432,database:'postgres',user:'postgres',password:decodeURIComponent(url.password),ssl:'verify-full',max:1,prepare:false,connect_timeout:5,idle_timeout:10});
const witnessRole='hoopcheck_story_mux_audio_cleanup_witness',executorRole='hoopcheck_story_mux_audio_cleanup_executor',roles=Object.freeze({[witnessRole]:'SET LOCAL ROLE hoopcheck_story_mux_audio_cleanup_witness',[executorRole]:'SET LOCAL ROLE hoopcheck_story_mux_audio_cleanup_executor'});
const readSql='SELECT hoopcheck_story_inspection.read_mux_audio_cleanup_candidate($1::uuid,$2::text,$3::text,$4::text) AS candidate';
const authSql='SELECT hoopcheck_story_inspection.authorize_mux_audio_cleanup($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,$9::timestamptz) AS witness';
const executorSql=new Set(['select hoopcheck_story_inspection.read_mux_audio_cleanup_witness($1::uuid,$2::uuid,$3::text,$4::text,$5::text) as witness','select hoopcheck_story_inspection.reserve_mux_audio_cleanup($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::uuid,$7::uuid,$8::text,$9::text,$10::text,$11::text) as reserved']);
async function query(role,sql,args){
 if(!Object.hasOwn(roles,role)||!(role===witnessRole?[readSql,authSql].includes(sql):executorSql.has(sql)))throw Error('Held');
 return db.begin(async tx=>{
  await tx.unsafe("SET LOCAL statement_timeout = '4s'");await tx.unsafe(roles[role]);
  const r=await tx.unsafe('SELECT current_user AS effective_role');if(r.length!==1||r[0].effective_role!==role)throw Error('Held');
  return tx.unsafe(sql,args);
 });
}
const readCandidate=async p=>{const r=await query(witnessRole,readSql,[p.job_id,p.video_sha256,p.original_run,p.original_sha]);return r.length===1?r[0].candidate:null;};
const authorize=async x=>{const r=await query(witnessRole,authSql,[x.permit_id,x.original_run,x.original_sha,x.cleanup_run,x.cleanup_sha,x.cleanup_actor,x.review_ref,x.settlement_sha256,x.completed_at]);return r.length===1?r[0].witness:null;};
const env=Object.freeze(Object.fromEntries(['HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_ID','HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_SECRET','HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_ID','HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_SECRET','HOOPCHECK_STORY_MUX_AUDIO_TEST_CLEANUP_ENABLED'].map(k=>[k,Deno.env.get(k)])));
const execute=createStoryCleanupExecutor({pin,readCandidate,authorize,queryExecutor:async(sql,args)=>({rows:await query(executorRole,sql,args)}),env});
const jwks=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'),{timeoutDuration:6000});
Deno.serve(createStoryCleanupBroker({pin,verifyGithub:async(token,options)=>(await jwtVerify(token,jwks,options)).payload,verifyReview:exactStoryCleanupReview(),execute}));
