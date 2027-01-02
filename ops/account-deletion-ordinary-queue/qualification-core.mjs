const systemId="7720368535670470033";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hashes=[
 ["complete_account_deletion_worker(uuid,uuid,uuid)","d17eb2d9e18836d53a311b3593f59025"],
 ["claim_account_deletion_worker()","70c4d9e6c96bc272976a044cf6255174"],
 ["assert_account_deletion_worker(uuid,uuid,uuid)","632b7383e8f63fb3a66d5053c4c3d7e2"],
 ["approve_ordinary_account_deletion(uuid)","0bebf7af76e0cf1208b50fad03d86bf8"],
 ["retire_completed_ordinary_account_deletion(uuid)","e67c6cc938e1da4e89811d4fa5963219"]
];
function need(ok){if(!ok) throw Error("Exact protected ordinary queue qualification held");}
function q(id){need(uuid.test(id));return "'"+id+"'::uuid";}
function email(p){return "ordinary-queue+"+p.fixture_id+"@example.invalid";}
function marker(p){
 return "u.id="+q(p.owner_id)+" AND lower(u.email)='"+email(p)+"'"+
  " AND u.raw_app_meta_data->>'hc_ordinary_queue_fixture'='"+p.fixture_id+"'"+
  " AND u.raw_app_meta_data->>'hc_ordinary_queue_run'='"+p.run_id+"'"+
  " AND u.raw_app_meta_data->>'hc_ordinary_queue_sha'='"+p.sha+"'";
}
// The signed path has no standing admin role. Its exact private permit binds
// the operator and session; the isolated RPC checks the real signed JWT.
function signedScope(p,success=false){
 if(!p.session_id) return "true";
 need(/^[1-9][0-9]{5,}$/.test(p.run_id) && /^[a-f0-9]{40}$/.test(p.sha)
  && /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(p.browser_origin));
 return "EXISTS(SELECT FROM hoopcheck_deletion_private.signed_queue_qualification_permit p"+
  " WHERE p.run_id='"+p.run_id+"' AND p.sha='"+p.sha+"' AND p.browser_origin='"+p.browser_origin+"'"+
  " AND p.fixture_id="+q(p.fixture_id)+" AND p.owner_id="+q(p.owner_id)+" AND p.request_id="+q(p.request_id)+
  " AND p.operator_id="+q(p.operator_id)+" AND p.claimed_session_id="+q(p.session_id)+" AND p.state='running'"+
  (success?" AND p.approval_succeeded_at IS NOT NULL":"")+")"+
  " AND NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id="+q(p.operator_id)+")";
}
function operatorScope(p){
 return p.session_id?signedScope(p):
  "EXISTS(SELECT FROM public.admin_roles WHERE user_id="+q(p.operator_id)+" AND trim(lower(role))='admin')";
}
function gates(){
 return [
  "IF current_user IS DISTINCT FROM 'postgres'",
  " OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '"+systemId+"'",
  " OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)",
  " OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled AND policy_version='hoopcheck-deletion-v1-owner-approved')",
  " OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())",
  " OR EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_test_qualification_permit WHERE closed_at IS NULL AND expires_at>clock_timestamp())",
  " OR NOT hoopcheck_deletion_private.completion_retirement_production_inventory_matches()",
  ...hashes.map(([sig,md5])=>" OR NOT EXISTS(SELECT FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private."+sig+"') AND md5(prosrc)='"+md5+"' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=\"\"']"+
   " AND proacl::text='{postgres=X/postgres,"+(sig.startsWith("approve_")||sig.startsWith("retire_")?"authenticated":"service_role")+"=X/postgres}')"),
  " THEN RAISE EXCEPTION 'Exact Test safeguards held'; END IF;"
 ].join("\n");
}
function lock(){return "LOCK TABLE public.account_deletion_requests,hoopcheck_deletion_private.worker_state,"+
 "hoopcheck_deletion_private.config,hoopcheck_deletion_private.worker_config IN SHARE ROW EXCLUSIVE MODE NOWAIT;";}
function historicalDigest(p){
 return "SELECT md5(coalesce(string_agg(md5(to_jsonb(r)::text),',' ORDER BY r.id),'')) "+
  "FROM public.account_deletion_requests r WHERE r.id<>"+q(p.request_id);
}
export function preflightSql(p){
 return "BEGIN; SET LOCAL search_path=''; SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='30s';\n"+
  "DO $guard$ BEGIN\n"+gates()+"\n"+
  "IF EXISTS(SELECT FROM pg_catalog.pg_stat_activity WHERE pid<>pg_backend_pid() AND backend_type='client backend' AND xact_start IS NOT NULL)"+
  " OR EXISTS(SELECT FROM auth.users WHERE id="+q(p.owner_id)+" OR lower(email)='"+email(p)+"')"+
  " OR NOT ("+operatorScope(p)+")"+
  " OR EXISTS(SELECT FROM pg_catalog.pg_locks WHERE pid<>pg_backend_pid() AND granted AND locktype='relation' AND mode IN ('RowExclusiveLock','ShareRowExclusiveLock','ExclusiveLock','AccessExclusiveLock'))"+
  " OR EXISTS(SELECT FROM public.account_deletion_requests WHERE id="+q(p.request_id)+" OR user_id="+q(p.owner_id)+")"+
  " THEN RAISE EXCEPTION 'Test lane or synthetic identity held'; END IF;\nEND $guard$;\n"+
  historicalDigest(p)+";\nROLLBACK;";
}
// This creates only a pending synthetic queue specimen. It does not qualify intake.
export function seedSql(p){
 return "BEGIN; SET LOCAL search_path=''; SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='30s';\n"+
  "DO $seed$ BEGIN\n"+gates()+"\n"+lock()+"\n"+
  "IF NOT EXISTS(SELECT FROM auth.users u WHERE "+marker(p)+")"+
  " OR EXISTS(SELECT FROM public.admin_roles WHERE user_id="+q(p.owner_id)+")"+
  " OR NOT ("+operatorScope(p)+")"+
  " OR EXISTS(SELECT FROM pg_catalog.pg_locks WHERE pid<>pg_backend_pid() AND granted AND locktype='relation' AND mode IN ('RowExclusiveLock','ShareRowExclusiveLock','ExclusiveLock','AccessExclusiveLock'))"+
  " OR EXISTS(SELECT FROM public.account_deletion_requests WHERE id="+q(p.request_id)+" OR user_id="+q(p.owner_id)+")"+
  " OR NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear("+q(p.owner_id)+"),false)"+
  " OR NOT coalesce(hoopcheck_deletion_private.known_shared_cascade_clear("+q(p.owner_id)+"),false)"+
  " OR NOT coalesce(hoopcheck_deletion_private.volume01_reward_owner_rows_absent("+q(p.owner_id)+"),false)"+
  " THEN RAISE EXCEPTION 'Synthetic queue specimen held'; END IF;\nEND $seed$;\n"+
  "INSERT INTO public.account_deletion_requests(id,user_id,scheduled_for) VALUES("+q(p.request_id)+","+q(p.owner_id)+",clock_timestamp());\nCOMMIT;";
}
export function verifySql(p){
 return "BEGIN; SET LOCAL search_path=''; SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='30s';\n"+
  "DO $verify$ BEGIN\n"+gates()+"\n"+
  "IF NOT ("+signedScope(p,true)+") OR NOT EXISTS(SELECT FROM auth.users u WHERE "+marker(p)+")"+
  " OR NOT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id"+
  " WHERE r.id="+q(p.request_id)+" AND r.user_id="+q(p.owner_id)+" AND r.status='pending'"+
  " AND w.next_step=1 AND w.fence IS NULL AND w.lease_until IS NULL AND w.approved_at IS NOT NULL"+
  " AND w.approved_by="+q(p.operator_id)+" AND w.approval_scope='ordinary_zero_financial'"+
  " AND w.policy_version='hoopcheck-deletion-v1-owner-approved')"+
  " THEN RAISE EXCEPTION 'Signed operator approval not proven'; END IF;\nEND $verify$;\nROLLBACK;";
}
export function cleanupSql(p){
 // Restrict deletion to the never-claimed synthetic queue row and its approval state.
 // Inspect every reviewed FK before deleting anything, including CASCADE edges.
 return "BEGIN; SET LOCAL search_path=''; SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='30s';\n"+
  "DO $cleanup$ DECLARE edge record; linked boolean; n integer; BEGIN\n"+gates()+"\n"+lock()+"\n"+
  "IF NOT ("+signedScope(p)+") OR NOT EXISTS(SELECT FROM auth.users u WHERE "+marker(p)+")"+
  " OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id="+q(p.owner_id)+")"+
  " OR NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear("+q(p.owner_id)+"),false)"+
  " OR NOT coalesce(hoopcheck_deletion_private.known_shared_cascade_clear("+q(p.owner_id)+"),false)"+
  " OR NOT coalesce(hoopcheck_deletion_private.volume01_reward_owner_rows_absent("+q(p.owner_id)+"),false)"+
  " OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id="+q(p.owner_id)+" AND id<>"+q(p.request_id)+")"+
  " OR EXISTS(SELECT FROM public.account_deletion_requests WHERE id="+q(p.request_id)+" AND (user_id<>"+q(p.owner_id)+" OR status<>'pending'))"+
  " OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE request_id="+q(p.request_id)+
  " AND (next_step<>1 OR fence IS NOT NULL OR lease_until IS NOT NULL"+
  " OR (approved_by IS NOT NULL AND (approved_by<>"+q(p.operator_id)+
  " OR approval_scope IS DISTINCT FROM 'ordinary_zero_financial' OR policy_version IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'))))"+
  " THEN RAISE EXCEPTION 'Synthetic cleanup scope held'; END IF;\n"+
  "IF EXISTS(SELECT FROM pg_catalog.pg_constraint k LEFT JOIN pg_catalog.pg_attribute a"+
  " ON a.attrelid=k.confrelid AND a.attnum=k.confkey[1]"+
  " WHERE k.contype='f' AND k.confrelid IN ('public.account_deletion_requests'::regclass,'hoopcheck_deletion_private.worker_state'::regclass)"+
  " AND (cardinality(k.conkey)<>1 OR cardinality(k.confkey)<>1 OR NOT k.convalidated OR"+
  " a.attname::text IS DISTINCT FROM CASE WHEN k.confrelid='public.account_deletion_requests'::regclass THEN 'id' ELSE 'request_id' END OR"+
  " (k.confrelid='public.account_deletion_requests'::regclass AND k.conrelid='hoopcheck_deletion_private.worker_state'::regclass"+
  " AND (k.confdeltype<>'r' OR NOT EXISTS(SELECT FROM pg_catalog.pg_attribute ca WHERE ca.attrelid=k.conrelid AND ca.attnum=k.conkey[1] AND ca.attname='request_id')))))"+
  " THEN RAISE EXCEPTION 'Unexpected cleanup reference shape'; END IF;\n"+
  "FOR edge IN SELECT n.nspname AS ns,c.relname AS tab,a.attname AS col"+
  " FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid=k.conrelid"+
  " JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace"+
  " JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.conkey[1]"+
  " WHERE k.contype='f' AND k.confrelid='public.account_deletion_requests'::regclass"+
  " AND k.conrelid<>'hoopcheck_deletion_private.worker_state'::regclass"+
  " LOOP EXECUTE format('LOCK TABLE %I.%I IN SHARE ROW EXCLUSIVE MODE NOWAIT',edge.ns,edge.tab);"+
  " EXECUTE format('SELECT EXISTS(SELECT FROM %I.%I WHERE %I=$1)',edge.ns,edge.tab,edge.col) INTO linked USING "+q(p.request_id)+";"+
  " IF linked THEN RAISE EXCEPTION 'Synthetic request has retained evidence'; END IF; END LOOP;\n"+
  "FOR edge IN SELECT n.nspname AS ns,c.relname AS tab,a.attname AS col"+
  " FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid=k.conrelid"+
  " JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace"+
  " JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.conkey[1]"+
  " WHERE k.contype='f' AND k.confrelid='hoopcheck_deletion_private.worker_state'::regclass"+
  " LOOP EXECUTE format('LOCK TABLE %I.%I IN SHARE ROW EXCLUSIVE MODE NOWAIT',edge.ns,edge.tab);"+
  " EXECUTE format('SELECT EXISTS(SELECT FROM %I.%I WHERE %I=$1)',edge.ns,edge.tab,edge.col) INTO linked USING "+q(p.request_id)+";"+
  " IF linked THEN RAISE EXCEPTION 'Synthetic queue has retained evidence'; END IF; END LOOP;\n"+
  "DELETE FROM hoopcheck_deletion_private.worker_state WHERE request_id="+q(p.request_id)+";"+
  " DELETE FROM public.account_deletion_requests WHERE id="+q(p.request_id)+" AND user_id="+q(p.owner_id)+" AND status='pending';"+
  " GET DIAGNOSTICS n=ROW_COUNT; IF n>1 THEN RAISE EXCEPTION 'Unexpected cleanup count'; END IF;\nEND $cleanup$;\nCOMMIT;";
}

function exactUser(u,p){
 return u?.id===p.owner_id && u?.email?.toLowerCase()===email(p)
  && u?.role==="authenticated" && u?.app_metadata?.hc_ordinary_queue_fixture===p.fixture_id
  && u?.app_metadata?.hc_ordinary_queue_run===p.run_id
  && u?.app_metadata?.hc_ordinary_queue_sha===p.sha;
}

export async function qualifyWithAdapter(p,{query,password,request,signedApprove,fixtureLookup}){
 const before=await query(preflightSql(p)); need(/^[0-9a-f]{32}$/.test(before));
 let createAttempted=false, seeded=false, failure=false;
 try{
  createAttempted=true;
  const created=await request("/auth/v1/admin/users","POST",{
   id:p.owner_id,email:email(p),password:password(),email_confirm:true,
   role:"authenticated",app_metadata:{hc_ordinary_queue_fixture:p.fixture_id,hc_ordinary_queue_run:p.run_id,hc_ordinary_queue_sha:p.sha}
  });
  need(exactUser(created.user??created,p));
  await query(seedSql(p));seeded=true;
  const approved=await signedApprove(p.request_id);
  need(approved===true);
  await query(verifySql(p));
 }catch{failure=true;}
 finally{
  if(createAttempted){
   // An indeterminate create response never licenses deletion of an unverified user.
   const response=await fixtureLookup(p.owner_id);
   if(response.status===404){if(seeded) throw Error("Synthetic cleanup held");}
   else{
    need(response.ok);
    const result=await response.json(); need(exactUser(result.user??result,p));
    // Cleanup refuses progressed, frozen, shared or financially linked specimens.
    await query(cleanupSql(p));
    await query("BEGIN; SET LOCAL search_path=''; DO $safe$ BEGIN\n"+gates()+"\n"+
     "IF NOT EXISTS(SELECT FROM auth.users u WHERE "+marker(p)+")"+
     " OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id="+q(p.owner_id)+")"+
     " OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id="+q(p.owner_id)+")"+
     " OR NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear("+q(p.owner_id)+"),false)"+
     " OR NOT coalesce(hoopcheck_deletion_private.known_shared_cascade_clear("+q(p.owner_id)+"),false)"+
     " OR NOT coalesce(hoopcheck_deletion_private.volume01_reward_owner_rows_absent("+q(p.owner_id)+"),false)"+
     " OR EXISTS(SELECT FROM auth.sessions WHERE user_id="+q(p.owner_id)+")"+
     " THEN RAISE EXCEPTION 'Synthetic Auth cleanup held'; END IF; END $safe$; ROLLBACK;");
    await request("/auth/v1/admin/users/"+p.owner_id,"DELETE");
   }
  }
 }
 const after=await query(preflightSql(p));
 need(after===before && !failure);
 return "ordinary_queue_signed_operator_qualification_passed_and_cleaned";
}

