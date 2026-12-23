import assert from "node:assert/strict";
import { test } from "node:test";
import { scopedReadDeadline } from "../src/native/scopedReadDeadline.ts";

test("independent deadlines preserve siblings and cancel uncooperative reads", async () => {
  const parent = new AbortController();
  let shortSignal, longSignal, completeLong;
  const short = scopedReadDeadline(signal => { shortSignal=signal; return new Promise(()=>{}); }, parent.signal, 10);
  const long = scopedReadDeadline(signal => { longSignal=signal; return new Promise(resolve=>{completeLong=resolve;}); }, parent.signal, 500);
  await assert.rejects(short);
  assert.equal(shortSignal.aborted, true);
  assert.equal(longSignal.aborted, false);
  assert.equal(parent.signal.aborted, false);
  completeLong("verified");
  assert.equal(await long, "verified");
});
test("parent cancellation aborts every child, pre-abort prevents request, and fresh scope works", async () => {
  const parent = new AbortController();
  const signals=[];
  const read = signal => {signals.push(signal);return new Promise(()=>{});};
  const a=scopedReadDeadline(read,parent.signal,500);
  const b=scopedReadDeadline(read,parent.signal,500);
  await Promise.resolve();
  parent.abort();
  const settled=await Promise.allSettled([a,b]);
  assert.deepEqual(settled.map(row=>row.status),["rejected","rejected"]);
  assert.ok(signals.every(signal=>signal.aborted));
  await assert.rejects(scopedReadDeadline(read,parent.signal,500));
  assert.equal(signals.length,2);
  assert.equal(await scopedReadDeadline(async()=>42,new AbortController().signal,500),42);
});
