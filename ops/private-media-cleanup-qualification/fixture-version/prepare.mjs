// Materializes review-only SQL. Never connects to a database.
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const mode=process.argv[2];
if(process.argv.length!==3||!["install","restore"].includes(mode))throw Error("Expected install or restore");
const inputs={
 before:["./install-before.sql","90606cf85debd58d2cf482d46e010e929ec8dc08ff026e17421f41415b1cba4a"],
 candidate:["../../../supabase/candidates/hoopchat_private_group_media_integrity_review_only.sql","cba55e6f18004fa4c4a144ce4758e3769c7d842ac634c1cb7cc4316788035584"],
 after:["./install-after.sql","bdf6e0f817da06301dd1ccb7700775fffee92ece8a5b892802c9760bfc048e1f"],
 restore:["./restore.sql","077ab13798384b82045baf7f63e29dbd14ae11de3dc4aec54ba168262ba3e27e"]
};
const sql={};
for(const [key,[path,digest]] of Object.entries(inputs)){
 const value=await readFile(new URL(path,import.meta.url),"utf8");
 if(createHash("sha256").update(value).digest("hex")!==digest)throw Error("Unreviewed SQL: "+key);
 sql[key]=value;
}
if(!/^begin;$/im.test(sql.candidate)||!/\bcommit;\s*$/i.test(sql.candidate))throw Error("Unexpected candidate transaction");
const body=sql.candidate.replace(/^begin;\s*$/im,"").replace(/\bcommit;\s*$/i,"");
process.stdout.write(mode==="install"?sql.before+"\n"+body+"\n"+sql.after:sql.restore);

