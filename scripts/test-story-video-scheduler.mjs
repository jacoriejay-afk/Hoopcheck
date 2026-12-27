import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
// Scheduler contract for .github/workflows/story-video-worker.yml, in the
// style of test-isolated-worker-bindings.mjs: the workflow and the two
// worker sources are read as text and their joint contract is asserted.
// The workflow ships with this test; the worker sources normally sit in the
// same checkout. HOOPCHECK_REPO_ROOT lets an out-of-tree run point at a
// checkout without moving files.
const here=new URL("../",import.meta.url);
const repoRoot=process.env.HOOPCHECK_REPO_ROOT?new URL("file://"+process.env.HOOPCHECK_REPO_ROOT.replace(/\/?$/,"/")):here;
const workflow=readFileSync(new URL(".github/workflows/story-video-worker.yml",here),"utf8");
const inspection=readFileSync(new URL("scripts/run-story-video-inspection.mjs",repoRoot),"utf8");
const transcode=readFileSync(new URL("scripts/run-story-video-transcode.mjs",repoRoot),"utf8");
const isolated="oibsppyngtbfaitlxlvl",isolatedOrigin="https://"+isolated+".supabase.co",retired="vcprqpjkyubzzcjatdpx";

test("scheduler runs only from main and every path is behind a default-unset repo-variable opt-in",()=>{
 assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
 assert.ok(workflow.includes("vars.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF == '"+isolated+"'"));
 assert.ok(workflow.includes("vars.HOOPCHECK_STORY_VIDEO_ISOLATED_RUN_ENABLED == 'true'"));
 assert.ok(workflow.includes("vars.HOOPCHECK_STORY_VIDEO_PRODUCTION_RUN_ENABLED == 'true'"));
 assert.ok(workflow.includes("github.event_name == 'workflow_dispatch' && inputs.target == 'isolated'"));
 assert.ok(workflow.includes("github.event_name == 'schedule'"));
 assert.ok(workflow.includes("(github.event_name == 'workflow_dispatch' && inputs.target == 'production')"));
 assert.ok(workflow.includes("- cron: '11,41 * * * *'"));
 assert.ok(!workflow.includes(retired));
});

// Mirror of the job-level if: expression above. The fragment assertions in
// the previous test pin this mirror to the shipped text; if either drifts,
// one of the two tests fails.
const jobRuns=({event,target,isolatedRefOk,isolatedRun,productionRun})=>
 (event==="workflow_dispatch"&&target==="isolated"&&isolatedRefOk&&isolatedRun)||
 ((event==="schedule"||(event==="workflow_dispatch"&&target==="production"))&&productionRun);
test("disabled no-op: with the opt-ins unset the job is skipped for every event and target",()=>{
 const unset={isolatedRefOk:false,isolatedRun:false,productionRun:false};
 for(const attempt of [{event:"workflow_dispatch",target:"isolated"},{event:"workflow_dispatch",target:"production"},{event:"schedule",target:"production"}])
  assert.equal(jobRuns({...attempt,...unset}),false,JSON.stringify(attempt));
 const iso={isolatedRefOk:true,isolatedRun:true,productionRun:false};
 assert.equal(jobRuns({event:"workflow_dispatch",target:"isolated",...iso}),true);
 assert.equal(jobRuns({event:"workflow_dispatch",target:"production",...iso}),false);
 assert.equal(jobRuns({event:"schedule",target:"production",...iso}),false);
 const prod={isolatedRefOk:false,isolatedRun:false,productionRun:true};
 assert.equal(jobRuns({event:"workflow_dispatch",target:"isolated",...prod}),false);
 assert.equal(jobRuns({event:"workflow_dispatch",target:"production",...prod}),true);
 assert.equal(jobRuns({event:"schedule",target:"production",...prod}),true);
 // The isolated ref check is conjunctive: run flag alone never suffices.
 assert.equal(jobRuns({event:"workflow_dispatch",target:"isolated",isolatedRefOk:false,isolatedRun:true,productionRun:false}),false);
});

test("steps run inspection strictly before transcode, and no other worker runs",()=>{
 const runs=[...workflow.matchAll(/node scripts\/[\w.-]+/g)].map(m=>m[0]);
 assert.deepEqual(runs,["node scripts/run-story-video-inspection.mjs","node scripts/run-story-video-transcode.mjs"]);
 assert.ok(workflow.indexOf("run-story-video-inspection")<workflow.indexOf("run-story-video-transcode"));
 // Never scheduled here: the exact-cleanup one-shot, the group video
 // worker, and any Mux Test entrypoint.
 for(const forbidden of ["run-story-video-cleanup-worker","run-scoped-group-video-worker","run-story-mux","story-mux-paid-smoke","test-story-mux"])
  assert.ok(!workflow.includes(forbidden),forbidden);
 // A failed inspection step ends the tick: no always() bypass, no
 // continue-on-error, no retry wrapper on either worker step.
 assert.ok(!workflow.includes("continue-on-error"));
 assert.ok(!workflow.includes("if: always()"));
});

test("ticks are serialized per target and an in-flight tick is never cancelled",()=>{
 assert.ok(workflow.includes("group: story-video-worker-${{ inputs.target == 'isolated' && 'isolated' || 'production' }}"));
 assert.ok(workflow.includes("cancel-in-progress: false"));
 assert.ok(workflow.includes("environment: ${{ inputs.target == 'isolated' && 'hoopcheck-story-video-isolated' || 'hoopcheck-story-video-production' }}"));
 assert.ok(workflow.includes("permissions:\n  contents: read"));
});

test("worker-layer contract: default-off gates, exact target pins, production approval",()=>{
 for(const [source,gate,off] of [[inspection,"HOOPCHECK_VIDEO_STORY_INSPECTION_ENABLED","story_inspection: disabled"],[transcode,"HOOPCHECK_VIDEO_TRANSCODE_ENABLED","story_transcode: disabled"]]){
  assert.ok(source.includes("process.env."+gate+"!==\"true\""),gate);
  assert.ok(source.includes("console.log(\""+off+"\")"),off);
  const main=source.slice(source.indexOf("async function main()"));
  assert.ok(main.indexOf("resolveStoryWorkerTarget(process.env)")>=0);
  assert.ok(main.indexOf("resolveStoryWorkerTarget(process.env)")<main.indexOf("createClient"));
 }
 assert.ok(inspection.includes("HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL"));
 assert.ok(inspection.includes("HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL"));
 assert.ok(inspection.includes("HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED"));
 assert.ok(inspection.includes("ucbdceaieyenljcwlhnj"));
 assert.equal(workflow.split("HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL: '"+isolatedOrigin+"'").length-1,2);
 assert.equal(workflow.split("HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL: 'https://ucbdceaieyenljcwlhnj.supabase.co'").length-1,2);
 assert.equal(workflow.split("HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED: ").length-1,2);
 assert.ok(workflow.includes("inputs.target != 'isolated' && vars.HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED || 'false'"));
 assert.ok(workflow.includes("HOOPCHECK_VIDEO_STORY_INSPECTION_ENABLED: 'true'"));
 assert.ok(workflow.includes("HOOPCHECK_VIDEO_TRANSCODE_ENABLED: 'true'"));
});
 
test("lease fencing: results are acknowledged only with the claimed fence, and disabled or idle claims end the tick",()=>{
 for(const [source,claim,finish] of [[inspection,"claim_story_video_inspection_budgeted","finish_story_video_inspection"],[transcode,"claim_story_video_transcode_budgeted","finish_story_video_transcode"]]){
  assert.ok(source.includes(`client.rpc("${claim}")`),claim);
  assert.ok(!source.includes(`"${claim.replace(/_budgeted$/,"")}"`),"no legacy claim fallback");
  assert.ok(source.includes("if(environment!==undefined)resolveStoryWorkerTarget(environment);"));
  assert.ok(source.indexOf("if(!storyWorkerKeyMatches(target,key))")<source.indexOf("const client=createClient"));
  assert.ok(source.includes("[\"disabled\",\"idle\"].includes(claim.data?.state)"),claim+" disabled/idle no-op");
  assert.ok(source.includes("client.rpc(\""+finish+"\""),finish);
  assert.ok(source.includes("p_fence:"),finish+" carries the fence");
  assert.ok(source.includes("ack.data!==true"),finish+" requires an affirmative ack");
  assert.ok(source.indexOf(claim)<source.indexOf(finish),claim+" precedes "+finish);
 }
 assert.ok(inspection.includes("{p_id:lease.id,p_fence:lease.fence,p_result:result}"));
 assert.ok(transcode.includes("{p_id:j.id,p_fence:j.fence,p_result:result}"));
});

test("failure recovery: no acknowledgement and no duplicate or orphaned output when a step fails midway",()=>{
 // Transcode verifies the claimed source digest before storing anything,
 // stores only under the fence-scoped path, and acknowledges last.
 const digest=transcode.indexOf("Source digest changed.");
 const store=transcode.indexOf("await store(j.video_path");
 const finish=transcode.indexOf("client.rpc(\"finish_story_video_transcode\"");
 assert.ok(digest>-1&&store>-1&&finish>-1&&digest<store&&store<finish);
 assert.ok(transcode.includes("prefix=\"story-processed/\"+j.owner_id+\"/\"+j.id+\"/\"+j.fence+\"/\""));
 // Uploads never overwrite (upsert:false) and every stored object is
 // re-read and hash-verified before the finish acknowledgement.
 assert.ok(transcode.includes("upsert:false"));
 assert.ok(transcode.includes("await verifyStoryOutput(origin,key,path,bytes,type);"));
 assert.ok(transcode.indexOf("verifyStoryOutput")<finish);
 // Inspection downloads and inspects before it acknowledges; an
 // unconfirmed acknowledgement throws, so the lease is left to expire
 // and be re-claimed rather than double-processed.
 assert.ok(inspection.indexOf("finish_story_video_inspection")>inspection.indexOf("inspect(bytes"));
 assert.ok(inspection.includes("throw Error(\"Inspection result not confirmed.\")"));
});
