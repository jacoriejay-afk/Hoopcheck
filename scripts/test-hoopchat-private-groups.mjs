import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const path = process.env.HOOPCHECK_PGLITE_MODULE;
if (!path?.startsWith("/")) throw Error("Set HOOPCHECK_PGLITE_MODULE to a local PGlite module; no remote DB allowed.");
const { PGlite } = await import(pathToFileURL(path).href);
const sql = readFileSync(new URL("../supabase/candidates/hoopchat_private_groups_review_only.sql",import.meta.url),"utf8");
const id = value => "11111111-1111-4111-8111-" + String(value).padStart(12,"0");
const [owner,member,admin,outsider,child] = [1,2,3,4,5].map(id);
const group = id(10), message = id(11), reply = id(12);
const fixture = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_security;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
'SELECT nullif(current_setting(''fixture.subject'',true),'''')::uuid';
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS
'SELECT current_setting(''fixture.session'',true) = ''yes''';
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS
'SELECT current_setting(''fixture.mfa'',true) = ''yes''';
CREATE TABLE public.profiles(id uuid primary key,display_name text,is_adult boolean,moderation_status text);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.player_contact_requests(requester_id uuid,player_id uuid,status text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
`;
const denial = error => error?.code==="42501";

test("private group consent, scoped data, retry, unread and management",async()=>{
 const db = new PGlite();
 try {
 await db.exec(fixture);
 await db.exec("begin;"+sql+"commit;");
 for (const [n,subject] of [owner,member,admin,outsider,child].entries()) {
  await db.query("insert into public.profiles values($1,$2,$3,'normal')",[subject,"Member "+(n+1),subject!==child]);
  if (subject!==owner&&subject!==outsider) await db.query("insert into public.player_contact_requests values($1,$2,'accepted')",[owner,subject]);
 }
 async function switchTo(subject,role="authenticated",{session=true,mfa=true}={}) {
  await db.exec("reset role");
  await db.query("select set_config('fixture.subject',$1,false),set_config('fixture.session',$2,false),set_config('fixture.mfa',$3,false)",
   [subject??"",session?"yes":"no",mfa?"yes":"no"]);
  await db.exec("set role "+role);
 }
 async function op(name,args=[]) {
  const refs = args.map((_,index)=>"$"+(index+1)).join(",");
  return (await db.query(`select public.hoopchat_private_group${name}(${refs}) as result`,args)).rows[0].result;
 }
 await switchTo(null,"anon");
 await assert.rejects(()=>op("s"),denial);
 await switchTo(owner,"service_role");
 await assert.rejects(()=>op("s"),denial);
 await switchTo(owner,"authenticated",{session:false});
 await assert.rejects(()=>op("s"),denial);
 await switchTo(owner,"authenticated",{mfa:false});
 await assert.rejects(()=>op("s"),denial);
 await switchTo(child);
 await assert.rejects(()=>op("s"),denial);
 await switchTo(owner);
 assert.equal(await op("_create",[" Club study ",group]),group);
 assert.equal(await op("_create",["Club study",group]),group);
 await assert.rejects(()=>op("_create",["Different name",group]),{code:"22023"});
 assert.equal((await op("s")).groups[0].role,"owner");
 await assert.rejects(()=>db.query("select * from hoopcheck_private_group.messages"),denial);
 assert.equal(await op("_send",[group,message,"before joining"]),true);
 await assert.rejects(()=>op("_invite",[group,outsider]),denial);
 await assert.rejects(()=>op("_invite",[group,child]),denial);
 assert.equal(await op("_invite",[group,member]),true);
 assert.equal(await op("_invite",[group,admin]),true);
 await switchTo(outsider);
 assert.deepEqual(await op("s"),{groups:[],invitations:[]});
 await assert.rejects(()=>op("_messages",[group]),denial);
 await switchTo(member);
 assert.equal((await op("s")).invitations[0].name,"Club study");
 await assert.rejects(()=>op("_messages",[group]),denial);
 assert.equal(await op("_respond",[group,true]),true);
 assert.deepEqual(await op("_messages",[group]),{messages:[],has_more:false});
 await assert.rejects(()=>op("_invite",[group,admin]),denial);
 assert.equal(await op("_send",[group,reply,"new message"]),true);
 assert.equal(await op("_send",[group,reply,"new message"]),true);
 await assert.rejects(()=>op("_send",[group,reply,"different"]),{code:"22023"});
 await assert.rejects(()=>op("_manage",[group,owner,"remove"]),denial);
 await switchTo(owner);
 assert.equal((await op("s")).groups[0].unread_count,1);
 assert.equal(await op("_read",[group,reply]),true);
 assert.equal(await op("_read",[group,message]),true);
 assert.equal((await op("s")).groups[0].unread_count,0);
 assert.equal((await op("_messages",[group])).messages.length,2);
 await db.exec("reset role");
 await db.query("insert into public.user_blocks values($1,$2)",[owner,member]);
 await switchTo(owner);
 assert.equal((await op("_messages",[group])).messages.length,1);
 assert.equal((await op("_members",[group])).length,1);
 assert.equal(await op("_read",[group,reply]),false);
 await switchTo(member);
 assert.equal((await op("_members",[group])).length,1);
 assert.equal((await op("_messages",[group])).messages.length,1);
 await switchTo(admin);
 assert.equal(await op("_respond",[group,true]),true);
 await switchTo(owner);
 assert.equal(await op("_manage",[group,admin,"admin"]),true);
 await db.exec("reset role");
 // Populate disposable history without consuming the request-rate budget.
 for(let i=101;i<=155;i++) await db.query("insert into hoopcheck_private_group.messages(group_id,id,sender_id,body) values($1,$2,$3,$4)",[group,id(i),admin,"history "+i]);
 await switchTo(owner);
 const page=await op("_messages",[group]);
 assert.equal(page.messages.length,50);
 assert.equal(page.has_more,true);
 assert.equal(page.messages.at(-1).id,id(155));
 const older=await op("_messages",[group,page.messages[0].id]);
 assert.equal(older.has_more,false);
 assert.equal(older.messages.length,6);
 assert.equal(older.messages[0].id,message);
 assert.equal((await op("s")).groups[0].unread_count,55);
 assert.equal(await op("_read",[group,id(155)]),true);
 assert.equal((await op("s")).groups[0].unread_count,0);
 await switchTo(admin);
 assert.equal(await op("_manage",[group,member,"remove"]),true);
 await switchTo(member);
 await assert.rejects(()=>op("_messages",[group]),denial);
 await assert.rejects(()=>op("_send",[group,id(20),"removed"]),denial);
 await db.exec("reset role");
 await db.query("insert into public.account_deletion_requests values($1,'pending')",[admin]);
 await switchTo(admin);
 await assert.rejects(()=>op("s"),denial);
 await assert.rejects(()=>db.query("select * from hoopcheck_private_group.export_owned($1)",[owner]),denial);
 await db.exec("reset role");
 const ownerExport=(await db.query("select * from hoopcheck_private_group.export_owned($1)",[owner])).rows;
 assert.deepEqual(ownerExport.filter(row=>row.section==="private_group_messages").map(row=>row.payload.id),[message]);
 assert.equal(ownerExport.some(row=>JSON.stringify(row.payload).includes(admin)),false);
 await db.query("delete from public.profiles where id=$1",[owner]);
 const retained=(await db.query("select creator_id from hoopcheck_private_group.groups where id=$1",[group])).rows;
 assert.deepEqual(retained,[{creator_id:null}]);
 assert.equal((await db.query("select * from hoopcheck_private_group.export_owned($1)",[owner])).rows.length,0);
 assert.equal((await db.query("select count(*)::int as count from hoopcheck_private_group.messages where sender_id=$1",[admin])).rows[0].count,55);
 } finally {await db.close();}
});
