import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {protectedHostedUploadWiring as run} from "./protected-hosted-upload-wiring.mjs";
import {runReviewedReelUpload as worker} from "../../../approved-main/lib/hoopreels/reviewed-media-worker.mjs";
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const reel=id(1), fence=id(2), approvedRunId="123456789";
const sha="1ab07d24dcfd776c23afe8ee4c5da43d9bf5177e572dccfe4dcd58e68258e78f";
const b64=readFileSync(new URL("./synthetic-fixture.b64",import.meta.url),"utf8");
const binding={reel,fence,holder:approvedRunId,bucket:"hoopreels-private-drafts",path:id(3)+"/"+id(4)+".mp4",objectId:id(5),version:id(6),
 updatedAt:"2026-12-21T05:59:25.682582Z",size:2207,mime:"video/mp4",approvedSha:sha};
function fixture(o={}){
 const trace=[];let n=0,current="claimed";
 const stamp=()=>"2026-12-21T06:45:30."+String(811001+n).padStart(6,"0")+"Z";
 const f=async()=>run({reel,approvedRunId,worker,assertCurrent:()=>true,freshGithubOidc:async()=>"fixture.test.token",
   inspectVideoBytes:async()=>{trace.push("decode");return {state:"verified",sha256:sha,duration_ms:1000,width:64,height:64,audio:false};},
   claimLaunch:async b=>{assert.deepEqual(b,{operation:"claim_launch",reel,fence});trace.push("permit");return o.unconfirmed?"held":"launch_committed";},
   verifiedMuxTestProvider:{environment:"imgi34",isTestOnly:true,provider:{
      create:async()=>{trace.push("post");return {uploadId:"fixture_upload_01",url:"https://example.invalid/fixture"};},
      transfer:async()=>{trace.push("put");return true;}
   }},
   request:async (url,init)=>{
    const data=JSON.parse(init.body);assert.equal(data.reel,reel);
    if(data.operation==="prepare"){trace.push("setup");return Response.json({state:"prepared",work:{state:"claimed",reel,fence,updatedAt:stamp()}});}
    if(data.operation==="read_verified_fixture"){trace.push("exact-read");return Response.json({state:"verified",binding:{...binding,...o.binding},fixture:b64});}
    assert.equal(data.expected,current);assert.equal(data.expectedAt,stamp());
    if(o.casLost)throw Error("uncertain response");
    current=data.next;trace.push(current);n++;
    return Response.json({state:"advanced",work:{state:current,reel,fence,updatedAt:stamp()}});
   }});
 return {trace,f};
}
test("reviewed upload code connects through the Test relay, exact bytes and broker before any provider I/O",async()=>{
 const t=fixture();assert.equal(await t.f(),"transferred");
 assert.deepEqual(t.trace,["setup","exact-read","decode","permit","creating","post","issued","transferring","put","transferred"]);});
test("unknown permit/CAS or wrong signed fixture prevents any provider I/O",async()=>{for(const v of [{unconfirmed:true},{casLost:true},{binding:{holder:"888"}}]){const t=fixture(v);await assert.rejects(t.f());assert(!t.trace.includes("post")&&!t.trace.includes("put"));}});
