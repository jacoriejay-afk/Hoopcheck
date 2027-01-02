// Offline SQL materialization only. Does not connect or execute SQL.
// Generated artifacts require independent review before protected Test use.
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const mode=process.argv[2];
if(!["install","prepare","ready","recover","abort"].includes(mode)||process.argv.length!==3)throw Error("Expected install, prepare, ready, recover or abort");
const sql=await readFile(new URL("../qualification-review-only.sql",import.meta.url),"utf8");
const digest=createHash("sha256").update(sql).digest("hex");
if(digest!=="ce6b85bf012cd53f17efa9e3295d4d046528281578f7cc9f7484bdb4caca297c")
 throw Error("Unreviewed SQL bytes");
const grant="GRANT EXECUTE ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text) TO service_role;";
if(!sql.endsWith(grant+"\nROLLBACK;\n")||sql.split(grant).length!==2)throw Error("Unexpected SQL ending");
if(mode==="install"){
 // Keep execution revoked until the separately approved ready-permit transaction.
 process.stdout.write(sql.slice(0,-(grant+"\nROLLBACK;\n").length)+"COMMIT;\n");
}else if(mode==="prepare"||mode==="ready"){
 const common=`BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
SELECT set_config('hc_op.run', :'run_id', true) AS ignored \\gset
SELECT set_config('hc_op.fence', :'fence', true) AS ignored \\gset
SELECT set_config('hc_op.revision', :'revision', true) AS ignored \\gset
SELECT set_config('hc_op.github_run', :'github_run', true) AS ignored \\gset
`;
 const guard=`DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)')
  AND md5(prosrc)='54fe40b0c6001b6770aa1e9f8cd1d5e0' AND prosecdef AND pg_get_userbyid(proowner)='postgres')
 OR has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Pinned dormant Test control required'; END IF;
END $guard$;
`;
 process.stdout.write(common);
 if(mode==="prepare"){
  process.stdout.write(`SELECT set_config('hc_op.owner', :'owner_id', true) AS ignored \\gset
`+guard+`INSERT INTO hc_media_qual_private.permit
 (run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase)
 VALUES (current_setting('hc_op.run')::uuid,current_setting('hc_op.fence')::uuid,
 current_setting('hc_op.owner')::uuid,current_setting('hc_op.revision'),current_setting('hc_op.github_run'),
 clock_timestamp()+interval '15 minutes',true,'prepared');
COMMIT;
`);
 }else{
  process.stdout.write(`SELECT set_config('hc_op.drain', :'drain_sha256', true) AS ignored \\gset
`+guard+`DO $ready$
DECLARE p hc_media_qual_private.permit;
BEGIN
 PERFORM hc_media_qual_private.lock_exclusive();
 SELECT * INTO p FROM hc_media_qual_private.permit WHERE run_id=current_setting('hc_op.run')::uuid
 AND fence=current_setting('hc_op.fence')::uuid AND revision=current_setting('hc_op.revision')
 AND github_run=current_setting('hc_op.github_run') FOR UPDATE;
 IF NOT FOUND OR p.phase<>'prepared' OR current_setting('hc_op.drain') !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'Exact prepared permit and independent drain proof required'; END IF;
 UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence=current_setting('hc_op.drain') WHERE run_id=p.run_id;
END $ready$;
-- Validate all four linked/orphan fixtures without consuming the permit or
-- retaining a journal. This performs no Storage operations.
SAVEPOINT fixture_preflight;
DO $fixture$
DECLARE proof jsonb;
BEGIN
 proof:=public.hc_private_media_qual_control('consume',current_setting('hc_op.run')::uuid,
  current_setting('hc_op.fence')::uuid,current_setting('hc_op.revision'),current_setting('hc_op.github_run'));
 IF (proof->>'synthetic') IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Exact synthetic fixture preflight failed'; END IF;
END $fixture$;
ROLLBACK TO SAVEPOINT fixture_preflight;
RELEASE SAVEPOINT fixture_preflight;
GRANT EXECUTE ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text) TO service_role;
COMMIT;
`); 
 }
}else if(mode==="abort"){
 // Only after independent review, workflow shutdown and writer drain.
 process.stdout.write(`BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
SELECT set_config('hc_abort.run', :'run_id', true) AS ignored \\gset
SELECT set_config('hc_abort.fence', :'fence', true) AS ignored \\gset
SELECT set_config('hc_abort.revision', :'revision', true) AS ignored \\gset
SELECT set_config('hc_abort.github_run', :'github_run', true) AS ignored \\gset
SELECT set_config('hc_abort.coordinator', :'coordinator_run', true) AS ignored \\gset
SELECT set_config('hc_abort.drain', :'abort_drain_sha256', true) AS ignored \\gset
DO $abort$
DECLARE p hc_media_qual_private.permit;
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)')
  AND md5(prosrc)='54fe40b0c6001b6770aa1e9f8cd1d5e0' AND prosecdef AND pg_get_userbyid(proowner)='postgres')
 OR has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE')
 OR NOT hc_media_qual_private.hooks_ok()
 OR current_setting('hc_abort.coordinator') !~ '^[1-9][0-9]{0,19}$'
 OR current_setting('hc_abort.drain') !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'Protected abort prerequisites required'; END IF;
 PERFORM hc_media_qual_private.lock_exclusive();
 SELECT * INTO p FROM hc_media_qual_private.permit WHERE run_id=current_setting('hc_abort.run')::uuid
  AND fence=current_setting('hc_abort.fence')::uuid AND revision=current_setting('hc_abort.revision')
  AND github_run=current_setting('hc_abort.github_run') FOR UPDATE;
 IF NOT FOUND OR NOT (p.phase='held' OR (p.phase='aborting' AND p.abort_expires_at<=clock_timestamp()))
 OR NOT EXISTS(SELECT FROM hc_fixture_private.accounts a JOIN hc_fixture_private.runs r USING(run_id)
  WHERE a.run_id=p.run_id AND a.fence=p.fence AND a.revision=p.revision AND a.github_run=p.github_run
   AND a.owner_id=p.owner_id AND a.coordinator_mode='recovery' AND NOT a.coordinator_started
   AND a.coordinator_run=current_setting('hc_abort.coordinator') AND a.state='reserved'
   AND r.owner_id=p.owner_id AND r.fence=p.fence AND r.revision=p.revision AND r.github_run=p.github_run)
 OR EXISTS(SELECT FROM hc_media_qual_private.objects o LEFT JOIN hc_fixture_private.slots s
  ON s.run_id=o.run_id AND s.bucket=o.bucket AND s.path=o.path AND s.object_id=o.id AND s.version=o.version
  WHERE o.run_id=p.run_id AND s.slot IS NULL)
 THEN RAISE EXCEPTION 'Exact held permit and bound recovery required'; END IF;
 UPDATE hc_media_qual_private.permit SET phase='aborting',abort_coordinator=current_setting('hc_abort.coordinator'),
  abort_drain=current_setting('hc_abort.drain'),abort_expires_at=clock_timestamp()+interval '10 minutes'
  WHERE run_id=p.run_id;
END $abort$;
COMMIT;
`);
}else{
 // psql binds these non-secret values with -v. No objects or accounts are deleted.
 process.stdout.write(`BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
SELECT set_config('hc_recovery.run', :'run_id', true) AS ignored \\gset
SELECT set_config('hc_recovery.fence', :'fence', true) AS ignored \\gset
SELECT set_config('hc_recovery.revision', :'revision', true) AS ignored \\gset
SELECT set_config('hc_recovery.github_run', :'github_run', true) AS ignored \\gset
DO $recover$
DECLARE p hc_media_qual_private.permit;
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)')
  AND md5(prosrc)='54fe40b0c6001b6770aa1e9f8cd1d5e0' AND prosecdef AND pg_get_userbyid(proowner)='postgres')
 THEN RAISE EXCEPTION 'Pinned Test control required'; END IF;
 PERFORM hc_media_qual_private.lock_exclusive();
 SELECT * INTO p FROM hc_media_qual_private.permit
 WHERE run_id=current_setting('hc_recovery.run')::uuid
 AND fence=current_setting('hc_recovery.fence')::uuid
 AND revision=current_setting('hc_recovery.revision')
 AND github_run=current_setting('hc_recovery.github_run') FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT FROM hc_media_qual_private.permit x
  WHERE x.phase<>'retired' AND x.run_id<>p.run_id)
 THEN RAISE EXCEPTION 'Exact recovery permit required'; END IF;
 IF p.phase IN ('prepared','ready','active','verified') THEN
  UPDATE hc_media_qual_private.permit SET phase='held' WHERE run_id=p.run_id;
 ELSIF p.phase NOT IN ('held','retired') THEN RAISE EXCEPTION 'Unexpected recovery phase'; END IF;
 REVOKE EXECUTE ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text) FROM service_role;
END $recover$;
COMMIT;
`);
}
