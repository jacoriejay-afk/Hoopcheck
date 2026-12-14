import {execFileSync} from "node:child_process";
import {createHash,randomUUID} from "node:crypto";
import {mkdtempSync,copyFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const pinned=/^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/;
const localTag=/^hoopcheck-verification-validator:local-[a-f0-9-]{36}$/;
const failure=()=>Error("Verification validator packaging or smoke test unavailable");
const root=fileURLToPath(new URL("../",import.meta.url));
const modules=["verification-video-validation.mjs","verification-video-validation-cli.mjs"];
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");

// Local packaging only. Never pull, push, download dependencies, provision a
// registry, claim a processing job, call Supabase, or configure production.
// The base must already be reviewed and present locally. Image approval is
// separate from build success; a local tag is NOT an approved worker digest.
export function buildAndSmokeValidator({base,enabled=false,run=execFileSync}={}){
 if(enabled!==true||!pinned.test(base??""))throw failure();
 const tag="hoopcheck-verification-validator:local-"+randomUUID();
 if(!localTag.test(tag))throw failure();
 let dir, built=false;
 const docker=(args,options={})=>run("docker",args,{
  timeout:120000,maxBuffer:256*1024,killSignal:"SIGKILL",stdio:["pipe","pipe","pipe"],...options
 });
 const runIsolated=(entry,args,input,timeout=100000)=>{
  const name="hoopcheck-verification-package-"+randomUUID();
  try{return docker(["run","--rm","--pull=never","--name",name,"--interactive",
   "--network=none","--read-only","--tmpfs","/tmp:rw,noexec,nosuid,nodev,size=128m",
   "--cap-drop=ALL","--security-opt=no-new-privileges","--pids-limit=64",
   "--memory=768m","--memory-swap=768m","--cpus=1","--user=65532:65532",
   "--entrypoint",entry,tag,...args],{input,timeout});}
  finally{try{docker(["rm","-f",name],{timeout:10000});}catch{/* already removed */}}
 };
 try{
  const digests=JSON.parse(docker(["image","inspect","--format","{{json .RepoDigests}}",base],{encoding:"utf8",timeout:10000}));
  if(!Array.isArray(digests)||!digests.includes(base))throw failure();
  dir=mkdtempSync(join(tmpdir(),"hc-validator-build-"));
  copyFileSync(join(root,"deploy/verification-validator/Dockerfile"),join(dir,"Dockerfile"));
  for(const name of modules)copyFileSync(join(root,"lib/native2",name),join(dir,name));
  docker(["build","--pull=false","--network=none","--no-cache","--build-arg","VALIDATOR_BASE="+base,"--tag",tag,dir],{timeout:180000,maxBuffer:1024*1024});
  built=true;
  // Prove the actual packaged files match this checkout, not merely their names.
  const sourceHashes=JSON.parse(runIsolated("node",["-e",
   'const fs=require("node:fs"),c=require("node:crypto"); console.log(JSON.stringify(process.argv.slice(1).map(p=>c.createHash("sha256").update(fs.readFileSync(p)).digest("hex"))))',
   ...modules.map(name=>"/app/lib/native2/"+name)]).toString("utf8"));
  if(!Array.isArray(sourceHashes)||sourceHashes.length!==modules.length||
   modules.some((name,i)=>hash(readFileSync(join(dir,name)))!==sourceHashes[i]))throw failure();
  // Generate nonpersonal synthetic MP4 inside the same constrained runtime.
  // Fragmented MP4 supports pipe output, but the validator expects actual
  // duration metadata; write a normal MP4 only inside the isolated tmpfs.
  const fixture=runIsolated("node",["-e",
   'const {execFileSync}=require("node:child_process");const fs=require("node:fs");const p="/tmp/fixture.mp4";execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","color=c=black:s=64x64:r=10:d=1","-c:v","libx264","-pix_fmt","yuv420p","-threads","1","-movflags","+faststart",p],{stdio:"pipe",timeout:15000});process.stdout.write(fs.readFileSync(p));'
  ],undefined,30000);
  if(!Buffer.isBuffer(fixture)||fixture.length<16||fixture.length>256*1024)throw failure();
  const cli="/app/lib/native2/verification-video-validation-cli.mjs";
  const valid=JSON.parse(runIsolated("node",[cli,"video/mp4",String(fixture.length)],fixture).toString("utf8"));
  if(valid.sha256!==hash(fixture)||valid.size!==fixture.length||valid.contentType!=="video/mp4"||
     valid.width!==64||valid.height!==64||valid.durationSeconds!==1)throw failure();
  const bad=Buffer.from("not a video");
  for(const [bytes,mime,declared] of [[bad,"video/mp4",bad.length],[fixture,"video/quicktime",fixture.length],
    [fixture,"video/mp4",fixture.length-1],[fixture.subarray(0,Math.floor(fixture.length/2)),"video/mp4",Math.floor(fixture.length/2)]]){
   let denied=false;
   try{runIsolated("node",[cli,mime,String(declared)],bytes);}
   catch(error){denied=error?.status===1&&String(error.stderr??"").trim()==="Verification validation unavailable";}
   if(!denied)throw failure();
  }
  return {state:"local_validator_smoke_passed",tag};
 }catch{
  if(built){try{docker(["image","rm",tag],{timeout:10000});}catch{/* report cleanup via operator */}}
  throw failure();
 }finally{if(dir)rmSync(dir,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==2)throw failure();
  const result=buildAndSmokeValidator({base:process.env.HOOPCHECK_VALIDATOR_APPROVED_BASE,enabled:process.env.HOOPCHECK_VALIDATOR_LOCAL_BUILD==="true"});
  console.log(JSON.stringify(result));
 }catch{console.error("Local validator packaging failed; inspect approved Docker runtime and cleanup. No approval or activation recorded.");process.exitCode=1;}
}
