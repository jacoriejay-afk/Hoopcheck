// CI-local disposable PostgreSQL only. Exact #1786 review snapshots are pinned
// to Git blob IDs; rewire to the reviewed canonical files after #1786 promotes.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const snapshots=[
 ["./fixtures/dm2_notice_source_1786.fixture.sql","b9fd4155498202b7993b0b23af82a8a271babd47"],
 ["./fixtures/dm2_notice_retirement_1786.fixture.sql","d4c7a488a34bebbd28b6760add2b4c3e148a3bf6"]
];
const [source,retirement]=snapshots.map(([path])=>read(path));
const candidate=read("../dm2_os_push_dark_review_only.sql");
// Guard regression uses the real candidate preflight, not a mock. Each
// deliberate catalog drift must be rejected before any candidate DDL.
const guard=candidate.slice(candidate.indexOf("DO $guard$"),candidate.indexOf("END $guard$;")+"END $guard$;".length);
const guardDrifts=[
 "CREATE OR REPLACE FUNCTION hoop_dm_private.notice_eligible(p_message uuid,p_conversation uuid,p_recipient uuid,p_kind text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT true $$;",
 "ALTER TABLE hoopcheck_push_private.deliveries DROP CONSTRAINT deliveries_notice_id_fkey; ALTER TABLE hoopcheck_push_private.deliveries ADD CONSTRAINT wrong_fk FOREIGN KEY(device_id) REFERENCES public.notifications(id) ON DELETE CASCADE;",
 "ALTER TABLE hoopcheck_push_private.provider_tickets DROP CONSTRAINT provider_tickets_notice_id_device_id_fkey; ALTER TABLE hoopcheck_push_private.provider_tickets ADD CONSTRAINT wrong_fk FOREIGN KEY(device_id,notice_id) REFERENCES hoopcheck_push_private.deliveries(notice_id,device_id) ON DELETE CASCADE;",
 "GRANT EXECUTE ON FUNCTION hoop_dm_private.notice_eligible(uuid,uuid,uuid,text) TO authenticated;",
 "ALTER TABLE hoop_dm_private.conversations DISABLE TRIGGER retire_dm2_conversation_notices;"
];
function guardRegressions(){
 const delimiter="$guard_regression$";
 assert.ok(!guard.includes(delimiter));
 // PL/pgSQL nested exception block is a subtransaction: each mutation and
 // the failed preflight are rolled back atomically before the original fixture.
 return guardDrifts.map(drift=>{
   assert.ok(!drift.includes(delimiter));
   return "DO $regression$ BEGIN BEGIN EXECUTE "+delimiter+drift+delimiter+
    "; EXECUTE "+delimiter+guard+delimiter+
    "; RAISE EXCEPTION 'DM2 stale prerequisite was admitted' USING ERRCODE='XX000';"+
    " EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Exact DM2 notice, push and retirement parity required' THEN RAISE; END IF;"+
    " END; END $regression$;";
 }).join("\n");
}
const pushDefs=read("./fixtures/private_chat_push_installed_20261226.fixture.sql");
const blobHash=content=>createHash("sha1").update("blob "+Buffer.byteLength(content)+"\0").update(content).digest("hex");
test("DM2 OS push fixture pins both reviewed prerequisite SQL files and remains rollback-only",()=>{
 for(const [path,sha] of snapshots)assert.equal(blobHash(read(path)),sha);
 assert.match(candidate,/ROLLBACK;\s*$/);
 assert.match(candidate,/INSERT INTO hoopcheck_push_private\.dm2_config VALUES\(true,false\);/);
 // Preserve the precise installed legacy and private-group SQL prefix.
 const original=pushDefs.split("$function$;")[0].split("$function$\n")[1];
 assert.ok(candidate.includes(original.trimEnd().replace(/;$/,"")+" OR ("));
});
function unwrap(sql){
 assert.match(sql,/^BEGIN;\s*$/m);assert.match(sql,/(?:COMMIT|ROLLBACK);\s*$/);
 return sql.replace(/^BEGIN;\s*$/m,"").replace(/(?:COMMIT|ROLLBACK);\s*$/,"");
}
// Substitute ONLY synthetic prerequisite helper digests, in disposable DB.
// The live push eligible, queue_notice, and queue_group_notice digests remain
// untouched and must match the exact restored live definitions.
function reviewedInFixture(sql,pairs){
 assert.ok(!sql.includes("$fixture_candidate$"));
 let expr="$fixture_candidate$"+unwrap(sql)+"$fixture_candidate$";
 for(const [reg,digest] of pairs)expr="replace("+expr+",'"+digest+"',(select md5(prosrc) from pg_proc where oid='"+reg+"'::regprocedure))";
 return "SELECT "+expr+"\n\\gexec\n";
}
test("composed real DM2 notice, push and retirement SQL in CI fixture",{
 skip:process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_WORKFLOW!=="Private chat push offline acceptance"
},()=>{
 const sql=["BEGIN;",read("./fixtures/dm2_os_push_setup.fixture.sql"),
 reviewedInFixture(source,[
 ["hoop_dm_private.actor()","87f93b2213e75504f5ddbe3924f56586"],
 ["hoop_dm_private.member_ok(uuid)","ee511a0b29c4a1f678aa56677bff4b78"],
 ["hoop_dm_private.blocked(uuid,uuid)","2050d01d2cabebef904e0aa850b5c2dd"],
 ["hoop_dm_private.peer(uuid,uuid,boolean)","5687b78b297d93f10196c25e33db36c5"]]),
 reviewedInFixture(retirement,[
 ["hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)","02f235f4ed732a718aa04e328bd79a83"],
 ["hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)","4997f6f30d83a9471ab9b931dfadb4c8"],
 ["hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)","61b4b208c031433e936df39b131c3ab8"],
 ["hoopcheck_export_private.work_one()","253468c3fe889dc23b06f3e03936e3c6"],
 ["hoopcheck_export_private.work_one_comment_v9()","8bdec4de45461dfae6fcab5ec6f3455a"],
 ["hoop_dm_private.prepare_reviewed_erasure(uuid)","22213846e9eec9c1f50b17601ef54d83"]]),
 unwrap(read("../../migrations/20261222110300_private_chat_push_foundation.sql")),
 unwrap(read("../../migrations/20261222110400_private_chat_push_expo_receipts.sql")),
 "CREATE TABLE hoopcheck_push_private.group_config(singleton boolean PRIMARY KEY,enabled boolean); INSERT INTO hoopcheck_push_private.group_config VALUES(true,false);",
 pushDefs,
 "CREATE TRIGGER queue_private_group_os_push AFTER INSERT ON public.notifications FOR EACH ROW WHEN (((new.target_type = 'private_group_event'::text) AND (new.notification_type = 'private_group_message'::text))) EXECUTE FUNCTION hoopcheck_push_private.queue_group_notice();",
 guardRegressions(),unwrap(candidate),read("./fixtures/dm2_os_push_cases.fixture.sql"),"ROLLBACK;"].join("\n");
 const child=spawnSync("psql",["-X","-h","127.0.0.1","-U","postgres","-d","fixture","-v","ON_ERROR_STOP=1","-A","-t","-q"],{
  input:sql,encoding:"utf8",timeout:45000,env:{PATH:process.env.PATH,PGPASSWORD:"fixture"}
 });
 assert.equal(child.status,0,child.stderr||String(child.error));
 assert.match(child.stdout,/PASS composed DM2 notice\/queue\/resolve\/retirement; synthetic only/);
});
