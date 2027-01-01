// Compose a Test-only SQL packet. This program never connects to a database.
// Execution still requires an independently released Test lane and protected access.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

const ref="oibsppyngtbfaitlxlvl";
const systemId="7720368535670470033";
const migrationBlob="d5fa9b9240d922aaee42caf8e991b7dc354bc485";
const migrationPath="../../supabase/migrations/20270101100000_account_deletion_confirmed_dm_retirement.sql";
const hash=(algorithm,value)=>createHash(algorithm).update(value).digest("hex");
const once=(s,anchor,replacement)=>{
 if(s.split(anchor).length!==2) throw Error("Reviewed boundary changed");
 return s.replace(anchor,()=>replacement);
};

export function compose({install=false,approval=""}={}) {
 // This acknowledgment only controls packet generation. It is not a Test handoff.
 if(install && approval!==ref+":"+migrationBlob) throw Error("Explicit scoped install acknowledgment required");
 const sql=readFileSync(new URL(migrationPath,import.meta.url),"utf8");
 const bytes=Buffer.from(sql);
 if(hash("sha1",Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes]))!==migrationBlob)
  throw Error("Reviewed migration changed");
 let inner=once(sql,"BEGIN;","");
 if(!inner.trimEnd().endsWith("COMMIT;")) throw Error("Transaction boundary changed");
 inner=inner.slice(0,inner.lastIndexOf("COMMIT;"));
 const match=inner.match(/AS \$candidate\$([\s\S]*?)\$candidate\$;/);
 if(!match) throw Error("Reviewed finalizer boundary changed");
 const finalizerHash=hash("md5",match[1]);
 const tables=[
  "public.account_deletion_requests",
  "hoopcheck_deletion_private.worker_state",
  "hoopcheck_deletion_private.worker_receipts",
  "hoopcheck_deletion_private.frozen_accounts",
  "hoopcheck_deletion_private.completion_delivery",
  "hoopcheck_deletion_private.dm_media_cleanup_paths",
  "hoopcheck_deletion_private.minimized_completion_receipts",
 ];
 const snapshot=tables.map(t=>"SELECT '"+t+"'::text AS name,count(*) AS rows,"+
  "md5(coalesce(string_agg(md5(to_jsonb(x)::text),',' ORDER BY md5(to_jsonb(x)::text)),'')) AS digest FROM "+t+" x"
 ).join("\nUNION ALL\n");
 return `-- Test-only packet. Exclusive release and protected execution are required separately.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $identity$ BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
  OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '${systemId}'
 THEN RAISE EXCEPTION 'Exact Test cluster required'; END IF;
 IF EXISTS(SELECT FROM pg_catalog.pg_stat_activity
  WHERE pid<>pg_backend_pid() AND backend_type='client backend' AND xact_start IS NOT NULL)
 THEN RAISE EXCEPTION 'Test transaction still open'; END IF;
END $identity$;
LOCK TABLE ${tables.join(",")},
 hoopcheck_deletion_private.config,hoopcheck_deletion_private.worker_config
 IN SHARE ROW EXCLUSIVE MODE NOWAIT;
CREATE TEMP TABLE deletion_install_before ON COMMIT DROP AS
${snapshot};
${inner}
CREATE TEMP TABLE deletion_install_after ON COMMIT DROP AS
${snapshot};
DO $post$ BEGIN
 IF EXISTS(SELECT * FROM pg_temp.deletion_install_before EXCEPT ALL SELECT * FROM pg_temp.deletion_install_after)
 OR EXISTS(SELECT * FROM pg_temp.deletion_install_after EXCEPT ALL SELECT * FROM pg_temp.deletion_install_before)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_proc
  WHERE oid=to_regprocedure('hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)')
  AND md5(prosrc)='${finalizerHash}')
 THEN RAISE EXCEPTION 'Test installation postcondition held'; END IF;
END $post$;
${install?"COMMIT;":"ROLLBACK;"}
`;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const args=process.argv.slice(2);
 if(args.length>1 || (args.length===1 && !["--rollback","--install"].includes(args[0])))
  throw Error("Use --rollback or --install");
 process.stdout.write(compose({install:args[0]==="--install",approval:process.env.HC_TEST_INSTALL_ACKNOWLEDGMENT??""}));
}
