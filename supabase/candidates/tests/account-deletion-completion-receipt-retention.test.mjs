import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('held-by-default, minimally scoped retention purges only due opaque receipts',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role;create schema hoopcheck_deletion_private;grant usage on schema hoopcheck_deletion_private to anon,authenticated,service_role;');
  await db.exec(await readFile(new URL('../account_deletion_completion_receipt_retention_review_only.sql',import.meta.url),'utf8'));
  const s='hoopcheck_deletion_private',table=`${s}.minimized_completion_receipts`,gate=`${s}.completion_receipt_retention_gate`;
  const total=async()=>(await db.query(`select count(*)::integer as n from ${table}`)).rows[0].n;
  const erase=async(n)=>(await db.query(`select ${s}.purge_due_completion_receipts($1) as n`,[n])).rows[0].n;
  assert.deepEqual((await db.query("select column_name from information_schema.columns where table_schema=$1 and table_name='minimized_completion_receipts' order by ordinal_position",[s])).rows.map(r=>r.column_name),['receipt_id','completed_at','policy_version']);
  await assert.rejects(erase(1),e=>e.code==='42501');
  await db.exec(`delete from ${gate}`);
  await assert.rejects(erase(1),e=>e.code==='42501');
  await db.exec(`insert into ${gate} values (true,true)`);
  for(const role of ['anon','authenticated','service_role']){
   for(const sql of [`select ${s}.purge_due_completion_receipts(1)`,`select * from ${table}`,`delete from ${table}`,`update ${gate} set purge_enabled=true`]){
    await db.exec(`set role ${role}`);
    await assert.rejects(db.query(sql),e=>e.code==='42501');
    await db.exec('reset role');
   }
  }
  for(const limit of [null,0,101,-1])await assert.rejects(erase(limit),e=>e.code==='22023');
  await db.exec("set time zone 'America/New_York'; begin");
  await db.exec(`insert into ${table}(completed_at,policy_version)
   select transaction_timestamp()-interval '2160 hours'+x,'fixture_v1'
   from unnest(array[interval '-10 minutes',interval '-1 microsecond',interval '0',interval '1 microsecond',interval '1 day']) x`);
  assert.equal(await erase(2),2);
  assert.equal(await total(),3);
  assert.equal((await db.query(`select count(*)::integer as n from ${table} where completed_at=transaction_timestamp()-interval '2160 hours'`)).rows[0].n,1);
  assert.equal(await erase(100),1);
  assert.equal(await erase(100),0);
  assert.equal(await total(),2);
  await db.exec('rollback');
  assert.equal(await total(),0);
 } finally {await db.close();}
});
