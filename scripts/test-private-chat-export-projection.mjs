import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.HOOPCHECK_PGLITE_MODULE||'@electric-sql/pglite');
const sql=await readFile(new URL('../supabase/candidates/account_export_private_chat_v10_review_only.sql',import.meta.url),'utf8');
const start=sql.indexOf('CREATE OR REPLACE FUNCTION hoopcheck_export_private.private_chat_v10_owned');
const end=sql.indexOf('REVOKE ALL ON FUNCTION hoopcheck_export_private.private_chat_v10_owned');
assert.ok(start>0&&end>start);
const db=new PGlite();
try{
 await db.exec(`
  create schema hoopcheck_export_private; create schema hoop_dm_private; create schema hoopcheck_deletion_private;
  create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
  create table hoop_dm_private.conversations(id uuid primary key, participant_a_id uuid,participant_b_id uuid);
  create table hoop_dm_private.messages(id uuid primary key, conversation_id uuid,sender_id uuid,body text,created_at timestamptz);
  create table hoop_dm_private.message_attachments(id uuid primary key,message_id uuid,conversation_id uuid,sender_id uuid,kind text,size_bytes bigint,duration_seconds numeric,width integer,height integer,created_at timestamptz,storage_path text);
  create function hoop_dm_private.export_owned(s text,o uuid) returns table(section text,payload jsonb)
   language sql stable as $$select 'basic_dm_sent_messages'::text,jsonb_build_object('id',id,'body',body,'created_at',created_at) from hoop_dm_private.messages where sender_id=o and s='owned-records-v7-basic-dm'$$;
 `);
 await db.exec(sql.slice(start,end));
 const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',c='00000000-0000-4000-8000-000000000003',m='00000000-0000-4000-8000-000000000004',n='00000000-0000-4000-8000-000000000005';
 await db.query('insert into hoop_dm_private.conversations values($1,$2,$3)',[c,a,b]);
 await db.query("insert into hoop_dm_private.messages values($1,$2,$3,'own',now()),($4,$2,$5,'other',now())",[m,c,a,n,b]);
 await db.query("insert into hoop_dm_private.message_attachments values($1,$2,$3,$4,'photo',42,2.5,640,480,now(),'private/path')",[a,m,c,a]);
 const run=async(scope,owner)=>(await db.query('select * from hoopcheck_export_private.private_chat_v10_owned($1,$2)',[scope,owner])).rows;
 const scope='owned-records-v10-private-chat';
 assert.deepEqual(await run('owned-records-v5-comment-checks',a),[]);
 const rows=await run(scope,a);
 assert.equal(rows.length,3);
 assert.equal(rows.find(r=>r.section==='basic_dm_sent_messages').payload.body,'own');
 assert.equal(rows.find(r=>r.section==='private_chat_scope_receipt').payload.dm_attachment_count,1);
 assert.equal(rows.find(r=>r.section==='basic_dm_attachment_metadata').payload.width,640);
 assert.equal(rows.find(r=>r.section==='basic_dm_attachment_metadata').payload.height,480);
 assert.doesNotMatch(JSON.stringify(rows),/private\/path|other/);
 assert.equal((await run(scope,b)).filter(r=>r.section==='basic_dm_attachment_metadata').length,0);
 await db.query('update hoop_dm_private.message_attachments set sender_id=$1',[b]);
 await assert.rejects(()=>run(scope,b));
 await db.query('insert into hoopcheck_deletion_private.frozen_accounts values($1)',[a]);
 await assert.rejects(()=>run(scope,a));
 console.log('Private chat projection fixture passed.');
}finally{await db.close();}
