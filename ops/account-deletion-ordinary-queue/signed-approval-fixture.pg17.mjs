// SQL emission for the guarded, disposable PostgreSQL fixture only.
export function emitSignedApprovalFixture(p,{preflightSql,seedSql,verifySql,cleanupSql},adjust) {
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
  for(const [schema,table,columns] of tables) {
    console.log("CREATE SCHEMA "+schema+"; CREATE TABLE "+schema+"."+table+"("+
      columns.split(",").map(c=>c+(c==="proof_complete"?" boolean":" timestamptz")).join(",")+");");
  }
  const session="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const signed={...p,session_id:session,browser_origin:"https://isolated-review-test.vercel.app"};
  console.log("ALTER TABLE auth.users ADD COLUMN deleted_at timestamptz;"+
    " DELETE FROM public.admin_roles WHERE user_id='"+p.operator_id+"';");
  console.log(adjust(preflightSql(signed)));
  console.log("INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES('"+p.owner_id+
    "','ordinary-queue+"+p.fixture_id+"@example.invalid',jsonb_build_object("+
    "'hc_ordinary_queue_fixture','"+p.fixture_id+"','hc_ordinary_queue_run','"+p.run_id+
    "','hc_ordinary_queue_sha','"+p.sha+"'));");
  console.log(adjust(seedSql(signed)));
  // Simulated JWT claims are confined to this disposable fixture.
  const claims=(sessionId)=>"SELECT set_config('request.jwt.claims',jsonb_build_object("+
    "'sub','"+p.operator_id+"','role','authenticated','iss','https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1',"+
    "'aal','aal1','session_id','"+sessionId+"',"+
    "'amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',extract(epoch from clock_timestamp())::bigint)))::text,false);";
  console.log(claims("ffffffff-ffff-4fff-8fff-ffffffffffff"));
  console.log("SET ROLE authenticated; DO $test$ BEGIN IF public.approve_signed_queue_qualification('"+
    p.request_id+"') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Wrong session accepted'; END IF; END $test$; RESET ROLE;");
  console.log(claims(session));
  console.log("SET ROLE authenticated; DO $test$ BEGIN"+
    " IF public.approve_signed_queue_qualification('ffffffff-ffff-4fff-8fff-ffffffffffff') IS DISTINCT FROM false"+
    " THEN RAISE EXCEPTION 'Wrong request accepted'; END IF;"+
    " IF public.approve_signed_queue_qualification('"+p.request_id+"') IS DISTINCT FROM true"+
    " THEN RAISE EXCEPTION 'Signed approval failed'; END IF;"+
    " IF public.approve_signed_queue_qualification('"+p.request_id+"') IS DISTINCT FROM false"+
    " THEN RAISE EXCEPTION 'Signed approval replayed'; END IF; END $test$; RESET ROLE;");
  console.log("DO $test$ BEGIN IF EXISTS(SELECT FROM public.admin_roles) OR NOT EXISTS("+
    "SELECT FROM hoopcheck_deletion_private.signed_queue_qualification_permit WHERE run_id='"+p.run_id+
    "' AND approval_attempted_at IS NOT NULL AND approval_succeeded_at IS NOT NULL)"+
    " THEN RAISE EXCEPTION 'Role persisted or receipt missing'; END IF; END $test$;");
  console.log(adjust(verifySql(signed)));
  console.log(adjust(cleanupSql(signed)));
  console.log("DELETE FROM auth.users WHERE id='"+p.owner_id+"';");
  console.log(adjust(preflightSql(signed)));
}
