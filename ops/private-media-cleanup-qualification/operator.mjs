// Protected Test operator only. No hosted actions occur on import.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import {dirname,resolve} from "node:path";

const root=dirname(fileURLToPath(import.meta.url));
const project="oibsppyngtbfaitlxlvl";
const sqlHash="ac58ea4686b758715cec22dd34e336f6ee897738b6e05da52cd698bbea1676d0";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha=/^[a-f0-9]{40}$/;
const hash=x=>createHash("sha256").update(x).digest("hex");
const fail=()=>{throw Error("Protected operator procedure held");};
const requireProof=x=>{if(!x)fail();};
const quote=x=>"'"+String(x).replaceAll("'","''")+"'";
export function bindingOf(b){
 requireProof(b&&b.project===project&&uuid.test(b.runId)&&uuid.test(b.fence)&&uuid.test(b.ownerId)&&
  sha.test(b.revision)&&typeof b.githubRun==="string"&&/^[1-9][0-9]{0,19}$/.test(b.githubRun));
 return {project,runId:b.runId,fence:b.fence,ownerId:b.ownerId,revision:b.revision,githubRun:b.githubRun};
}
function evidenceOf(raw,b,kind,now=Date.now()){
 const e=JSON.parse(raw);
 requireProof(e&&Object.keys(b).every(k=>e[k]===b[k])&&typeof e.verifiedAt==="string"&&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(e.verifiedAt));
 const at=Date.parse(e.verifiedAt);
 requireProof(Number.isFinite(at)&&at<=now&&now-at<=300000);
 if(kind==="drain")requireProof(e.providerWritersDrained===true&&typeof e.reference==="string"&&e.reference.length>0);
 else{
  requireProof(e.providerWritersDrained===true&&Array.isArray(e.objects)&&e.objects.length===4);
  for(const o of e.objects)requireProof(o&&["hoop-dm-media","hoopchat-group-private"].includes(o.bucket)&&
   typeof o.path==="string"&&o.path.length>0&&o.path.length<=1024&&/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(o.path) && !o.path.split("/").some(x=>x==="."||x===".."||x==="")&&
   uuid.test(o.id)&&typeof o.version==="string"&&o.version.length<=256&&/^[A-Za-z0-9._:-]+$/.test(o.version)&&
   o.independent_absent===true);
  requireProof(new Set(e.objects.map(o=>JSON.stringify([o.bucket,o.path]))).size===4);
 }
 return {e,hash:hash(raw)};
}
const guard="DO $guard$ BEGIN IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033' THEN RAISE EXCEPTION 'Isolated Test cluster required'; END IF; END $guard$;";
const rpc="public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)";
export function buildSql(op,b,rawEvidence=null,now=Date.now()){
 b=bindingOf(b);
 const candidate=readFileSync(resolve(root,"qualification-review-only.sql"),"utf8");
 requireProof(hash(candidate)===sqlHash&&candidate.endsWith("ROLLBACK;\n"));
 if(op==="install"){
  const grant="GRANT EXECUTE ON FUNCTION "+rpc+" TO service_role;";
  requireProof(candidate.split(grant).length===2);
  // The repository candidate stays rollback-only. The protected installation
  // omits the grant and commits only in this operator's authenticated session.
  return candidate.replace(grant,"-- Grant withheld until the ready transaction.").replace(/ROLLBACK;\s*$/,"COMMIT;\n");
 }
 const match="run_id="+quote(b.runId)+"::uuid AND fence="+quote(b.fence)+"::uuid AND owner_id="+
  quote(b.ownerId)+"::uuid AND revision="+quote(b.revision)+" AND github_run="+quote(b.githubRun);
 const start="BEGIN;\nSET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='20s'; SET LOCAL standard_conforming_strings=on;\n"+guard+
  "\nSELECT hc_media_qual_private.lock_exclusive();\n";
 const bound="DO $x$ BEGIN IF NOT EXISTS(SELECT FROM hc_media_qual_private.permit WHERE "+match+
  ") THEN RAISE EXCEPTION 'Bound permit required'; END IF; END $x$;\n";
 const finish="COMMIT;\n";
 if(op==="inspect")return start+bound+
  "SELECT jsonb_build_object('phase',p.phase,'expiresAt',p.expires_at,'frozenAt',p.frozen_at,"+
  "'grant',has_function_privilege('service_role',"+quote(rpc)+",'EXECUTE'),"+
  "'journal', (SELECT count(*) FROM hc_media_qual_private.objects o WHERE o.run_id=p.run_id)) "+
  "FROM hc_media_qual_private.permit p WHERE "+match+";\nROLLBACK;\n";
 if(op==="prepare")return start+
  "INSERT INTO hc_media_qual_private.permit(run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase) VALUES ("+
  [b.runId,b.fence,b.ownerId,b.revision,b.githubRun].map(quote).join(",")+
  ",clock_timestamp()+interval '15 minutes',true,'prepared');\n"+
  "DO $x$ BEGIN IF NOT hc_media_qual_private.inventory_ok("+quote(b.ownerId)+"::uuid) THEN RAISE EXCEPTION 'Exact linked and orphan fixtures required'; END IF; END $x$;\n"+finish;
 if(op==="ready"){
  const {e,hash:h}=evidenceOf(rawEvidence,b,"drain",now);
  return start+bound+"DO $x$ DECLARE p hc_media_qual_private.permit; BEGIN "+
   "SELECT * INTO STRICT p FROM hc_media_qual_private.permit WHERE "+match+" FOR UPDATE; "+
   "IF p.phase<>'prepared' OR "+quote(e.verifiedAt)+"::timestamptz<p.frozen_at OR "+
   quote(e.verifiedAt)+"::timestamptz>clock_timestamp() OR "+
   quote(e.verifiedAt)+"::timestamptz<clock_timestamp()-interval '5 minutes' OR "+
   "NOT hc_media_qual_private.inventory_ok(p.owner_id) THEN RAISE EXCEPTION 'Post-freeze drain and inventory required'; END IF; "+
   "UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence="+quote(h)+" WHERE "+match+"; END $x$;\n"+
   "GRANT EXECUTE ON FUNCTION "+rpc+" TO service_role;\n"+finish;
 }
 if(op==="hold")return start+bound+
  "REVOKE EXECUTE ON FUNCTION "+rpc+" FROM PUBLIC,anon,authenticated,service_role;\n"+
  "UPDATE hc_media_qual_private.permit SET phase='held' WHERE "+match+
  " AND phase IN ('prepared','ready','active','verified');\n"+finish;
 if(op==="recover"){
  const {e,hash:h}=evidenceOf(rawEvidence,b,"absence",now);
  const list=quote(JSON.stringify(e.objects.map(({bucket,path,id,version,independent_absent})=>
   ({bucket,path,id,version,independent_absent}))))+"::jsonb";
  return start+bound+"DO $x$ DECLARE p hc_media_qual_private.permit; BEGIN "+
   "SELECT * INTO STRICT p FROM hc_media_qual_private.permit WHERE "+match+" FOR UPDATE; "+
   "IF p.phase<>'held' OR "+quote(e.verifiedAt)+"::timestamptz<p.frozen_at OR "+
   quote(e.verifiedAt)+"::timestamptz>clock_timestamp() OR "+
   quote(e.verifiedAt)+"::timestamptz<clock_timestamp()-interval '5 minutes' OR "+
   "(SELECT count(*) FROM hc_media_qual_private.objects WHERE run_id=p.run_id)<>4 OR "+
   "(SELECT count(*) FROM jsonb_to_recordset("+list+") AS x(bucket text,path text,id uuid,version text,independent_absent boolean) "+
   "JOIN hc_media_qual_private.objects o ON o.run_id=p.run_id AND (o.bucket,o.path,o.id,o.version)=(x.bucket,x.path,x.id,x.version) "+
   "WHERE x.independent_absent IS TRUE AND hc_media_qual_private.fixture_kind(o.bucket,o.path,o.id,o.version,p.owner_id)=o.fixture_kind)<>4 OR "+
   "EXISTS(SELECT FROM storage.objects s WHERE s.bucket_id IN ('hoop-dm-media','hoopchat-group-private') "+
   "AND hc_media_qual_private.belongs(s.bucket_id,s.name,s.owner_id,p.owner_id)) "+
   "THEN RAISE EXCEPTION 'Independent exact absence evidence required'; END IF; "+
   "UPDATE hc_media_qual_private.objects SET state='verified' WHERE run_id=p.run_id; "+
   "UPDATE hc_media_qual_private.permit SET phase='retired',recovery_evidence="+quote(h)+" WHERE "+match+"; END $x$;\n"+
   "REVOKE EXECUTE ON FUNCTION "+rpc+" FROM PUBLIC,anon,authenticated,service_role;\n"+finish;
 }
 if(op==="uninstall"||op==="uninstall-empty")return start+
  "DO $x$ BEGIN IF "+
  (op==="uninstall"?"NOT EXISTS(SELECT FROM hc_media_qual_private.permit WHERE "+match+" AND phase='retired') "+
   "OR EXISTS(SELECT FROM hc_media_qual_private.permit WHERE phase<>'retired') ":
   "EXISTS(SELECT FROM hc_media_qual_private.permit) OR EXISTS(SELECT FROM hc_media_qual_private.objects) ")+
  
  "OR NOT hc_media_qual_private.hooks_ok() OR has_function_privilege('service_role',"+quote(rpc)+",'EXECUTE') "+
  "THEN RAISE EXCEPTION 'Retired and revoked permit required'; END IF; END $x$;\n"+
  "DROP TRIGGER hc_media_qual_storage ON storage.objects;\n"+
  "DROP TRIGGER hc_media_qual_dm ON hoop_dm_private.message_attachments;\n"+
  "DROP TRIGGER hc_media_qual_group ON hoopcheck_private_group.media;\n"+
  "DROP TRIGGER hc_media_qual_dm_message ON hoop_dm_private.messages;\n"+
  "DROP TRIGGER hc_media_qual_group_message ON hoopcheck_private_group.messages;\n"+
  "DROP TRIGGER hc_media_qual_dm_conversation ON hoop_dm_private.conversations;\n"+
  "DROP TRIGGER hc_media_qual_group_parent ON hoopcheck_private_group.groups;\n"+
  "DROP TRIGGER hc_media_qual_group_member ON hoopcheck_private_group.members;\n"+
  "DROP FUNCTION "+rpc+";\n"+finish;
 fail();
}
function command(exe,args,input){
 const r=spawnSync(exe,args,{input,encoding:"utf8",maxBuffer:2*1024*1024,timeout:120000});
 requireProof(!r.error&&r.status===0);return r.stdout;
}
function verifyRun(b){
 const base="repos/jacoriejay-afk/Hoopcheck/";
 const run=JSON.parse(command("gh",["api",base+"actions/runs/"+b.githubRun]));
 const pending=JSON.parse(command("gh",["api",base+"actions/runs/"+b.githubRun+"/pending_deployments"]));
 const main=JSON.parse(command("gh",["api",base+"git/ref/heads/main"]));
 const path=".github/workflows/private-media-qualification.yml";
 requireProof(run.event==="workflow_dispatch"&&run.run_attempt===1&&run.head_branch==="main"&&
  run.head_sha===b.revision&&main.object?.sha===b.revision&&
  (run.path===path||run.path===path+"@refs/heads/main")&&
  ["waiting","pending","queued"].includes(run.status)&&Array.isArray(pending)&&
  pending.some(x=>x.environment?.name==="hoopcheck-privacy-isolated"));
}
function main(){
 const [op,file,...flags]=process.argv.slice(2);
 requireProof(["install","prepare","ready","hold","recover","uninstall","uninstall-empty","inspect"].includes(op)&&file);
 const b=bindingOf(JSON.parse(readFileSync(file,"utf8")));
 const head=command("git",["-C",root,"rev-parse","HEAD"]).trim();
 requireProof(head===b.revision&&process.env.PGSERVICE);
 if(op!=="inspect")requireProof(flags.includes("--execute")&&flags.includes("--confirm-test-owned"));
 if(["install","prepare","ready"].includes(op))verifyRun(b);
 let evidence=null;
 if(op==="ready"||op==="recover"){
  const i=flags.indexOf("--evidence");requireProof(i>=0&&flags[i+1]&&
   flags.includes(op==="ready"?"--confirm-provider-drain":"--confirm-provider-absence"));
  evidence=readFileSync(flags[i+1],"utf8");
 }
 const sql=buildSql(op,b,evidence);
 const out=command("psql",["-X","-q","-A","-t","-v","ON_ERROR_STOP=1"],sql);
 process.stdout.write(op==="inspect"?out:"Protected operator step completed.\n");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{main();}catch{process.stderr.write("Protected operator procedure held. Inspect through the approved operator channel.\n");process.exitCode=1;}
}

