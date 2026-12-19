import assert from "node:assert/strict";
import { test } from "node:test";
import { createCameraRecordingLease, createNativeCameraCaptureGate } from "../src/native/cameraRecordingLease.ts";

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

test("a stopped/timed-out recording cannot authorize a second native CameraView until settlement",({mock})=>{
 mock.timers.enable({apis:["setTimeout","Date"]});
 const gate=createNativeCameraCaptureGate(),first=gate.acquire();
 let calls=0;
 const lease=createCameraRecordingLease(()=>calls++,()=>first.interrupt());
 assert.ok(first.canAdopt());
 lease.requestStop();
 mock.timers.tick(350);
 mock.timers.tick(5000);
 assert.equal(calls,1);
 assert.equal(first.canAdopt(),false);
 assert.equal(gate.acquire(),null,"timeout and even UI dismissal are not native settlement");
 lease.finish();first.finish();
 const next=gate.acquire();
 assert.ok(next?.canAdopt());
 first.finish();
 assert.ok(next.canAdopt(),"late first cleanup cannot release the next owner");
 assert.equal(gate.acquire(),null);
 next.finish();
});
test("interruption rejects an already captured photo after returning to the foreground, until native settles",()=>{
 const gate=createNativeCameraCaptureGate(),photo=gate.acquire();
 photo.interrupt();
 assert.equal(photo.canAdopt(),false);
 assert.equal(gate.acquire(),null);
 photo.finish();
 assert.ok(gate.acquire()?.canAdopt());
});
