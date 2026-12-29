// Review-only, local materialization. No network, credentials, dispatch, grants, or COMMIT.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const names=['closed_fence_history_matches','pre_provenance_terminal_digest','record_startup_abort','startup_abort_no_effect','v9_provision_exact','release_scheduler_fence'];
const fail=msg=>{throw Error(msg)};
const configPath=process.argv[2];if(!configPath||process.argv.length!==3)fail('Provide one reviewed exact run-binding JSON path');
const cfg=JSON.parse(readFileSync(configPath,'utf8'));
const specs={EIGHTH_PERMIT:/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,EIGHTH_RUN:/^[1-9][0-9]{8,14}$/,EIGHTH_REVISION:/^[a-f0-9]{40}$/,EIGHTH_ARM_APPROVAL_SHA:/^[a-f0-9]{64}$/,EIGHTH_CLEANUP_APPROVAL_SHA:/^[a-f0-9]{64}$/,EIGHTH_JOB:/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,EIGHTH_SOURCE_INTENT:/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,EIGHTH_REQUEST:/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/};
if(!cfg||Array.isArray(cfg)||Object.keys(cfg).length!==Object.keys(specs).length||Object.keys(cfg).some(k=>!Object.hasOwn(specs,k)))fail('Unexpected binding fields');
for(const [k,re] of Object.entries(specs))if(typeof cfg[k]!=='string'||!re.test(cfg[k]))fail('Invalid '+k);
if(new Set([cfg.EIGHTH_PERMIT,cfg.EIGHTH_JOB,cfg.EIGHTH_SOURCE_INTENT,cfg.EIGHTH_REQUEST]).size!==4||cfg.EIGHTH_ARM_APPROVAL_SHA===cfg.EIGHTH_CLEANUP_APPROVAL_SHA)fail('Distinct run-bound authority required');
let sql=readFileSync(new URL('../../supabase/candidates/v9_eighth_exact_successor_review_only.sql.tmpl',import.meta.url),'utf8');
for(const [k,v] of Object.entries(cfg)){if(sql.includes(v))fail('Prior identity or digest reuse: '+k);const token='__'+k+'__';if(!sql.includes(token))fail('Missing token '+k);sql=sql.split(token).join(v);}
function hashBody(name){
 const re=new RegExp('^CREATE OR REPLACE FUNCTION (?:public|hoopcheck_v9_provision_private|hoopcheck_v9_qualification_private)\\.'+name+'\\([^\\n]+\\)\\n[\\s\\S]*?AS \\$function\\$([\\s\\S]*?)\\$function\\$;','m');
 const m=sql.match(re);if(!m)fail('Missing exact function '+name);return createHash('md5').update(m[1],'utf8').digest('hex');
}
for(const name of names){const token='__NEW_HASH_'+name.toUpperCase()+'__';if(!sql.includes(token))fail('Missing pin '+name);sql=sql.split(token).join(hashBody(name));}
if(/__[A-Z0-9_]+__/.test(sql)||/^\s*COMMIT\s*;/mi.test(sql)||!sql.trimEnd().endsWith('ROLLBACK;')||(sql.match(/^CREATE OR REPLACE FUNCTION /gm)??[]).length!==6)fail('Incomplete or non-rollback candidate');
process.stdout.write(sql);
