import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {PGlite}=await import(process.env.FAN_GROUP_COLLAB_PGLITE||'@electric-sql/pglite');
const root=mkdtempSync(join(tmpdir(),'fan-group-collab-'));
let db;
const I=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [A,B,X,Q,S,M,W,G,H,P,L,C]=Array.from({length:12},(_,i)=>I(i+1));
const value=async(sql,...args)=>Object.values((await db.query(sql,args)).rows[0])[0];
const actor=id=>db.query("select set_config('test.actor',$1,false)",[id]);
const denied=fn=>assert.rejects(fn,{code:'42501'});
try {
 db=new PGlite(root);await db.exec('create database hoopcheck_fan_group_collab_fixture');await db.close();
 db=new PGlite(root,{database:'hoopcheck_fan_group_collab_fixture'});
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth; create schema private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create table profiles(id uuid primary key,username text unique,account_type text default 'fan',profile_visibility text default 'public',moderation_status text default 'normal');
 create table user_blocks(blocker_id uuid,blocked_id uuid);
 create table account_deletion_requests(user_id uuid,status text);
 create table private.fan_group_scoped_identity(id uuid primary key,directory text,club uuid,active boolean default true);
 create table private.fan_group_scoped_members(group_id uuid,user_id uuid references profiles,primary key(group_id,user_id));
 create table private.fan_group_scoped_publications(submission_id uuid primary key);
 create table private.fan_group_scoped_read_posts(group_id uuid,id uuid,author_id uuid,body text,created_at timestamptz default now(),parent_source text);
 create table private.fan_group_scoped_removals(group_id uuid,kind text,target_id uuid);
 -- Contract double of the existing private scoped history guard. It binds exact
 -- group/directory/club and active member; this proves no independent visibility
 -- escape in the candidate, not production account/session or transport proof.
 create function private.fan_group_scoped_history_group(d text,c uuid,g uuid)
 returns uuid language plpgsql as $$begin
 if current_setting('test.allowed',true) is distinct from 'yes' or not exists (
 select from private.fan_group_scoped_identity i join private.fan_group_scoped_members m on m.group_id=i.id
 where d in ('men','women') and i.active and i.directory=d and i.club=c and i.id=g and m.user_id=auth.uid())
 then raise exception 'Unavailable' using errcode='42501'; end if;return g;end$$;
 select set_config('test.allowed','yes',false);
 insert into profiles(id,username,profile_visibility) values ('${A}','clubinsider','public'),('${B}','prohooper','public'),('${X}','outsidefan','public'),('${Q}','privatefan','private'),('${S}','otherfan','public');
 insert into private.fan_group_scoped_identity values ('${G}','men','${M}',true),('${H}','women','${W}',true);
 insert into private.fan_group_scoped_members values ('${G}','${A}'),('${G}','${B}'),('${G}','${Q}'),('${G}','${S}'),('${H}','${X}');
 insert into private.fan_group_scoped_publications values ('${P}'),('${C}');
 insert into private.fan_group_scoped_read_posts(group_id,id,author_id,body,parent_source) values
 ('${G}','${P}','${A}','@ProHooper @outsidefan @privatefan thing@otherfan.com @prohooper','scoped'),
 ('${G}','${L}','${A}','@prohooper','legacy'),('${H}','${C}','${X}','@ProHooper','scoped');
 `);
 await db.exec(await readFile(new URL('./fan-group-collab-review-only.sql',import.meta.url),'utf8'));
 const list=(d='men',c=M,g=G,p=P)=>value('select private.fan_group_collab_annotations($1,$2,$3,$4)',d,c,g,p);
 const consent=(op,target=null,expected=null)=>value('select private.fan_group_collab_consent($1,$2,$3,$4,$5,$6,$7)','men',M,G,P,op,target,expected);
 await actor(A);
 assert.deepEqual(await list(),{mentions:['prohooper'],collaborator:null});
 await denied(()=>list('women',W,G));
 await denied(()=>list('men',M,G,L));
 await denied(()=>list('men',M,G,C));
 await denied(()=>consent('invite',A));await denied(()=>consent('invite',X));await denied(()=>consent('invite',Q));
 const sender=(d='men',c=M,g=G,p=P)=>value('select private.fan_group_collab_sender_status($1,$2,$3,$4)',d,c,g,p);
 assert.deepEqual(await sender(),{ok:true,invitation:null});
 await denied(()=>sender('women',W,G));await denied(()=>sender('men',M,G,L));
 const invitation=await consent('invite',B);
 assert.equal(invitation.status,'pending');assert.deepEqual(await consent('invite',B),invitation);
 assert.deepEqual(await sender(),{ok:true,invitation:{state:'pending',inviteToken:invitation.inviteId}});
 await db.query("update profiles set account_type='player' where id=$1",[A]);
 await denied(()=>sender());
 await db.query("update profiles set account_type='fan' where id=$1",[A]);
 await db.query("update profiles set account_type='player' where id=$1",[B]);
 assert.deepEqual(await sender(),{ok:true,invitation:null});
 await db.query("update profiles set account_type='fan' where id=$1",[B]);
 await db.query("update profiles set profile_visibility='private' where id=$1",[B]);
 assert.deepEqual(await sender(),{ok:true,invitation:null});
 await db.query("update profiles set profile_visibility='public' where id=$1",[B]);
 await db.query("insert into user_blocks values ($1,$2)",[B,A]);
 assert.deepEqual(await sender(),{ok:true,invitation:null});
 await db.query("delete from user_blocks");
 await denied(()=>consent('accept',null,invitation.inviteId));
 assert.equal((await list()).collaborator,null);
 await actor(X);await denied(()=>sender());await denied(()=>list());await denied(()=>consent('accept',null,invitation.inviteId));
 await actor(S);await denied(()=>sender());await denied(()=>consent('accept',null,invitation.inviteId));
 await actor(B);await denied(()=>sender());await denied(()=>consent('accept',null,I(99)));
 const rpc=(op,target=null,nonce=null)=>value('select public.fan_group_scoped_credit_mutate($1,$2,$3,$4,$5,$6,$7)','men',M,G,P,op,target,nonce);
 const pending=()=>value('select public.fan_group_scoped_pending_credit($1,$2,$3,$4)','men',M,G,P);
 await actor(A);assert.deepEqual(await pending(),{ok:true,invite:null});await denied(()=>rpc('decline',null,invitation.inviteId));
 await actor(S);assert.deepEqual(await pending(),{ok:true,invite:null});
 await actor(B);const exact=(await pending()).invite;
 assert.deepEqual(Object.keys(exact).sort(),['authorLabel','expiresAt','inviteToken','kind']);
 assert.equal(exact.inviteToken,invitation.inviteId);assert.equal(exact.kind,'collaboration');assert.equal(exact.authorLabel,'clubinsider');
 await db.query("update private.fan_group_collab_invites set expires_at=clock_timestamp()-interval '1 second' where post_id=$1",[P]);
 assert.deepEqual(await pending(),{ok:true,invite:null});await denied(()=>rpc('accept',null,invitation.inviteId));
 await actor(A);assert.deepEqual(await sender(),{ok:true,invitation:null});await rpc('invite',B);const current=await consent('status');
 assert.deepEqual(await sender(),{ok:true,invitation:{state:'pending',inviteToken:current.inviteId}});
 await denied(()=>rpc('revoke',null,invitation.inviteId));
 await actor(B);await denied(()=>rpc('revoke',null,current.inviteId));
 assert.deepEqual(await rpc('decline',null,current.inviteId),{ok:true,state:'declined'});
 assert.deepEqual(await rpc('decline',null,current.inviteId),{ok:true,state:'declined'});
 await denied(()=>rpc('accept',null,invitation.inviteId));
 await actor(A);
 assert.deepEqual(await rpc('invite',B),{ok:true,state:'pending'});
 const replacement=await consent('status');assert.notEqual(replacement.inviteId,invitation.inviteId);
 await actor(B);await denied(()=>rpc('accept',null,invitation.inviteId));
 assert.deepEqual(await rpc('accept',null,replacement.inviteId),{ok:true,state:'accepted'});
 await denied(()=>rpc('decline',null,replacement.inviteId));
 await actor(A);assert.deepEqual(await sender(),{ok:true,invitation:{state:'accepted',inviteToken:replacement.inviteId}});
 await actor(B);
 assert.deepEqual(await rpc('revoke',null,replacement.inviteId),{ok:true,state:'revoked'});
 assert.deepEqual(await rpc('revoke',null,replacement.inviteId),{ok:true,state:'revoked'});
 assert.equal((await list()).collaborator,null);
 await actor(A);assert.deepEqual(await sender(),{ok:true,invitation:null});await rpc('invite',B);
 const last=await consent('status');await actor(B);
 assert.deepEqual(await consent('accept',null,last.inviteId),{...last,status:'accepted'});
 await actor(S);assert.equal((await list()).collaborator,'prohooper');
 await db.query('insert into user_blocks values ($1,$2)',[B,S]);
 assert.deepEqual(await list(),{mentions:[],collaborator:null});
 await db.query('delete from user_blocks');
 await db.query("insert into account_deletion_requests values ($1,'pending')",[B]);
 assert.deepEqual(await list(),{mentions:[],collaborator:null});
 await db.query('delete from account_deletion_requests');
 await db.exec("select set_config('test.allowed','no',false)");await denied(()=>list());
 await db.exec("select set_config('test.allowed','yes',false)");
 await db.query('insert into private.fan_group_scoped_removals values ($1,$2,$3)',[G,'post',P]);
 await denied(()=>list());
 await db.query('delete from private.fan_group_scoped_removals');
 await db.query("update private.fan_group_scoped_read_posts set created_at=created_at+interval '1 second' where id=$1",[P]);
 assert.equal((await list()).collaborator,null);
 await db.query('delete from private.fan_group_scoped_members where group_id=$1 and user_id=$2',[G,B]);
 assert.equal(await value('select count(*)::int from private.fan_group_collab_invites'),0);
 assert.deepEqual(await list(),{mentions:[],collaborator:null});
 for(const role of ['anon','authenticated','service_role']){
  await db.exec('set role '+role);await denied(()=>list());await denied(()=>rpc('accept',null,last.inviteId));await denied(()=>pending());await denied(()=>sender());await denied(()=>db.query('select * from private.fan_group_collab_invites'));await db.exec('reset role');
 }
 console.log('PASS scoped Fan Groups tagging, invite consent, membership/block/erasure, exact post and role boundaries');
}finally{await db?.close();rmSync(root,{recursive:true,force:true})}
