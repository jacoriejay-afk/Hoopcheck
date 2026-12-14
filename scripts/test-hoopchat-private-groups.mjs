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

test("private replies, reactions and expiring typing follow current participant and block boundaries",async()=>{
 const db = new PGlite();
 try {
 await db.exec(fixture);
 await db.exec("begin;"+sql+"commit;");
 for (const subject of [owner,member,outsider])
  await db.query("insert into public.profiles values($1,$2,true,'normal')",[subject, "Fixture"]);
 await db.query("insert into public.player_contact_requests values($1,$2,'accepted')",[owner,member]);
 async function identity(subject) {
  await db.exec("reset role");
  await db.query("select set_config('fixture.subject',$1,false), set_config('fixture.session','yes',false), set_config('fixture.mfa','yes',false)",[subject]);
  await db.exec("set role authenticated");
 }
 async function op(name,args=[]) {
  const refs = args.map((_,index)=>"$"+(index+1)).join(",");
  return (await db.query(`select public.hoopchat_private_group_${name}(${refs}) as result`,args)).rows[0].result;
 }
 const old=id(40);
 await identity(owner);
 await op("create",["Court",group]); await op("send",[group,old,"Older history"]);
 await op("invite",[group,member]);
 await identity(member);
 await op("respond",[group,true]);
 await assert.rejects(()=>op("send",[group,reply,"Hidden reply",old]),denial);
 await assert.rejects(()=>op("react",[group,old,"👍",true]),denial);
 await op("typing_set",[group,true]);
 await identity(owner);
 assert.deepEqual(await op("typing",[group]),[{user_id:member,display_name:"Fixture"}]);
 await identity(outsider);
 await assert.rejects(()=>op("typing",[group]),denial);
 await assert.rejects(()=>op("typing_set",[group,true]),denial);
 await identity(member);
 assert.deepEqual(await op("typing",[group]),[]);
 await op("send",[group,message,"Can we watch film?"]);
 await identity(owner);
 assert.deepEqual(await op("typing",[group]),[]);
 await op("send",[group,reply,"Yes",message]);
 await op("send",[group,reply,"Yes",message]);
 await assert.rejects(()=>op("send",[group,reply,"Yes",old]),{code:"22023"});
 await assert.rejects(()=>op("react",[group,reply,"not an emoji key",true]),{code:"22023"});
 await op("react",[group,message,"🏀",true]); await op("react",[group,message,"🏀",true]);
 const received=(await op("messages",[group])).messages;
 assert.deepEqual(received.at(-1).reply_preview,{id:message,sender_id:member,body:"Can we watch film?"});
 assert.deepEqual(received.find(x=>x.id===message).reactions,[{emoji:"🏀",count:1,reacted:true}]);
 await identity(member);
 assert.deepEqual((await op("messages",[group])).messages[0].reactions,[{emoji:"🏀",count:1,reacted:false}]);
 await op("typing_set",[group,true]);
 await db.exec("reset role");
 await db.query("update hoopcheck_private_group.typing set expires_at=statement_timestamp()-interval '1 second'");
 await identity(owner);
 assert.deepEqual(await op("typing",[group]),[]);
 await db.exec("reset role");
 await db.query("insert into public.user_blocks values($1,$2)",[member,owner]);
 await identity(owner);
 const blocked=(await op("messages",[group])).messages;
 assert.equal(blocked.some(x=>x.id===message),false);
 assert.equal(blocked.find(x=>x.id===reply).reply_to_id,null);
 assert.equal(blocked.find(x=>x.id===reply).reply_preview,null);
 await assert.rejects(()=>op("react",[group,message,"🏀",false]),denial);
 await identity(member);
 await op("typing_set",[group,true]);
 await identity(owner);
 assert.deepEqual(await op("typing",[group]),[]);
 await op("manage",[group,member,"remove"]);
 await identity(member);
 await assert.rejects(()=>op("react",[group,reply,"❤️",true]),denial);
 await db.exec("reset role");
 await db.query("delete from public.profiles where id=$1",[member]);
 const preserved=(await db.query("select body,reply_to_id from hoopcheck_private_group.messages where id=$1",[reply])).rows;
 assert.deepEqual(preserved,[{body:"Yes",reply_to_id:null}]);
 } finally { await db.close(); }
});

test("optional realtime invalidations address only eligible active sessions and never deliver message data",async()=>{
 const db=new PGlite();
 try {
 await db.exec(fixture);
 await db.exec(`
 CREATE SCHEMA realtime; CREATE SCHEMA hoopcheck_deletion_private;
 CREATE TABLE auth.users(id uuid primary key,role text,banned_until timestamptz);
 CREATE TABLE auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz,created_at timestamptz default now());
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
 CREATE TABLE realtime.messages(topic text,extension text,event text,payload jsonb,private boolean);
 ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
   'SELECT jsonb_build_object(''session_id'',current_setting(''fixture.session_id'',true))';
 CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS
   'SELECT current_setting(''fixture.topic'',true)';
 CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS
   'INSERT INTO realtime.messages(topic,extension,event,payload,private) VALUES($3,''broadcast'',$2,$1,$4)';
 GRANT USAGE ON SCHEMA realtime TO authenticated,anon;
 GRANT SELECT,INSERT ON realtime.messages TO authenticated,anon;
 -- Existing permissive policy must not grant cross-session reads or writes.
 CREATE POLICY fixture_existing ON realtime.messages FOR ALL TO anon,authenticated USING(true) WITH CHECK(true);
 `);
 await db.exec("begin;"+sql+"commit;");
 await db.exec("begin;"+readFileSync(new URL("../supabase/candidates/hoopchat_private_group_broadcast_review_only.sql",import.meta.url),"utf8")+"commit;");
 const sessions = new Map([[owner,id(61)],[member,id(62)],[outsider,id(63)]]);
 for(const [subject,session] of sessions){
  await db.query("insert into public.profiles values($1,'Fixture',true,'normal')",[subject]);
  await db.query("insert into auth.users values($1,'authenticated',null)",[subject]);
  await db.query("insert into auth.sessions(id,user_id) values($1,$2)",[session,subject]);
 }
 await db.query("insert into public.player_contact_requests values($1,$2,'accepted')",[owner,member]);
 const topic = subject => "hoopchat-pg-session:"+sessions.get(subject);
 async function viewer(subject,selected=topic(subject),role="authenticated"){
  await db.exec("reset role");
  await db.query("select set_config('fixture.subject',$1,false),set_config('fixture.session','yes',false),set_config('fixture.mfa','yes',false),set_config('fixture.session_id',$2,false),set_config('fixture.topic',$3,false)",
   [subject,sessions.get(subject),selected]);
  await db.exec("set role "+role);
 }
 async function op(name,args=[]) {
  const refs=args.map((_,i)=>"$"+(i+1)).join(",");
  return (await db.query(`select public.hoopchat_private_group_${name}(${refs}) as result`,args)).rows[0].result;
 }
 await viewer(owner);
 await op("create",["Court",group]); await op("invite",[group,member]);
 await viewer(member); await op("respond",[group,true]);
 await viewer(owner); await op("send",[group,message,"private basketball draft"]);
 await viewer(member);
 assert.deepEqual((await db.query("select topic,event,payload,private from realtime.messages")).rows,
  [{topic:topic(member),event:"invalidate",payload:{},private:true}]);
 await viewer(member,topic(owner));
 assert.deepEqual((await db.query("select * from realtime.messages")).rows,[]);
 await viewer(member);
 await assert.rejects(()=>db.query("insert into realtime.messages values($1,'broadcast','invalidate','{}',true)",[topic(member)]),denial);
 await viewer(member,topic(member),"anon");
 assert.deepEqual((await db.query("select * from realtime.messages")).rows,[]);
 await viewer(owner);
 await op("manage",[group,member,"remove"]);
 await op("send",[group,reply,"after removal"]);
 await db.exec("reset role");
 const rows=(await db.query("select topic,event,payload,private from realtime.messages")).rows;
 assert.equal(rows.filter(row=>row.topic===topic(member)).length,1);
 assert.equal(rows.filter(row=>row.topic===topic(outsider)).length,0);
 assert.equal(rows.filter(row=>row.topic===topic(owner)).length,2);
 assert.ok(rows.every(row=>row.event==="invalidate"&&row.private&&Object.keys(row.payload).length===0));
 await db.query("delete from auth.sessions where id=$1",[sessions.get(owner)]);
 // Trigger send selection independently respects revocation even in this
 // synthetic fixture whose caller session assertion is a toggled stub.
 await db.query("insert into hoopcheck_private_group.messages(group_id,id,sender_id,body) values($1,$2,$3,$4)",[group,id(16),owner,"after revoked session"]);
 assert.equal((await db.query("select count(*)::int as count from realtime.messages")).rows[0].count,3);
 } finally { await db.close(); }
});

test("private group alerts use generic deduped notices and respect current visibility and preferences",async()=>{
 const db = new PGlite();
 try {
 await db.exec(fixture);
 await db.exec(`
 CREATE SCHEMA hoopcheck_deletion_private;
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
 CREATE TABLE public.user_preferences(user_id uuid primary key,notifications_enabled boolean not null);
 CREATE TABLE public.notifications(id uuid primary key,user_id uuid not null,
   target_type text not null check(target_type in ('team','conversation')),
   target_id uuid not null,notification_type text not null check(notification_type in ('review','chat_message')),
   title text not null,body text not null,read_at timestamptz,created_at timestamptz not null default now());
 ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
 GRANT USAGE ON SCHEMA auth TO authenticated;
 GRANT SELECT,UPDATE ON public.notifications TO authenticated;
 CREATE POLICY fixture_notice_own ON public.notifications FOR ALL TO authenticated
   USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
 `);
 await db.exec("begin;"+sql+"commit;");
 await db.exec(readFileSync(new URL("../supabase/candidates/hoopchat_private_group_notifications_review_only.sql",import.meta.url),"utf8"));
 for(const subject of [owner,member,admin,outsider]){
  await db.query("insert into public.profiles values($1,'Fixture',true,'normal')",[subject]);
  await db.query("insert into public.user_preferences values($1,$2)",[subject,subject!==admin]);
  if(subject===member||subject===admin)await db.query("insert into public.player_contact_requests values($1,$2,'accepted')",[subject,owner]);
 }
 async function identity(subject,mfa=true){
  await db.exec("reset role");
  await db.query("select set_config('fixture.subject',$1,false),set_config('fixture.session','yes',false),set_config('fixture.mfa',$2,false)",[subject,mfa?"yes":"no"]);
  await db.exec("set role authenticated");
 }
 async function op(name,args=[]) {
  return (await db.query(`select public.hoopchat_private_group_${name}(${args.map((_,i)=>"$"+(i+1))}) as result`,args)).rows[0].result;
 }
 const alerts=async()=> (await db.query("select * from public.notifications order by id")).rows;
 const verifyVisibility=async(event,unread)=> (await db.query("select hoopcheck_private_group.notification_visible($1,$2,$3) as allowed",[member,event,unread])).rows[0].allowed;
 await identity(owner);
 await op("create",["Restricted clubhouse title",group]); await op("invite",[group,member]); await op("invite",[group,admin]);
 await identity(member); await op("respond",[group,true]);
 assert.deepEqual(await op("notification_preferences",[group]),{muted:false});
 await identity(admin); await op("respond",[group,true]);
 await identity(owner); await op("send",[group,id(17),"before activation"]);
 await db.exec("reset role"); assert.deepEqual(await alerts(),[]);
 await db.query("update hoopcheck_private_group.notification_config set enabled=true");
 await identity(owner); await op("send",[group,message,"restricted content"]); await op("send",[group,message,"restricted content"]);
 assert.deepEqual(await alerts(),[]);
 await identity(admin); assert.deepEqual(await alerts(),[]);
 await identity(member);
 const [alert]=await alerts();
 assert.equal((await alerts()).length,1);
 assert.equal(alert.user_id,member);
 assert.equal(alert.target_id,alert.id);
 assert.equal(alert.target_type,"private_group_event");
 assert.equal(alert.notification_type,"private_group_message");
 assert.equal(alert.title,"New HoopChat group message");
 assert.equal(alert.body,"Open HoopChat to view your private message.");
 assert.notEqual(alert.id,message);
 assert.notEqual(alert.id,group);
 assert.equal(JSON.stringify(alert).includes("Restricted clubhouse"),false);
 assert.deepEqual(await op("notification_target",[alert.id]),{group_id:group});
 await assert.rejects(()=>db.query("update public.notifications set target_type='team',notification_type='review' where id=$1",[alert.id]),denial);
 await identity(outsider); assert.equal(await op("notification_target",[alert.id]),null);
 await identity(member,false); assert.deepEqual(await alerts(),[]);
 await identity(member); await op("notification_set",[group,true]);
 assert.deepEqual(await op("notification_preferences",[group]),{muted:true});
 assert.equal(await op("notification_target",[alert.id]),null);
 assert.deepEqual(await alerts(),[]);
 await identity(owner); await op("send",[group,id(18),"muted"]);
 await identity(member); await op("notification_set",[group,false]);
 assert.equal((await alerts()).length,1);
 await db.exec("reset role"); assert.equal(await verifyVisibility(alert.id,true),false);
 await identity(owner); await op("send",[group,reply,"now visible"]);
 await identity(member);
 const latest=(await alerts()).find(n=>n.read_at===null); assert.ok(latest);
 await db.exec("reset role"); assert.equal(await verifyVisibility(latest.id,true),true);
 await db.query("update public.user_preferences set notifications_enabled=false where user_id=$1",[member]);
 await identity(member); assert.equal(await op("notification_target",[latest.id]),null);
 await db.exec("reset role"); await db.query("update public.user_preferences set notifications_enabled=true where user_id=$1",[member]);
 await db.query("insert into hoopcheck_deletion_private.frozen_accounts values($1)",[owner]);
 assert.equal(await verifyVisibility(latest.id,true),false);
 await db.query("delete from hoopcheck_deletion_private.frozen_accounts");
 await db.query("insert into public.user_blocks values($1,$2)",[member,owner]);
 await identity(member); assert.equal(await op("notification_target",[latest.id]),null);
 await db.exec("reset role"); await db.query("delete from public.user_blocks");
 await identity(member); await op("read",[group,reply]);
 assert.ok((await alerts()).every(n=>n.read_at!==null));
 await identity(owner); await op("manage",[group,member,"remove"]);
 await identity(member); assert.equal(await op("notification_target",[latest.id]),null);
 await db.exec("reset role"); assert.deepEqual(await alerts(),[]);
 // Existing alerts remain under their original rules.
 await db.query("insert into public.notifications(id,user_id,target_type,target_id,notification_type,title,body) values($1,$2,'team',$3,'review','Fixture','Review')",[id(16),member,group]);
 await identity(member); assert.equal((await alerts())[0].notification_type,"review");
 } finally { await db.close(); }
});
