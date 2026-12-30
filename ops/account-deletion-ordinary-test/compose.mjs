// Source-only composer; no DB connection, credential, flag or runtime execution.
// Generates one exact Test rollback packet. It deliberately refuses drift.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root=fileURLToPath(new URL("../../",import.meta.url));
function reviewed(relative,pin) {
 const bytes=readFileSync(resolve(root,relative));
 const actual=createHash("sha1").update("blob "+bytes.length+"\u0000").update(bytes).digest("hex");
 if(actual!==pin)throw Error("Reviewed source blob mismatch: "+relative);
 return bytes.toString("utf8");
}
function once(value,anchor,replacement){
 if(value.split(anchor).length!==2)throw Error("Exact composition anchor held");
 return value.replace(anchor,()=>replacement);
}
function inner(value){
 const start="BEGIN;\nSET LOCAL search_path='';\nSET LOCAL lock_timeout='4s';\nSET LOCAL statement_timeout='30s';\n";
 value=once(value,start,"");
 const end="ROLLBACK;";
 if(value.split(end).length!==2||!value.trimEnd().endsWith(end))throw Error("Nonterminal transaction boundary held");
 return value.slice(0,value.lastIndexOf(end));
}
export function compose(){
 const zr=inner(reviewed("supabase/candidates/account_deletion_ordinary_zero_review_review_only.sql","915cb428f3fe7fef263ac4613423528012cc6363"));
 let aa=inner(reviewed("supabase/candidates/account_deletion_ordinary_apple_absence_review_only.sql","2c9cd70fac76f1e4e8f205a45b5a35e2ab8d3e50"));
 aa=once(aa,"OR EXISTS(SELECT FROM public.account_deletion_requests)\n OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)\n OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts)","OR hoopcheck_deletion_private.ordinary_test_history_matches(NULL) IS DISTINCT FROM true");
 aa=once(aa,"OR EXISTS(SELECT FROM public.account_deletion_requests)","OR hoopcheck_deletion_private.ordinary_test_history_matches(NULL) IS DISTINCT FROM true");
 const template=readFileSync(new URL("./scope-review.sql.tmpl",import.meta.url),"utf8");
 let sql=once(template,"-- @ORDINARY_ZERO_REVIEW@",zr);
 sql=once(sql,"-- @ORDINARY_APPLE_ABSENCE@",aa);
 if(sql.split("ROLLBACK;").length!==2||!sql.trimEnd().endsWith("ROLLBACK;"))throw Error("Rollback-only output held");
 return "BEGIN;\nSET LOCAL search_path='';\nSET LOCAL lock_timeout='4s';\nSET LOCAL statement_timeout='30s';\n"+sql;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.stdout.write(compose());
