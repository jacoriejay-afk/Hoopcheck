// Isolated native role-session composition. No runtime entry, implicit secrets,
// production fallback, persistent role grant, or provider requests. A protected
// broker must supply a verified pin and exact DB connection factory.
import {STORY_SUPPLEMENTAL_NATIVE_SQL as sql} from './story-supplemental-native-broker.mjs';
const PROJECT='oibsppyngtbfaitlxlvl';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,sha=/^[a-f0-9]{64}$/;
const roleConfig=Object.freeze({
 hoopcheck_story_supplemental_executor:Object.freeze({set:'SET LOCAL ROLE hoopcheck_story_supplemental_executor',allowed:[sql.begin,sql.check,sql.caption,sql.reserve,sql.settle]}),
 hoopcheck_story_supplemental_stopper:Object.freeze({set:'SET LOCAL ROLE hoopcheck_story_supplemental_stopper',allowed:[sql.stop]}),
 hoopcheck_story_machine_moderator:Object.freeze({set:'SET LOCAL ROLE hoopcheck_story_machine_moderator',allowed:[sql.finish]})
});
const fail=()=>Error('Isolated supplemental native connection held');
const valid=x=>[x?.permit_id,x?.job_id,x?.scan_id,x?.fence].every(v=>UUID.test(v??''))&&[x?.video_sha256,x?.thumbnail_sha256,x?.source_sha256].every(v=>sha.test(v??''));
function exactParams(pin,statement,p){
 if(!Array.isArray(p))return false;
 const base=[pin.permit_id,pin.job_id,pin.scan_id,pin.video_sha256],bound=[pin.job_id,pin.scan_id,pin.fence,pin.video_sha256,pin.thumbnail_sha256,pin.source_sha256];
 const matches=a=>a.every((v,i)=>v===p[i]);
 if(statement===sql.check)return p.length===6&&matches(bound);
 if(statement===sql.begin||statement===sql.stop)return p.length===4&&matches(base);
 if(statement===sql.caption)return p.length===5&&matches(base)&&sha.test(p[4]??'');
 if(statement===sql.finish)return p.length===8&&matches(bound.slice(0,5))&&sha.test(p[5]??'')&&['flagged','incomplete'].includes(p[6])&&['flagged','incomplete','no_audio'].includes(p[7]);
 if(![sql.reserve,sql.settle].includes(statement)||p.length!==(statement===sql.reserve?7:9)||!matches(base)||!Number.isSafeInteger(p[4])||p[4]<1||p[4]>pin.max_requests||!sha.test(p[5]??'')||!['image_url','text'].includes(p[6]))return false;
 return statement===sql.reserve||['review','no_signal'].includes(p[7])&&sha.test(p[8]??'');
}
export function createStorySupplementalIsolatedSessions({pin,connectionUrl,connect,verifyPin,now=Date.now}={}){
 if(pin?.project!==PROJECT||pin.scope!=='story-supplemental-review'||pin.test_only!==true||!valid(pin)||
 !Number.isSafeInteger(pin.max_requests)||pin.max_requests<1||pin.max_requests>481||!Number.isFinite(Date.parse(pin.expires_at))||
 typeof connect!=='function'||typeof verifyPin!=='function'||typeof now!=='function'||typeof connectionUrl!=='string')throw fail();
 const u=new URL(connectionUrl);
 if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='db.'+PROJECT+'.supabase.co'||u.port&&u.port!=='5432'||u.pathname!=='/postgres'||u.search||u.hash||decodeURIComponent(u.username)!=='hoopcheck_story_scan_login'||!u.password)throw fail();
 const p=Object.freeze({...pin});let closed=false,db=null;
 const eligible=async(role,identity)=>{
  if(closed||!Object.hasOwn(roleConfig,role)||!valid(identity)||!['permit_id','job_id','scan_id','fence','video_sha256','thumbnail_sha256','source_sha256'].every(k=>identity[k]===p[k]))return false;
  const expiry=Date.parse(p.expires_at),time=now();
  // Independent stop remains eligible for a bounded reconciliation window;
  // no scan, caption, provider reservation or finish after the expiry.
  return time<expiry+(role==='hoopcheck_story_supplemental_stopper'?300000:0)&&await verifyPin(p,role)===true&&now()<expiry+(role==='hoopcheck_story_supplemental_stopper'?300000:0)&&!closed;
 };
 const identity={permit_id:p.permit_id,job_id:p.job_id,scan_id:p.scan_id,fence:p.fence,video_sha256:p.video_sha256,thumbnail_sha256:p.thumbnail_sha256,source_sha256:p.source_sha256};
 function handle(role){
  return async(statement,params)=>{
   if(!roleConfig[role].allowed.includes(statement)||!exactParams(p,statement,params)||!await eligible(role,identity))return {rows:[{accepted:false}]};
   if(!db)db=connect({host:u.hostname,port:5432,database:'postgres',user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),ssl:'verify-full',max:1,prepare:false,connect_timeout:5,idle_timeout:10});
   if(!db||typeof db.begin!=='function'||typeof db.end!=='function')throw fail();
   const result=await db.begin(async tx=>{
    if(!await eligible(role,identity))return [{accepted:false}];
    await tx.unsafe("SET LOCAL statement_timeout = '4s'");
    await tx.unsafe(roleConfig[role].set);
    const actual=await tx.unsafe('SELECT current_user AS effective_role,session_user AS login_role,current_database() AS database_name');
    if(!Array.isArray(actual)||actual.length!==1||actual[0]?.effective_role!==role||actual[0]?.login_role!=='hoopcheck_story_scan_login'||actual[0]?.database_name!=='postgres')throw fail();
    if(!await eligible(role,identity))return [{accepted:false}];
    return tx.unsafe(statement,params);
   });
   return {rows:Array.isArray(result)?result:[]};
  };
 }
 return Object.freeze({executorQuery:handle('hoopcheck_story_supplemental_executor'),stopperQuery:handle('hoopcheck_story_supplemental_stopper'),machineQuery:handle('hoopcheck_story_machine_moderator'),assertRoleBinding:eligible,close:async()=>{closed=true;if(db)await db.end({timeout:5});}});
}
