// REVIEW ONLY: dedicated isolated Edge deployment, reviewed nonnull pin only.
// Same private role-switch pattern as ops/hoopstories-mux-audio-smoke/cleanup-index.mjs.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import postgres from 'npm:postgres@3.4.7';
import {createExactStoryStorageRelay,exactStoryStorageReview,EXACT_STORY_CLEANUP_SQL} from './protected-relay.mjs';
import {pin} from './relay-pin.mjs';
const project='oibsppyngtbfaitlxlvl';
if(!pin||pin.project!==project||Deno.env.get('SUPABASE_URL')!=='https://'+project+'.supabase.co')throw Error('Held');
const url=new URL(Deno.env.get('SUPABASE_DB_URL')??'');
if(!['postgres:','postgresql:'].includes(url.protocol)||url.hostname!=='db.'+project+'.supabase.co'||(url.port!==''&&url.port!=='5432')||url.pathname!=='/postgres'||url.hash||decodeURIComponent(url.username)!=='postgres'||!url.password)throw Error('Held');
const db=postgres({host:url.hostname,port:5432,database:'postgres',user:'postgres',password:decodeURIComponent(url.password),ssl:'verify-full',max:1,prepare:false,connect_timeout:5,idle_timeout:10});
const allowed=new Set(Object.values(EXACT_STORY_CLEANUP_SQL));
const role='hoopcheck_story_storage_cleanup_once_executor';
async function query(sql,args){
 if(!allowed.has(sql)||!Array.isArray(args))throw Error('Held');
 return db.begin(async tx=>{
  await tx.unsafe("SET LOCAL statement_timeout = '25s'");await tx.unsafe("SET LOCAL ROLE hoopcheck_story_storage_cleanup_once_executor");
  const r=await tx.unsafe('SELECT current_user AS effective_role');if(r.length!==1||r[0].effective_role!==role)throw Error('Held');
  return tx.unsafe(sql,args);
 });
}
const jwks=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'),{timeoutDuration:6000});
Deno.serve(createExactStoryStorageRelay({pin,verifyGithub:async(token,options)=>(await jwtVerify(token,jwks,options)).payload,verifyReview:exactStoryStorageReview(),query}));
