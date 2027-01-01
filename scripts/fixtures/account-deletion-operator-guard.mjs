// Disconnected fixture scaffolding for the migration's catalog preflight only.
// The actual operator functions are tested separately in the PG17 fixture.
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

export function operatorGuardFixture() {
  const source=readFileSync(new URL("../../supabase/migrations/20270101090000_account_deletion_operator_retirement_safeguards.sql",import.meta.url),"utf8");
  const functions=[
    ["claim_account_deletion_worker","claim","","service_role"],
    ["assert_account_deletion_worker","assert","uuid,uuid,uuid","service_role"],
    ["approve_ordinary_account_deletion","approve","uuid","authenticated"],
    ["retire_completed_ordinary_account_deletion","retire","uuid","authenticated"],
  ];
  let sql=`CREATE TABLE hoopcheck_deletion_private.config(singleton boolean PRIMARY KEY,request_enabled boolean NOT NULL);
CREATE TABLE hoopcheck_deletion_private.worker_config(singleton boolean PRIMARY KEY,worker_enabled boolean NOT NULL);
INSERT INTO hoopcheck_deletion_private.config VALUES(true,false);
INSERT INTO hoopcheck_deletion_private.worker_config VALUES(true,false);
SET check_function_bodies=off;
`;
  for(const [name,tag,args,grantee] of functions) {
    const start=source.indexOf("CREATE OR REPLACE FUNCTION hoopcheck_deletion_private."+name+"(");
    if(start<0) throw Error("Operator fixture source missing: "+name);
    const endTag="$"+tag+"$;";
    const end=source.indexOf(endTag,start);
    if(end<0 || source.indexOf(endTag,end+endTag.length)!==-1) throw Error("Operator fixture source changed: "+name);
    sql+=source.slice(start,end+endTag.length)+"\n";
    const signature="hoopcheck_deletion_private."+name+"("+args+")";
    sql+="REVOKE ALL ON FUNCTION "+signature+" FROM PUBLIC,anon,authenticated,service_role;\n";
    sql+="GRANT EXECUTE ON FUNCTION "+signature+" TO "+grantee+";\n";
  }
  return sql+"RESET check_function_bodies;\n";
}

export function assertReviewedFinalizer() {
  const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
  const candidate=read("supabase/candidates/account_deletion_confirmed_dm_path_retirement_review_only.sql");
  const migration=read("supabase/migrations/20270101100000_account_deletion_confirmed_dm_retirement.sql");
  const body=(s,end)=>{
    const start=s.indexOf("DO $guard$");
    const stop=s.lastIndexOf(end);
    if(start<0 || stop<start || s.slice(stop+end.length).trim()!=="") throw Error("Finalizer boundary changed");
    return s.slice(start,stop).trim();
  };
  if(body(candidate,"ROLLBACK;")!==body(migration,"COMMIT;")) throw Error("Installed finalizer differs from reviewed candidate");
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  assertReviewedFinalizer();
  process.stdout.write(operatorGuardFixture());
}
