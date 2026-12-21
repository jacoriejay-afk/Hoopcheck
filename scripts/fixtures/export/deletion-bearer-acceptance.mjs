// Genuine disposable GoTrue/PostgREST session guard check only.
// No finalizer, Auth deletion, receipt writer, or production connection.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export async function verifyDeletionBearer({workspace,owner,outside,sql,rpc,call,json,expectJson,markStage}) {
 assert.ok(uuid.test(owner.id)&&uuid.test(outside.id)&&owner.id!==outside.id);
 markStage("deletion exact session helpers");
 const src=await readFile(join(workspace,"supabase/candidates/appstore_deletion_account_freeze.sql"),"utf8");
 const start="CREATE TABLE IF NOT EXISTS hoopcheck_deletion_private.frozen_accounts(";
 const end="-- Existing policies remain unchanged.";
 const from=src.indexOf(start),to=src.indexOf(end);
 assert.ok(src.split(start).length===2&&src.split(end).length===2&&from>=0&&to>from&&to-from<10000);
 sql(`BEGIN; CREATE SCHEMA hoopcheck_deletion_private;
   CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY);
   ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
   REVOKE ALL ON public.account_deletion_requests FROM public,anon,authenticated,service_role;
   ${src.slice(from,to)}
   COMMIT; NOTIFY pgrst, 'reload schema';`);
 const confirm=token=>rpc("confirm_active_account_session",{},{token});
 let ready=false;
 for(let i=0;i<12;i++){
  const res=await confirm(owner.token);
  if(res.status===200){assert.equal(await json(res),true);ready=true;break;}
  assert.equal(res.status,404);assert.equal((await json(res)).code,"PGRST202");
  if(i<11)await new Promise(resolve=>setTimeout(resolve,750));
 }
 assert.equal(ready,true);
 assert.equal(await expectJson(await confirm(outside.token)),true);
 markStage("live bearer freeze");
 const request=randomUUID();
 sql(`BEGIN; INSERT INTO public.account_deletion_requests VALUES ('${request}');
  INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id) VALUES ('${owner.id}','${request}'); COMMIT;`);
 assert.equal(sql(`SELECT count(*) FROM auth.sessions WHERE user_id='${owner.id}';`).trim(),"1");
 assert.equal(await expectJson(await confirm(owner.token)),false);
 assert.equal(await expectJson(await confirm(outside.token)),true);
 markStage("revoked bearer without freeze");
 const logout=await call("/auth/v1/logout?scope=global",{token:outside.token});
 assert.ok([200,204].includes(logout.status));await logout.body?.cancel();
 assert.equal(sql(`SELECT count(*) FROM auth.sessions WHERE user_id='${outside.id}';`).trim(),"0");
 assert.equal(sql(`SELECT count(*) FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id='${outside.id}';`).trim(),"0");
 assert.equal(await expectJson(await confirm(outside.token)),false);
 console.log("isolated_signed_deletion_active_frozen_revoked_session_helper_pass");
}
