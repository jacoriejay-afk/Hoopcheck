import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
const project="https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/";
const stateEndpoint=project+"reel-mux-protected-run-state", fixtureEndpoint=project+"reel-mux-protected-fixture-read";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha="1ab07d24dcfd776c23afe8ee4c5da43d9bf5177e572dccfe4dcd58e68258e78f";
const fixtureSize=2207;
const fullTime=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;
const fail=()=>Error("Protected Test runner held; read-only reconcile uncertain actions");
async function boundedJson(r){
 if(r?.status!==200||r.redirected||!r.body)throw fail();
 const max=9000,len=r.headers.get("content-length");
 if(len!==null&&(!/^\d{1,5}$/.test(len)||Number(len)>max))throw fail();
 const rd=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let s="",n=0;
 try{
  for(;;){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;if(n>max)throw fail();s+=decoder.decode(value,{stream:true});}
  const data=JSON.parse(s+decoder.decode());if(!data||typeof data!=="object"||Array.isArray(data))throw fail();return data;
 }finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
}
/** Hosted reviewed ops only. Fresh token from its pinned GitHub Actions
 * issuer helper. No secrets here, no configurable route, no provider calls.
 * Each mutating phase is attempted once. Stale loss is reconciliation only. */
export function protectedHostedReelCoordinator({reel,approvedRunId,assertCurrent,freshGithubOidc,request=fetch}={}){
 if(!uuid.test(reel??"")||!/^[1-9][0-9]{0,19}$/.test(approvedRunId??"")||![assertCurrent,freshGithubOidc,request].every(f=>typeof f==="function"))throw fail();
 const current=()=>{if(assertCurrent()!==true)throw fail();};
 let prepareTried=false,fixtureTried=false,stalled=false,work,approved,inFlight=false;
 async function call(endpoint,data){
  current();
  const token=await freshGithubOidc();
  current();
  if(typeof token!=="string"||token.length>9800||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(token))throw fail();
  const result=await boundedJson(await request(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json"},
   body:JSON.stringify(data),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(25000)}));
  current();return result;
 }
 const workProof=(w)=>w&&w.reel===reel&&uuid.test(w.fence??"")&&fullTime.test(w.updatedAt??"")&&typeof w.state==="string"&&(!work||w.fence===work.fence);
 return Object.freeze({
  // Resume the one unspent, stopped work row. No second claim or binding.
  // The live fixture broker verifies this fence against the new run pin.
  // Every state change also requires the original microsecond CAS.
  resumeClaim(){
   if(prepareTried||stalled||reel!=="54acd730-37b6-4cc8-8843-3a6c78204ef6")throw fail();
   current();prepareTried=true;
   work=Object.freeze({reel,fence:"d8ee5bf0-d382-4a77-a89b-9333657f4db5",state:"claimed",updatedAt:"2026-12-21T09:24:52.231041Z"});
   return work;
  },
  async readFixture(){
   if(stalled||work?.state!=="claimed"||fixtureTried)throw fail();
   fixtureTried=true;
   const d=await call(fixtureEndpoint,{operation:"read_verified_fixture",reel,fence:work.fence});
   const b=d.binding;
   if(d.state!=="verified"||!b||b.reel!==reel||b.fence!==work.fence||b.holder!==approvedRunId||b.approvedSha!==sha||b.size!==fixtureSize||b.mime!=="video/mp4"||
     b.bucket!=="hoopreels-private-drafts"||!uuid.test(b.objectId??"")||!uuid.test(b.version??"")||!fullTime.test(b.updatedAt??"")||
     typeof b.path!=="string"||!b.path.endsWith(".mp4")||b.path.slice(0,-4).split("/").length!==2||
     !b.path.slice(0,-4).split("/").every(s=>uuid.test(s))||
     typeof d.fixture!=="string"||d.fixture.length>3000||!/^[0-9A-Za-z+/]+={0,2}$/.test(d.fixture))throw fail();
   const bytes=Buffer.from(d.fixture,"base64");
   if(bytes.length!==fixtureSize||bytes.toString("base64")!==d.fixture||createHash("sha256").update(bytes).digest("hex")!==sha)throw fail();
   approved=Object.freeze({...b});
   return {bytes,binding:approved};
  },
  async advance(expected,next,value=null,extra=null){
   if(stalled||inFlight||!approved||!work||work.state!==expected)throw fail();
   inFlight=true;
   try{
    const d=await call(stateEndpoint,{operation:"advance",reel,fence:work.fence,expected,expectedAt:work.updatedAt,next,value,extra});
    if(d.state!=="advanced"||!workProof(d.work)||d.work.state!==next||d.work.updatedAt===work.updatedAt)throw fail();
    work=Object.freeze({...d.work});return true;
   }catch{stalled=true;throw fail();}
   finally{inFlight=false;}
  }
 });
}
