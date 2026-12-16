import assert from "node:assert/strict";
import { test } from "node:test";
import { createCameraRecordingLease } from "../src/native/cameraRecordingLease.ts";

test("rapid release waits for native start and duplicate stops do not cross the bridge", ({mock}) => {
  mock.timers.enable({apis:["setTimeout","Date"],now:1_000});
  let stops=0, failures=0;
  const lease=createCameraRecordingLease(()=>stops++,()=>failures++);
  lease.requestStop();lease.requestStop();
  mock.timers.tick(349);assert.equal(stops,0);
  mock.timers.tick(1);assert.equal(stops,1);
  lease.requestStop(true);lease.finish();
  mock.timers.tick(6_000);assert.deepEqual([stops,failures],[1,0]);
});

test("an OS interruption accelerates a queued stop without a second native call", ({mock}) => {
  mock.timers.enable({apis:["setTimeout","Date"],now:1_000});
  let stops=0, failures=0;
  const lease=createCameraRecordingLease(()=>stops++,()=>failures++);
  lease.requestStop();lease.requestStop(true);
  assert.equal(stops,1);
  mock.timers.tick(5_000);assert.deepEqual([stops,failures],[1,1]);
  lease.finish();mock.timers.tick(5_000);
  assert.deepEqual([stops,failures],[1,1]);
});

test("finishing before a deferred stop prevents the stale command", ({mock}) => {
  mock.timers.enable({apis:["setTimeout","Date"],now:1_000});
  let calls=0;
  const lease=createCameraRecordingLease(()=>calls++,()=>calls++);
  lease.requestStop();lease.finish();lease.requestStop(true);
  mock.timers.tick(6_000);assert.equal(calls,0);
});
