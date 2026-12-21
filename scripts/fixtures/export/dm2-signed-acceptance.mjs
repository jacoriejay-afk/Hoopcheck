import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {join} from "node:path";

export async function verifyDm2({workspace,owner:fan,outside:player,create,sql,rpc,json,expectJson,markStage}){
 const stranger=await create("stranger");
 const ids=[fan.id,player.id,stranger.id];
 assert.equal(new Set(ids).size,3);
 assert.ok(ids.every(x=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)));
 const read=p=>readFile(join(workspace,"supabase",p),"utf8");
 const slice=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x);return s.slice(x,y);};
 const [fixture,freeze,mfa,...chain]=await Promise.all([
  "candidates/tests/dm2_hoopchat_requests_privacy_isolated.mjs",
  "candidates/appstore_deletion_account_freeze.sql",
  "migrations/20261118162456_opted_in_mfa_enforcement.sql",
  "migrations/20261219090000_dm1_basic_direct_messages.sql",
  "migrations/20261219090100_dm1_account_privacy.sql",
  "migrations/20261219090200_dm1_report_retention.sql",
  "candidates/dm_requests_across_roles_review_only.sql",
  "migrations/20261220090000_dm_hoopchat_requests_privacy.sql",
  "migrations/20261220090100_dm_hoopchat_message_actions.sql"
 ].map(read));
 markStage("DM2 fresh schema");
 sql(`
 DO $f$ BEGIN
  IF current_database()<>'postgres' OR current_user<>'postgres'
  OR EXISTS(SELECT FROM pg_tables WHERE schemaname='public')
  OR (SELECT count(*) FROM auth.users)<>3
  OR (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL AND id IN ('${ids.join("','")}'))<>3
  THEN RAISE EXCEPTION 'fresh synthetic database required'; END IF;
 END $f$;
 CREATE SCHEMA hoopcheck_security;
 CREATE SCHEMA hoopcheck_deletion_private;
 GRANT USAGE ON SCHEMA hoopcheck_security TO authenticated;
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
 CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
 ${slice(fixture,"create table public.profiles","create publication supabase_realtime")}
 ${slice(freeze,"CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.caller_not_frozen()","-- Existing policies remain unchanged.")}
 ${slice(mfa,"CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied()","-- Restrictive policies AND")}
 INSERT INTO public.profiles(id,account_type,display_name,username,player_verified) VALUES
 ('${fan.id}','fan','Club Insider','clubinsider',false),('${player.id}','player','Pro Hooper','prohooper',true),
 ('${stranger.id}','player','Other Synthetic','othersynthetic',false);
 `);
 for(const migration of chain)sql(migration);
 sql("NOTIFY pgrst, 'reload schema';");
 markStage("DM2 signed session");
 const call=(who,name,data={})=>rpc(name,data,{token:who.token});
 const readRpc=async(who,name,args)=>expectJson(await call(who,name,args));
 const forbidden=async(who,name,args)=>{
  const response=await call(who,name,args); assert.equal(response.status,403);
  assert.equal((await json(response)).code,"42501");
 };
 let ready=false;
 for(let attempt=0;attempt<12;attempt++){
  const res=await call(fan,"confirm_active_account_session");
  if(res.status===200&&await json(res)===true){ready=true;break;}
  void res.body?.cancel().catch(()=>{});
  await new Promise(resolve=>setTimeout(resolve,750));
 }
 assert.ok(ready);
 for(const who of [player,stranger])assert.equal(await readRpc(who,"confirm_active_account_session"),true);
 const target={p_member_id:player.id};
 markStage("DM2 defaults off");
 assert.equal(sql("select count(*) from hoop_dm_private.config where not enabled and not requests_enabled").trim(),"1");
 await forbidden(fan,"hoop_dm_open",target);
 sql("UPDATE hoop_dm_private.config SET enabled=true, requests_enabled=true;");
 markStage("DM2 signed first send and privacy");
 const opened=await readRpc(fan,"hoop_dm_open",target);
 assert.equal(opened.route,"request");assert.equal(opened.status,"pending");
 const c={p_conversation_id:opened.conversation_id};
 assert.match(c.p_conversation_id,/^[0-9a-f-]{36}$/);
 assert.equal(Number(await readRpc(player,"hoop_dm_request_count")),0);
 await forbidden(player,"hoop_dm_history",c);
 await forbidden(player,"hoop_dm_accept",c);
 const message="Synthetic first message";
 await readRpc(fan,"hoop_dm_send",{...c,p_message_id:randomUUID(),p_body:message});
 await forbidden(stranger,"hoop_dm_history",c);
 const pending=await readRpc(player,"hoop_dm_pending_conversations");
 assert.equal(pending.length,1);assert.equal(pending[0].conversation_id,c.p_conversation_id);
 assert.equal(pending[0].preview,message);
 assert.deepEqual(await readRpc(player,"hoop_dm_requests"),[]);
 const fanBefore={
  inbox:await readRpc(fan,"hoop_dm_inbox_v2"),
  history:await readRpc(fan,"hoop_dm_history",c),
  unread:await readRpc(fan,"hoop_dm_unread")
 };
 markStage("DM2 decline is silent");
 assert.equal(await readRpc(player,"hoop_dm_decline",c),true);
 assert.deepEqual(await readRpc(player,"hoop_dm_pending_conversations"),[]);
 assert.deepEqual(await readRpc(fan,"hoop_dm_inbox_v2"),fanBefore.inbox);
 assert.deepEqual(await readRpc(fan,"hoop_dm_history",c),fanBefore.history);
 assert.equal(await readRpc(fan,"hoop_dm_unread"),fanBefore.unread);
 assert.equal(Number(await readRpc(player,"hoop_dm_unread")),0);
 const second=randomUUID();
 await readRpc(fan,"hoop_dm_send",{...c,p_message_id:second,p_body:"Synthetic follow-up"});
 assert.equal((await readRpc(player,"hoop_dm_pending_conversations"))[0]?.conversation_id,c.p_conversation_id);
 assert.equal(await readRpc(player,"hoop_dm_accept",c),true);
 assert.deepEqual(await readRpc(player,"hoop_dm_pending_conversations"),[]);
 markStage("DM2 signed delivery and read sync");
 const synced=randomUUID();
 const send={...c,p_message_id:synced,p_body:"Synthetic after acceptance"};
 const sent=await readRpc(fan,"hoop_dm_send",send);
 assert.deepEqual(await readRpc(fan,"hoop_dm_send",send),sent);
 const inbox=await readRpc(player,"hoop_dm_inbox_v2");
 assert.ok(inbox.some(x=>x.conversation_id===c.p_conversation_id));
 const history=await readRpc(player,"hoop_dm_history",c);
 assert.ok(history.some(x=>x.body===message));
 const delivered=history.filter(x=>x.id===synced);
 assert.equal(delivered.length,1);
 assert.equal(delivered[0].body,send.p_body);
 assert.ok(Number(await readRpc(player,"hoop_dm_unread"))>0);
 assert.ok(Number(await readRpc(player,"hoop_dm_read",{...c,p_through_at:delivered[0].created_at,p_through_id:synced}))>0);
 assert.equal(Number(await readRpc(player,"hoop_dm_unread")),0);
 sql(`INSERT INTO public.user_blocks VALUES ('${player.id}','${fan.id}');`);
 await forbidden(fan,"hoop_dm_history",c);
 sql("UPDATE hoop_dm_private.config SET enabled=false, requests_enabled=false;");
 console.log("Disposable signed DM2: default off, real sessions, first send, recipient separation, outsider denial, decline, consent, read sync and block passed.");
}
