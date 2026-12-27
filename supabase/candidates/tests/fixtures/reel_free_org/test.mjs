import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {matchesFreeMuxIdentity} from './identity.mjs';
const {PGlite}=await import(process.env.PGLITE_PATH||'@electric-sql/pglite');
const db=new PGlite();
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),org='02ggfl',rev='3fc38748afead8bc22c8bb7a52f463b2563178ef',sha='a'.repeat(64),generation=id(1);
const q=async(sql,...args)=>(await db.query(sql,args)).rows;
const val=async(sql,...args)=>Object.values((await q(sql,...args))[0])[0];
const setup=async({assets=0,robots=2001,delivery=0,exclusive=true,enabled=true}={})=>{
 await db.exec("TRUNCATE reel_free_fixture.reservation,reel_free_fixture.approved_scope,reel_free_fixture.writer,reel_free_fixture.org");
 await q(`INSERT INTO reel_free_fixture.org(org_id,enabled,generation,source_sha,evidence_sha,plan,payment_present,complete_org_inventory,writer_fence_verified,directives_drained,provider_cap_verified,exclusive_mode,observed_at,expires_at,cycle_start,cycle_end,provider_assets,provider_robot_units,provider_delivery_minutes)
 VALUES($1,$2,$3,$4,$5,'free',false,true,true,true,true,$6,now()-interval '5 seconds',now()+interval '2 minutes',now()-interval '1 day',now()+interval '1 day',$7,$8,$9)`,org,enabled,generation,rev,sha,exclusive,assets,robots,delivery);
 await db.exec("INSERT INTO reel_free_fixture.writer VALUES('02ggfl','reel','82rt25',true,'fixed-60s-moderation'),('02ggfl','story','imgi34',true,'fixed-60s-moderation'),('02ggfl','group','82rt25',false,'fixed-60s-moderation')");
};
const approve=async(n,feature='reel',env='82rt25',g=generation,revision=rev,source=sha)=>q(`INSERT INTO reel_free_fixture.approved_scope(permit,org_id,generation,feature,env_id,subject,run_id,revision,source_sha,approval_sha,expires_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()+interval '1 minute')`,id(n),org,g,feature,env,id(100+n),String(900+n),revision,source,'b'.repeat(64));
const reserve=(n,feature='reel',env='82rt25',g=generation,revision=rev,source=sha)=>val('SELECT reel_free_fixture.reserve($1,$2,$3,$4,$5,$6,$7,$8,$9)',org,g,id(n),feature,env,id(100+n),String(900+n),revision,source);
const bind=n=>val('SELECT reel_free_fixture.bind($1,$2,$3,$4,$5)',id(n),String(900+n),id(100+n),sha,id(200+n));
const burn=(n,action,run=String(900+n),fence=id(200+n))=>val('SELECT reel_free_fixture.burn($1,$2,$3,$4)',id(n),run,fence,action);
const ack=(n,phase,provider)=>val('SELECT reel_free_fixture.ack($1,$2,$3,$4,$5)',id(n),String(900+n),id(200+n),phase,provider);
const release=n=>val('SELECT reel_free_fixture.release_no_effect($1,$2)',id(n),String(900+n));
try{
 await db.exec(await readFile(new URL('./fixture.sql',import.meta.url),'utf8'));
 const good={organization_id:org,organization_name:'HoopCheck',environment_id:'82rt25',environment_name:'Production',environment_type:'production',permissions:['video:read','video:write','robots:read','robots:write']};
 assert.equal(matchesFreeMuxIdentity(good,{envName:'Production'}),true);
 for(const patch of [{organization_id:'wrong'},{organization_name:'Other'},{environment_id:'imgi34'},{environment_type:'development'},{permissions:['video:read']},{permissions:[...good.permissions,'data:write']},{permissions:[...good.permissions,good.permissions[0]]}])assert.equal(matchesFreeMuxIdentity({...good,...patch},{envName:'Production'}),false);
 assert.equal(matchesFreeMuxIdentity({...good,permissions:[...good.permissions,'data:read']},{envName:'Production',expectedPermissions:[...good.permissions,'data:read']}),true);
 console.log('PASS exact organization ID, production environment and pinned permission set; no plan inference');
 await setup({enabled:false});await approve(2);assert.equal(await reserve(2),false);
 await setup();assert.equal(await reserve(2),false);await approve(2);
 for(const field of ['payment_present=true','complete_org_inventory=false','writer_fence_verified=false','directives_drained=false','provider_cap_verified=false','provider_delivery_minutes=100000']){
  await db.exec('UPDATE reel_free_fixture.org SET '+field);
  assert.equal(await reserve(2),false,field);
  await setup();await approve(2);
 }
 assert.equal(await reserve(2,'reel','82rt25',generation,'a'.repeat(40)),false);
 assert.equal(await reserve(2,'reel','82rt25',generation,rev,'c'.repeat(64)),false);
 await db.exec("UPDATE reel_free_fixture.org SET observed_at=now()-interval '10 minutes',expires_at=now()-interval '5 minutes'");
 assert.equal(await reserve(2),false);
 console.log('PASS default-dark, missing/stale owner scope, plan evidence, spend/inventory/writer/directive/delivery and revision/source guards');
 await setup({assets:9,robots:98700});await approve(2);await approve(3);
 assert.equal(await reserve(2),true);assert.equal(await reserve(3),false);assert.equal(await reserve(2),false);
 assert.equal(await bind(2),true);assert.equal(await bind(2),false);
 assert.equal(await burn(2,'transfer_upload'),false);
 assert.equal(await burn(2,'create_upload','999999'),false);assert.equal(await burn(2,'create_upload',String(902),id(999)),false);
 assert.equal(await burn(2,'create_upload'),true);assert.equal(await burn(2,'create_upload'),false);
 assert.equal(await release(2),false);
 assert.equal(await ack(2,'issued','upload123'),true);assert.equal(await ack(2,'issued','upload123'),false);
 assert.equal(await burn(2,'transfer_upload'),true);assert.equal(await burn(2,'transfer_upload'),false);
 assert.equal(await ack(2,'transferred','wrong'),false);assert.equal(await ack(2,'transferred','upload123'),true);
 assert.equal(await ack(2,'asset_confirmed','asset123'),true);assert.equal(await burn(2,'create_moderation'),true);assert.equal(await burn(2,'create_moderation'),false);
 assert.equal(await ack(2,'job_acknowledged','job123'),true);assert.equal(await release(2),false);
 assert.equal(await val("SELECT slot_held AND robots_held FROM reel_free_fixture.reservation WHERE permit=$1",id(2)),true);
 console.log('PASS exact inclusive caps, one-use scope/fence and ordered upload/transfer/moderation burns, no refund after provider start');
 await setup({assets:0,robots:0});await approve(2);await approve(3);assert.equal(await reserve(2),true);assert.equal(await bind(2),true);
 await db.exec("UPDATE reel_free_fixture.approved_scope SET revoked=true");assert.equal(await burn(2,'create_upload'),false);assert.equal(await release(2),true);assert.equal(await reserve(2),false);assert.equal(await release(2),false);
 await setup({assets:10,robots:0});await approve(2);assert.equal(await reserve(2),false);
 await setup({assets:0,robots:98701});await approve(2);assert.equal(await reserve(2),false);
 console.log('PASS revoked scope, pre-call release only, sealed permit replay and hard slot/Robots cap');
 await setup({assets:8,robots:97400,exclusive:false});await approve(2);await approve(3,'story','imgi34');await approve(4);await approve(5,'group','82rt25');
 assert.equal(await reserve(2),true);assert.equal(await reserve(3,'story','imgi34'),true);assert.equal(await reserve(4),false);assert.equal(await reserve(5,'group','82rt25'),false);
 console.log('PASS one shared org allowance across Reel + hypothetical coordinated Story profile; uncoordinated Group denied');
 await setup({assets:8,robots:97400,exclusive:false});await approve(2);await approve(3);assert.equal(await reserve(2),true);assert.equal(await bind(2),true);assert.equal(await burn(2,'create_upload'),true);
 // Move plan generation and billing cycle snapshot; old unknown remains held.
 const newGen=id(11);await q("UPDATE reel_free_fixture.org SET generation=$1,provider_assets=9,provider_robot_units=98700,observed_at=now()-interval '5 seconds',expires_at=now()+interval '2 minutes',cycle_start=now()-interval '10 seconds',cycle_end=now()+interval '2 days'",newGen);
 await approve(4,'reel','82rt25',newGen);assert.equal(await reserve(4,'reel','82rt25',newGen),false);
 assert.equal(await release(2),false);assert.equal(await ack(2,'issued','knownUpload'),true);assert.equal(await burn(2,'transfer_upload'),false);
 console.log('PASS unknown prior-cycle/generation held; late exact accounting does not authorize new effect');
 await setup({assets:9,robots:98700});await approve(2);await db.exec('BEGIN');assert.equal(await reserve(2),true);await db.exec('ROLLBACK');assert.equal(await val('SELECT count(*)::int FROM reel_free_fixture.reservation'),0);assert.equal(await reserve(2),true);
 console.log('PASS atomic transaction rollback in disposable Postgres; true concurrent-session test remains separate');
}finally{await db.close()}
