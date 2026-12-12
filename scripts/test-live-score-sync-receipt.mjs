import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const script = fileURLToPath(new URL('./live-score-sync-receipt.sh', import.meta.url));
const base = {ok:true,fixtureDate:'2026-12-11',providerSnapshotReceivedAt:'2026-12-11T09:00:00Z',providerGamesForDate:5,approvedGamesForDate:3,matchedGames:2};
function run(status, body, requested='') {
  const dir = mkdtempSync(join(tmpdir(),'hc-receipt-'));
  try {
    const file=join(dir,'body.json');
    writeFileSync(file,typeof body==='string'?body:JSON.stringify(body));
    const r=spawnSync('bash',[script,String(status),file,requested],{encoding:'utf8',timeout:5000});
    assert.ifError(r.error);
    return {code:r.status,out:r.stdout+r.stderr};
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
test('valid receipt reports only allowlisted fields',()=>{
  const r=run(200,{...base,private:'fixture-secret'}); assert.equal(r.code,0); assert.deepEqual(JSON.parse(r.out),baseWithoutOk()); assert.doesNotMatch(r.out,/fixture-secret/);
});
function baseWithoutOk(){const {ok,...rest}=base;return rest;}
test('no fixtures, no approved coverage and no mapped teams are distinct',()=>{
  for(const [counts,message] of [[{providerGamesForDate:0,approvedGamesForDate:0,matchedGames:0},/no fixtures/],[{approvedGamesForDate:0,matchedGames:0},/none are in approved/],[{matchedGames:0},/none matched/]]){const r=run(200,{...base,...counts});assert.equal(r.code,0);assert.match(r.out,message);}
});
test('missing approval count or invalid counts fail closed',()=>{
  for(const change of [{approvedGamesForDate:undefined},{approvedGamesForDate:6},{matchedGames:4},{matchedGames:-1},{matchedGames:1.5},{matchedGames:'2'},{ok:false}])assert.equal(run(200,{...base,...change}).code,1);
  assert.equal(run(200,'not-json').code,1);
});
test('coverage and quota configuration errors are safely classified',()=>{
  for(const [error,message] of [['Approved basketball coverage is not configured.',/publication rights/],['Manual recovery requires the durable provider quota guard.',/quota guard unavailable/],['Provider quota unavailable.',/quota guard unavailable/],['fixture-secret',/configuration unavailable/]]){const r=run(503,{error});assert.equal(r.code,1);assert.match(r.out,message);assert.doesNotMatch(r.out,/fixture-secret/);}
});
test('manual recovery requires exact date and explicit recovery receipt',()=>{
  assert.equal(run(200,{...base,reconciliation:true},base.fixtureDate).code,0);
  assert.equal(run(200,{...base,reconciliation:true},'2026-12-10').code,1);
  assert.equal(run(200,base,base.fixtureDate).code,1);
});
test('authorization, provider and quota failures cannot succeed',()=>{
  for(const status of [400,401,403,429,500,502,503,504]){const r=run(status,{error:'fixture-secret'});assert.equal(r.code,1);assert.doesNotMatch(r.out,/fixture-secret/);}
});
test('receipt cannot leak arbitrary strings through timestamp or accept invalid calendar dates',()=>{
  for(const change of [{providerSnapshotReceivedAt:'fixture-secret'},{providerSnapshotReceivedAt:'2026-02-30T09:00:00Z'},{providerSnapshotReceivedAt:'2026-12-11T25:00:00Z'},{fixtureDate:'2026-02-30'},{fixtureDate:'2026-13-01'}]){
    const r=run(200,{...base,...change});assert.equal(r.code,1);assert.doesNotMatch(r.out,/fixture-secret/);
  }
  assert.equal(run(200,{...base,providerSnapshotReceivedAt:'2026-12-11T09:00:00.123Z'}).code,0);
});
test('receipt is exactly one JSON object with safe integer counts',()=>{
  assert.equal(run(200,JSON.stringify({...base,providerSnapshotReceivedAt:'fixture-secret'})+'\n'+JSON.stringify(base)).code,1);
  assert.equal(run(200,{...base,providerGamesForDate:9007199254740992}).code,1);
});
