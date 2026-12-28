import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const dir=new URL('.',import.meta.url);
const exact=fs.readFileSync(new URL('../dm_machine_backend_version_read_review_only.sql',dir),'utf8');
const candidate=fs.readFileSync(new URL('../dm_media_writer_drain_review_only.sql',dir),'utf8');
assert(candidate.startsWith('-- DISCONNECTED'));assert(candidate.trimEnd().endsWith('ROLLBACK;'));
function sqlfn(name){const start=exact.indexOf('CREATE FUNCTION hoop_dm_private.'+name+'(');assert(start>=0);return exact.slice(start,exact.indexOf('$f$;',start)+4)}
function block(a,b){let start=exact.indexOf(a),end=exact.indexOf(b,start);assert(start>=0&&end>start);return exact.slice(start,end)}
export const setup= `CREATE SCHEMA hoop_dm_private;
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; CREATE ROLE hoopcheck_dm_immutable_moderator NOLOGIN;`+
block('CREATE TABLE hoop_dm_private.machine_backend_read_epoch','ALTER TABLE hoop_dm_private.machine_backend_read_config ENABLE')+
sqlfn('guard_machine_backend_read_epoch')+
block('CREATE TRIGGER guard_machine_backend_read_epoch BEFORE','CREATE FUNCTION hoop_dm_private.guard_machine_backend_read_config_truncate')+
`CREATE TABLE hoop_dm_private.synthetic_snapshot_only(capability_id uuid PRIMARY KEY,snapshot jsonb);
CREATE FUNCTION hoop_dm_private.machine_backend_read_snapshot(p_capability uuid,p_attachment uuid,p_scan uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT snapshot FROM hoop_dm_private.synthetic_snapshot_only WHERE capability_id=p_capability AND snapshot->>'attachment_id'=p_attachment::text AND snapshot->>'scan_id'=p_scan::text $$;`+
sqlfn('machine_backend_read_proof')+sqlfn('read_machine_backend_proof');
const body=candidate.replace(/ROLLBACK;\s*$/,'');
const db=new PGlite();
let n=0, passed=0;
const id=x=>`00000000-0000-0000-0000-${String(x).padStart(12,'0')}`;
const hash=x=>createHash('sha256').update(x).digest('hex');
const q=async(sql,args=[])=>{const r=await db.query(sql,args);return r.rows[0]?.v};
const f=(name,args=[])=>q(`select hoop_dm_private.writer_drain_${name}_review(${args.map((_,i)=>'$'+(i+1)).join(',')}) AS v`,args);
const ok=async(label,fn)=>{await fn();passed++;console.log('PASS',label)};
const bump=()=>db.exec('UPDATE hoop_dm_private.machine_backend_read_epoch SET generation=generation+1 WHERE singleton');
async function allocate(){
 const j=++n*100;
 const a={alloc:id(j+1),attachment:id(j+2),owner:id(j+3),object:id(j+4),stream:id(j+5),receipt:id(j+6),cap:id(j+7),scan:id(j+8),fence:id(j+9),path:'opaque-'+j,ver:'v1',sha:hash('bytes-'+j),size:65537,mime:'image/png',physical:hash('physical-'+j)};
 a.pathHash=hash(a.path);a.epoch=String(await q('select generation AS v from hoop_dm_private.machine_backend_read_epoch'));a.exp=new Date(Date.now()+20000).toISOString();
 a.proof={permit_id:a.cap,attachment_id:a.attachment,scan_id:a.scan,slot:'source',id:a.object,version:a.ver,mime:a.mime,size:a.size,sha256:a.sha,read_epoch:a.epoch,read_receipt_id:a.receipt};
 assert.equal(await f('reserve',[a.alloc,a.attachment,'source',a.owner,a.pathHash,a.sha,a.size,a.mime,a.exp]),true);return a
}
const physical=(a,outcome='present',over={})=>f('physical',[a.alloc,outcome,over.owner??a.owner,over.pathHash??a.pathHash,outcome==='present'?(over.object??a.object):null,outcome==='present'?(over.ver??a.ver):null,outcome==='present'?(over.sha??a.sha):null,outcome==='present'?a.size:null,outcome==='present'?a.mime:null,over.physical??a.physical]);
async function registered(){const a=await allocate();assert(await f('dispatch',[a.alloc]));assert(await physical(a));return a}
async function readProof(a){
 const snapshot={attachment_id:a.attachment,scan_id:a.scan,owner_id:a.owner,object_id:a.object,version:a.ver,path:a.path,sha256:a.sha,size:a.size,mime:a.mime,slot:'source'};
 await db.query('insert into hoop_dm_private.synthetic_snapshot_only values ($1,$2::jsonb)',[a.cap,JSON.stringify(snapshot)]);
 await db.query("insert into hoop_dm_private.machine_backend_read_permits(permit_id,capability_id,attachment_id,scan_id,fence,epoch,snapshot,reserved_at,expires_at,confirmed_at,sha256) values($1,$2,$3,$4,$5,$6::bigint,$7::jsonb,clock_timestamp()-interval '1 sec',$8::timestamptz,clock_timestamp(),$9)",[a.receipt,a.cap,a.attachment,a.scan,a.fence,a.epoch,JSON.stringify(snapshot),a.exp,a.sha]);
}
const open=(a,proof=a.proof)=>f('open',[a.alloc,a.stream,a.receipt,JSON.stringify(proof),a.exp]);
async function started(){const a=await registered();await readProof(a);assert(await open(a));return a}
const admit=(a,phase,start,end,proof=a.proof)=>f('admit',[a.stream,JSON.stringify(proof),phase,start,end]);
const ack=(a,r,start,end,h=hash(r))=>f('ack',[a.stream,r,start,end,h]);
async function terminal(a){let x=await admit(a,'chunk',0,65536);assert(x);assert(await ack(a,x,0,65536));x=await admit(a,'chunk',65536,a.size);assert(x);assert(await ack(a,x,65536,a.size));assert(await admit(a,'complete',a.size,a.size))}
try{
 await db.exec(setup);
 console.log('ENGINE',await q('select version() as v'));
 await db.exec(candidate);
 await ok('exact terminal rollback leaves no candidate tables',async()=>assert.equal(await q("select to_regclass('hoop_dm_private.writer_drain_allocation_review')::text AS v"),null));
 await db.exec(body);
 await ok('all candidate tables RLS and all four roles lack relation/function grants',async()=>{
  assert.equal(await q("select count(*)::int AS v from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='hoop_dm_private' and c.relname like 'writer_drain_%_review' and c.relkind='r' and c.relrowsecurity"),3);
  assert.equal(await q("select count(*)::int AS v from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join (values('anon'),('authenticated'),('service_role'),('hoopcheck_dm_immutable_moderator')) r(role) where n.nspname='hoop_dm_private' and p.proname like 'writer_drain_%_review' and has_function_privilege(r.role,p.oid,'EXECUTE')"),0);
  assert.equal(await q("select count(*)::int AS v from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join (values('anon'),('authenticated'),('service_role'),('hoopcheck_dm_immutable_moderator')) r(role) where n.nspname='hoop_dm_private' and c.relname like 'writer_drain_%_review' and c.relkind='r' and has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')"),0);
 });
 await ok('opaque one-write reservation and dispatch replay refuse',async()=>{let a=await allocate();assert.equal(await f('reserve',[id(9999),a.attachment,'source',a.owner,a.pathHash,a.sha,a.size,a.mime,a.exp]),false);assert(await f('dispatch',[a.alloc]));assert.equal(await f('dispatch',[a.alloc]),false);assert(await physical(a));assert.equal(await physical(a),false)});
 await ok('unknown write cannot seal until independently reconciled terminal absence',async()=>{let a=await allocate();assert(await f('dispatch',[a.alloc]));assert.equal(await physical(a,'unknown'),false);await bump();assert.equal(await f('seal',[a.alloc]),false);assert.equal(await physical(a,'absent',{owner:id(999)}),false);assert(await physical(a,'absent'));assert(await f('seal',[a.alloc]));assert.equal(await f('seal',[a.alloc]),false)});
 await ok('wrong physical SHA, owner and path refuse',async()=>{let a=await allocate();assert(await f('dispatch',[a.alloc]));assert.equal(await physical(a,'present',{sha:hash('wrong')}),false);assert.equal(await physical(a,'present',{owner:id(999)}),false);assert.equal(await physical(a,'present',{pathHash:hash('wrong')}),false);assert(await physical(a))});
 await ok('epoch drift prevents dispatch; never dispatched allocation only seals after revoke',async()=>{let a=await allocate();assert.equal(await f('seal',[a.alloc]),false);await bump();assert.equal(await f('dispatch',[a.alloc]),false);assert(await f('cancel_reserved',[a.alloc]));assert(await f('seal',[a.alloc]))});
 await ok('existing exact current read proof required; wrong hash/path/proof and duplicate open refuse',async()=>{let a=await registered();assert.equal(await open(a),false);await readProof(a);assert.equal(await open(a,{...a.proof,version:'wrong'}),false);assert(await open(a));assert.equal(await open(a),false)});
 await ok('epoch mismatch conservatively blocks opening even when physical terminal later confirmed',async()=>{let a=await allocate();assert(await f('dispatch',[a.alloc]));await bump();assert(await physical(a));assert.equal(await open(a),false);assert(await f('seal',[a.alloc]))});
 await ok('no next chunk, completion or consumer before exact prior drain; wrong or duplicate ACK fails',async()=>{let a=await started(),x=await admit(a,'chunk',0,65536);assert(x);assert.equal(await admit(a,'chunk',65536,a.size),null);assert.equal(await admit(a,'complete',a.size,a.size),null);assert.equal(await admit(a,'receive',0,a.size),null);assert.equal(await ack(a,x,0,65535),false);assert(await ack(a,x,0,65536));assert.equal(await ack(a,x,0,65536),false);let y=await admit(a,'chunk',65536,a.size);assert(y);assert.equal(await ack(a,y,65536,a.size,hash(x)),false);assert(await ack(a,y,65536,a.size));assert(await admit(a,'complete',a.size,a.size));assert(await admit(a,'receive',0,a.size))});
 await ok('revocation during admitted range blocks next bytes and seal, late exact drain safely clears outstanding',async()=>{let a=await started(),x=await admit(a,'chunk',0,65536);await bump();assert.equal(await admit(a,'chunk',65536,a.size),null);assert.equal(await f('seal',[a.alloc]),false);assert(await ack(a,x,0,65536));assert(await f('seal',[a.alloc]));assert.equal(await admit(a,'receive',0,a.size),null)});
 await ok('revocation after terminal blocks consumer before start',async()=>{let a=await started();await terminal(a);await bump();assert.equal(await admit(a,'receive',0,a.size),null);assert(await f('seal',[a.alloc]))});
 await ok('consumer-active revocation blocks seal until exact consumer drain; wrong receipt refused',async()=>{let a=await started();await terminal(a);let x=await admit(a,'receive',0,a.size);assert(x);assert.equal(await admit(a,'receive',0,a.size),null);await bump();assert.equal(await f('seal',[a.alloc]),false);assert.equal(await f('consumer_ack',[a.stream,id(999),hash('wrong')]),false);assert(await f('consumer_ack',[a.stream,x,hash(x+'consumer')]));assert(await f('seal',[a.alloc]))});
 await db.exec('ROLLBACK');
 await ok('all candidate source and fixture effects rolled back',async()=>{assert.equal(await q("select to_regclass('hoop_dm_private.writer_drain_allocation_review')::text AS v"),null);assert.equal(await q('select count(*)::int AS v from hoop_dm_private.machine_backend_read_permits'),0);assert.equal(await q('select generation::int AS v from hoop_dm_private.machine_backend_read_epoch'),0)});
 console.log(`${passed}/${passed} PG checks passed`);
}finally{await db.close()}
