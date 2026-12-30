// Protected, isolated-only original-sound Story qualification. No claim,
// fixture, permit, credential, production or publication authority exists here.
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {reviewStoryAudioEvidence} from '../lib/hoopfeed/story-paid-audio-evidence.mjs';
import {createStoryPaidAudioQualificationBroker,STORY_PAID_AUDIO_QUAL_SQL as sql} from '../lib/hoopfeed/story-paid-audio-qual-broker.mjs';
import {createStorySupplementalReviewer} from '../lib/hoopfeed/story-supplemental-provider.mjs';
import {fetchScanMedia} from './run-story-video-machine-scan.mjs';
import {isolatedWorkerBindingMatches,isolatedProjectRef,isolatedProjectOrigin} from '../lib/server/isolated-worker-project.mjs';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hex=/^[0-9a-f]{64}$/;
const LOGIN='hoopcheck_story_paid_audio_qual_login',ROLE='hoopcheck_story_paid_audio_qualifier';
const host='aws-1-ap-northeast-2.pooler.supabase.com';
const sha=b=>createHash('sha256').update(b).digest('hex');
export const READ_SQL='select hoopcheck_story_paid_audio_qual.read_bound_admission($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text) as admission';
const statements=Object.freeze({[READ_SQL]:6,[sql.current]:15,[sql.reserve]:19,[sql.settle]:24,[sql.reserveTranscript]:18,[sql.settleTranscript]:20,[sql.stop]:4});
export function validatePaidAudioDbUrl(raw,ref){
 let u;try{u=new URL(raw??'');decodeURIComponent(u.password);}catch{throw Error('Unapproved Story audio connection');}
 if(ref!==isolatedProjectRef||!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!==host||u.port!=='5432'||u.pathname!=='/postgres'||u.search||u.hash||u.username!==LOGIN+'.'+ref||!u.password)throw Error('Unapproved Story audio connection');
 return u;
}
export function allowedPaidAudioStatement(statement,params){return Object.hasOwn(statements,statement)&&Array.isArray(params)&&params.length===statements[statement];}
// One exact NOINHERIT login, one SET-only membership. No effective unrelated
// application table/column or SECURITY DEFINER privileges. Managed PUBLIC
// grants that make this fail are a hold, never a reason to weaken the gate.
export const ROLE_CHECK_SQL="SELECT session_user login_role,current_user effective_role,"+
"(l.rolcanlogin AND NOT l.rolinherit AND NOT l.rolsuper AND NOT l.rolcreaterole AND NOT l.rolcreatedb AND NOT l.rolbypassrls AND NOT l.rolreplication) limited_login,"+
"((SELECT count(*) FROM pg_auth_members m WHERE m.member=l.oid)=1 AND EXISTS(SELECT FROM pg_auth_members m WHERE m.member=l.oid AND m.roleid=q.oid AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option) AND NOT q.rolcanlogin AND NOT q.rolinherit AND NOT q.rolsuper AND NOT q.rolcreaterole AND NOT q.rolcreatedb AND NOT q.rolbypassrls AND NOT q.rolreplication AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=q.oid)) exact_membership,"+
"(NOT has_schema_privilege(l.oid,'hoopcheck_story_paid_audio_qual','USAGE') AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN('r','p','v','m','f') AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND (has_table_privilege(l.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(l.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(q.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(q.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) "+
"AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND ((n.nspname='hoopcheck_story_paid_audio_qual' AND has_function_privilege(l.oid,p.oid,'EXECUTE')) OR (n.nspname<>'hoopcheck_story_paid_audio_qual' AND (p.prosecdef OR n.nspname IN('net','vault')) AND (has_function_privilege(l.oid,p.oid,'EXECUTE') OR has_function_privilege(q.oid,p.oid,'EXECUTE')))))) isolated_privileges "+
"FROM pg_roles l CROSS JOIN pg_roles q WHERE l.rolname=session_user AND q.rolname='hoopcheck_story_paid_audio_qualifier'";
async function createRoleChannel(raw){
 const u=validatePaidAudioDbUrl(raw,isolatedProjectRef),ca=readFileSync(new URL('./certs/supabase-prod-ca-2021.crt',import.meta.url),'utf8'),{default:postgres}=await import('postgres');
 const conn=postgres({host,port:5432,database:'postgres',user:u.username,password:decodeURIComponent(u.password),ssl:{ca,servername:host,rejectUnauthorized:true},max:1,prepare:false,connect_timeout:5,idle_timeout:10});
 return {
  query:async(statement,params)=>{
   if(!allowedPaidAudioStatement(statement,params))throw Error('Unapproved qualification statement');
   const rows=await conn.begin(async tx=>{
    await tx.unsafe("SET LOCAL statement_timeout='20s'");
    const c=await tx.unsafe(ROLE_CHECK_SQL);
    if(c.length!==1||c[0].login_role!==LOGIN||c[0].effective_role!==LOGIN||c[0].limited_login!==true||c[0].exact_membership!==true||c[0].isolated_privileges!==true)throw Error('Unapproved audio qualification role');
    await tx.unsafe('SET LOCAL ROLE '+ROLE);
    const v=await tx.unsafe('select current_user effective_role');
    if(v.length!==1||v[0].effective_role!==ROLE)throw Error('Role not effective');
    return tx.unsafe(statement,params);
   });
   return {rows};
  },
  close:()=>conn.end({timeout:5}).catch(()=>{})
 };
}
export function validateAdmission(raw,{permit,job,scan,authorization,budget,fixture}){
 const c=raw?.claim,a=raw?.approval;
 if(!c||!a||a.permit_id!==permit||c.job_id!==job||c.scan_id!==scan||a.job_id!==job||a.scan_id!==scan||a.authorization_sha256!==authorization||a.provider_budget_sha256!==budget||a.fixture_evidence_sha256!==fixture||
 ![c.job_id,c.scan_id,c.fence,c.video_id,c.thumbnail_id].every(v=>uuid.test(v??''))||![c.video_sha256,c.thumbnail_sha256,c.source_sha256].every(v=>hex.test(v??'')))return null;
 // The database supplies the paths from the exact synthetic owner row.
 const stem='story-processed/';
 const pathRE=/^story-processed\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/video\.mp4$/;
 const m=typeof c.video_path==='string'?pathRE.exec(c.video_path):null;
 if(!m||!uuid.test(m[1])||m[2]!==job||m[3]!==c.fence||c.thumbnail_path!==stem+m[1]+'/'+job+'/'+c.fence+'/thumbnail.jpg')return null;
 return Object.freeze({claim:Object.freeze({...c}),approval:Object.freeze({...a})});
}
const route=(url,request)=>async(input,init)=>{
 if(input!==url||init?.method!=='POST'||init.redirect!=='error')throw Error('Unapproved provider route');
 return request(input,init);
};
async function main(){
 const e=process.env;
 if(e.HOOPCHECK_STORY_PAID_AUDIO_QUAL_ENABLED!=='true')return;
 if(e.GITHUB_ACTIONS!=='true'||e.GITHUB_REPOSITORY!=='jacoriejay-afk/Hoopcheck'||e.GITHUB_REF!=='refs/heads/main'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_RUN_ATTEMPT!=='1'||e.GITHUB_ACTOR!=='jacoriejay-afk')throw Error('Unapproved qualification host');
 const [job,scan,permit,authorization,budget,fixture]=process.argv.slice(2);
 if(![job,scan,permit].every(v=>uuid.test(v??''))||![authorization,budget,fixture].every(v=>hex.test(v??'')))throw Error('Unapproved qualifier identity');
 const key=e.SUPABASE_SERVICE_ROLE_KEY,apiKey=e.OPENAI_API_KEY;
 if(!isolatedWorkerBindingMatches(e.NEXT_PUBLIC_SUPABASE_URL,isolatedProjectRef,key)||typeof apiKey!=='string'||!apiKey||apiKey.length>512||/\s/.test(apiKey))throw Error('Unapproved qualifier credentials');
 const channel=await createRoleChannel(e.HOOPCHECK_STORY_PAID_AUDIO_QUAL_DB_URL);
 let broker,video,thumbnail,stopped=false,result;
 try{
  const admission=await channel.query(READ_SQL,[permit,job,scan,authorization,budget,fixture]);
  const bound=admission.rows.length===1?validateAdmission(admission.rows[0].admission,{permit,job,scan,authorization,budget,fixture}):null;
  if(!bound)throw Error('No exact unused synthetic audio qualification permit');
  const {claim,approval}=bound;
  broker=createStoryPaidAudioQualificationBroker({claim,approval,query:channel.query,assertRoleBinding:async(role,id)=>role===ROLE&&id.permit_id===permit&&id.job_id===job&&id.scan_id===scan&&id.authorization_sha256===authorization&&id.provider_budget_sha256===budget&&id.fixture_evidence_sha256===fixture});
  if(!await broker.assertCurrent(claim,approval))throw Error('Qualification held');
  ({video,thumbnail}=await fetchScanMedia(isolatedProjectOrigin,key,claim));
  if(!Buffer.isBuffer(video)||!Buffer.isBuffer(thumbnail)||sha(video)!==claim.video_sha256||sha(thumbnail)!==claim.thumbnail_sha256||!await broker.assertCurrent(claim,approval))throw Error('Changed qualification output');
  result=await reviewStoryAudioEvidence({claim,video,approval,apiKey,request:route('https://api.openai.com/v1/responses',fetch),reserve:broker.reserve,settle:broker.settle,assertCurrent:broker.assertCurrent,reviewTranscript:async input=>{
   if(input?.model!=='omni-moderation-latest'||input.input?.type!=='text'||!hex.test(input.input_sha256??'')||!hex.test(input.audio_receipt_sha256??'')||![1,2].includes(input.channel_sequence))return {state:'uncertain',input_sha256:input?.input_sha256};
   const bind=x=>Object.freeze({...x,channel_sequence:input.channel_sequence,audio_receipt_sha256:input.audio_receipt_sha256});
   const reviewer=createStorySupplementalReviewer({claim,approval:{...approval,scope:'story-supplemental-review',max_requests:1},apiKey,request:route('https://api.openai.com/v1/moderations',fetch),reserve:x=>broker.reserveTranscript(bind(x)),settle:x=>broker.settleTranscript(bind(x)),assertCurrent:()=>broker.assertCurrent(claim,approval)});
   return reviewer(input);
  }});
 }finally{video?.fill(0);thumbnail?.fill(0);if(broker)stopped=await broker.stop();await channel.close();}
 if(!stopped||result?.publication_authorized!==false||!hex.test(result.evidence_sha256??'')||!['audio_candidate','flagged','held'].includes(result.state))throw Error('Audio qualification held or stop unconfirmed');
 console.log('story_paid_audio_qual: '+result.state+' evidence_sha256='+result.evidence_sha256+' stopped=true publication=false');
 if(result.state==='held')process.exitCode=1;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)try{await main();}catch{console.error('story_paid_audio_qual: held; reconcile exact permit before any retry');process.exitCode=1;}
