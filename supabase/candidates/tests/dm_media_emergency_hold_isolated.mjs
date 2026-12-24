// Disposable local-only database; no Storage API or external service.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.DM_PGLITE||'@electric-sql/pglite');
const db=new PGlite();
try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema storage; create schema hoop_dm_private;
 grant usage on schema storage to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,public boolean);
 insert into storage.buckets values('hoop-dm-media',false),('other',false);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
 create table hoop_dm_private.config(singleton bool primary key,enabled bool not null,media_enabled bool not null,media_video_enabled bool not null);
 insert into hoop_dm_private.config values(true,true,true,true);
 create table hoop_dm_private.message_attachments(id uuid);
 create table hoop_dm_private.machine_scans(id uuid);
 create function hoop_dm_private.media_upload_ok(text) returns bool language sql as $$select true$$;
 create function hoop_dm_private.media_read_ok(text) returns bool language sql as $$select true$$;
 create function hoop_dm_private.media_delete_ok(text) returns bool language sql as $$select true$$;
 create policy hoop_dm_media_insert on storage.objects for insert to authenticated with check (bucket_id='hoop-dm-media' and hoop_dm_private.media_upload_ok(name));
 create policy hoop_dm_media_select on storage.objects for select to authenticated using (bucket_id='hoop-dm-media' and hoop_dm_private.media_read_ok(name));
 create policy hoop_dm_media_delete on storage.objects for delete to authenticated using (bucket_id='hoop-dm-media' and hoop_dm_private.media_delete_ok(name));
 -- Deliberately broad permissive policy to prove the restrictive fence wins.
 create policy other_permissive on storage.objects for all to public using (true) with check (true);
 create table public.text_dm(id int primary key);
 grant select,insert on public.text_dm to authenticated;
 `);
 const candidate=await readFile(new URL('../dm_media_emergency_storage_hold_review_only.sql',import.meta.url),'utf8');
 await db.exec(candidate.replace(/COMMIT;/,'ROLLBACK;'));
 assert.deepEqual((await db.query('select enabled,media_enabled,media_video_enabled from hoop_dm_private.config')).rows,[{enabled:true,media_enabled:true,media_video_enabled:true}]);
 assert.equal((await db.query("select count(*)::int as n from pg_policies where policyname='hoop_dm_media_emergency_hold'")).rows[0].n,0);
 await db.exec(candidate);
 assert.deepEqual((await db.query('select enabled,media_enabled,media_video_enabled from hoop_dm_private.config')).rows,[{enabled:true,media_enabled:false,media_video_enabled:true}]);
 await db.exec("insert into storage.objects(bucket_id,name) values('hoop-dm-media','fixture'),('other','fixture')");
 for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  const names=(await db.query('select bucket_id from storage.objects order by bucket_id')).rows;
  assert.deepEqual(names,[{bucket_id:'other'}]);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('hoop-dm-media','denied')"),{code:'42501'});
  assert.equal((await db.query("delete from storage.objects where bucket_id='hoop-dm-media' returning id")).rows.length,0);
  assert.equal((await db.query("update storage.objects set name='denied' where bucket_id='hoop-dm-media' returning id")).rows.length,0);
  await assert.rejects(db.query("update storage.objects set bucket_id='hoop-dm-media' where bucket_id='other'"),{code:'42501'});
  await db.query("insert into storage.objects(bucket_id,name) values('other','allowed')");
  assert.equal((await db.query("delete from storage.objects where bucket_id='other' and name='allowed' returning id")).rows.length,1);
  if(role==='authenticated')await db.exec('insert into public.text_dm values(1)');
  await db.exec('reset role');
 }
 await db.exec('set role service_role');
 assert.equal((await db.query("select count(*)::int as n from storage.objects where bucket_id='hoop-dm-media'")).rows[0].n,1);
 await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int as n from public.text_dm')).rows[0].n,1);
 await db.exec('DROP POLICY hoop_dm_media_emergency_hold ON storage.objects; UPDATE hoop_dm_private.config SET media_enabled=true WHERE singleton; SET ROLE authenticated');
 assert.equal((await db.query("select count(*)::int as n from storage.objects where bucket_id='hoop-dm-media'")).rows[0].n,1);
 await db.exec('RESET ROLE');
 await assert.rejects(db.exec(candidate),/baseline changed/);
 console.log('PASS isolated emergency hold: anon/authenticated read, insert, update, delete denied; another bucket and text DM unaffected; service role unchanged; reversible removal; nonempty baseline stops.');
}finally{await db.close();}
