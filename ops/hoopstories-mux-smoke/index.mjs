// Deploy ONLY to isolated project with an independently reviewed, expiring
// Story pin. The checked-in null pin deliberately refuses all deployment.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import postgres from 'npm:postgres@3.4.7';
import {createStoryProtectedPreflight,exactStoryGithubReview} from './story-mux-protected-preflight.mjs';
import {pin} from './pin.mjs';
const project='oibsppyngtbfaitlxlvl';
if(!pin||Deno.env.get('SUPABASE_URL')!=='https://'+project+'.supabase.co')throw Error('Held');
const url=new URL(Deno.env.get('SUPABASE_DB_URL')??'');
if(!['postgres:','postgresql:'].includes(url.protocol)||url.hostname!=='db.'+project+'.supabase.co'||(url.port!==''&&url.port!=='5432')||url.pathname!=='/postgres'||url.hash||decodeURIComponent(url.username)!=='postgres'||!url.password)throw Error('Held');
const db=postgres({host:url.hostname,port:5432,database:'postgres',user:'postgres',password:decodeURIComponent(url.password),ssl:'verify-full',max:1,prepare:false,connect_timeout:5,idle_timeout:10});
const jwks=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'),{timeoutDuration:6000});
Deno.serve(createStoryProtectedPreflight({pin,verifyGithub:async(token,options)=>(await jwtVerify(token,jwks,options)).payload,audit:phase=>console.warn('story_preflight_held:'+phase),verifyReview:exactStoryGithubReview({audit:phase=>console.warn('story_review_held:'+phase)}),readHeld:()=>db.begin(async tx=>{
 await tx.unsafe('SET TRANSACTION READ ONLY');
 await tx.unsafe("SET LOCAL statement_timeout = '3s'");
 await tx.unsafe('SET LOCAL ROLE hoopcheck_story_mux_preflight');
 const id=await tx`SELECT current_user AS effective_role,current_setting('transaction_read_only') AS read_only`;
 if(id.length!==1||id[0].effective_role!=='hoopcheck_story_mux_preflight'||id[0].read_only!=='on')throw Error('Held');
 const result=await tx`SELECT hoopcheck_story_inspection.read_story_mux_held_preflight() AS proof`;
 if(result.length!==1)throw Error('Held');return result[0].proof;
})}));
