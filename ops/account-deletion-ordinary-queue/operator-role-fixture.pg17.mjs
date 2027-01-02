// SQL emission only, called by the guarded disposable PostgreSQL fixture.
export function emitOperatorRoleFixture(read, systemId) {
  if (!/^[0-9]+$/.test(systemId)) throw Error("Disposable cluster ID required");
  const script=read("ops/account-deletion-ordinary-queue/signed-in/operator-role-review-only.sql")
    .replaceAll("'7720368535670470033'","'"+systemId+"'")
    .replace(/ROLLBACK;\s*$/,"COMMIT;\n");
  if (!script.endsWith("COMMIT;\n")) throw Error("Role candidate changed");
  const id="99999999-9999-4999-8999-999999999999";
  console.log("ALTER TABLE auth.users ADD COLUMN email_confirmed_at timestamptz, ADD COLUMN deleted_at timestamptz;");
  const tables=[
    ["hoopcheck_app_review_private","lease_keys","revoked_at"],
    ["hoopcheck_app_review_qualification","permit","expires_at,restored_at"],
    ["hoopcheck_v10_qualification_private","permit","expires_at,finished_at"],
    ["hoopcheck_group_signed_fixture","permit","expires_at,finished_at"],
    ["hoopcheck_notification_qualification_private","permit","expires_at,proof_complete"],
    ["hoopcheck_v9_qualification_private","permits","expires_at"],
    ["hoopcheck_dm_provider_fixture_private","permit","expires_at"],
    ["hoopcheck_reel_submission_private","direct_mux_launch_permit","expires_at,spent_at"],
    ["hoopcheck_story_inspection","mux_test_permits","expires_at,stopped_at"]
  ];
  for (const [schema,table,columns] of tables) {
    console.log("CREATE SCHEMA "+schema+"; CREATE TABLE "+schema+"."+table+"("+
      columns.split(",").map(c=>c+(c==="proof_complete"?" boolean":" timestamptz")).join(",")+");");
  }
  console.log("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('"+id+"','operator@example.invalid',clock_timestamp());");
  console.log("INSERT INTO hoopcheck_deletion_private.signed_queue_qualification_permit"+
    "(run_id,sha,browser_origin,fixture_id,owner_id,request_id,operator_id,expires_utc) VALUES"+
    "('654321',repeat('b',40),'https://isolated-review-test.vercel.app',"+
    "'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',"+
    "'33333333-3333-4333-8333-333333333333','"+id+"',clock_timestamp()+interval '4 minutes');");
  console.log("\\set run_id 654321\n\\set source_sha "+ "b".repeat(40)+
    "\n\\set operator_id "+id+"\n\\set reviewed_origin https://isolated-review-test.vercel.app"+
    "\n\\set expected_email operator@example.invalid");
  console.log("\\set mode grant");
  console.log(script);
  console.log("DO $test$ BEGIN IF NOT EXISTS(SELECT FROM public.admin_roles ar JOIN "+
    "hoopcheck_deletion_private.signed_queue_qualification_permit p ON p.operator_id=ar.user_id "+
    "WHERE p.run_id='654321' AND ar.role='admin' AND ar.xmin::text=p.role_grant_xid AND p.role_revoked_at IS NULL)"+
    " THEN RAISE EXCEPTION 'Grant journal mismatch'; END IF; END $test$;");
  console.log("\\set mode revoke");
  console.log(script);
  console.log("DO $test$ BEGIN IF EXISTS(SELECT FROM public.admin_roles WHERE user_id='"+id+"') OR NOT EXISTS("+
    "SELECT FROM hoopcheck_deletion_private.signed_queue_qualification_permit WHERE run_id='654321' "+
    "AND role_grant_xid IS NOT NULL AND role_revoked_at IS NOT NULL) THEN RAISE EXCEPTION 'Revocation mismatch'; END IF; END $test$;");
  console.log("DELETE FROM hoopcheck_deletion_private.signed_queue_qualification_permit WHERE run_id='654321';"+
    " DELETE FROM auth.users WHERE id='"+id+"';");
}
