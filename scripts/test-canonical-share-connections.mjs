import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {eligibleShareConnection,canonicalShareReceipt} from "../lib/hoopfeed/share-connection.ts";
const owner="00000000-0000-4000-8000-000000000001",id="00000000-0000-4000-8000-000000000002";
test("all actual roles can appear only from exact signed person rows",()=>{
 for(const account_type of ["player","fan","coach","agent","scout","manager","club_admin"]){
   assert.equal(eligibleShareConnection({id,target_id:id,target_type:"account",account_type},owner,true),true);
   assert.equal(eligibleShareConnection({id,target_id:id,target_type:"account",account_type},owner,false),false);
 }
 for(const row of [{id,target_id:owner,target_type:"account",account_type:"coach"},{id,target_id:id,target_type:"team",account_type:"coach"},{id,target_id:id,target_type:"account",account_type:"unknown"},{id:owner,target_id:owner,target_type:"player",account_type:"player"}])
 assert.equal(eligibleShareConnection(row,owner,true),false);
 assert.equal(eligibleShareConnection({id,target_id:id,target_type:"player"},owner,false),true);
});
test("only a genuine enabled accepted relationship with content permission is eligible",()=>{
 const valid={enabled:true,status:"ok",relationship:"following",content_allowed:true,target_mode:"private"};
 assert.equal(canonicalShareReceipt(valid),true);
 for(const patch of [{enabled:false},{status:"held"},{relationship:"requested"},{content_allowed:false},{target_mode:null}])assert.equal(canonicalShareReceipt({...valid,...patch}),false);
});

test("entry points preserve signed proof and do not fall back after a canonical send",()=>{
 const route=readFileSync(new URL("../app/api/hoopfeed/share/route.ts",import.meta.url),"utf8");
 const canonical=route.slice(route.indexOf('if (process.env.NEXT_PUBLIC_HOOPCHECK_FOLLOW_REQUESTS_ENABLED'),route.indexOf('const { data: recipient }'));
 assert.ok(route.indexOf('db.auth.getUser(token)')<route.indexOf('viewer.from("feed_posts")'));
 assert.ok(route.indexOf('viewer.from("feed_posts")')<route.indexOf('hoopfeed_send_canonical_share_atomic'));
 assert.match(route,/^\s+if \(process\.env\.NEXT_PUBLIC_HOOPCHECK_FOLLOW_REQUESTS_ENABLED/m);
 assert.doesNotMatch(canonical,/\\n/);
 assert.match(canonical,/viewer\.rpc\("my_follow_relationship"/);
 assert.match(canonical,/canonicalShareReceipt\(relation\.data\)/);
 assert.match(canonical,/result\.error\) return json/);
 assert.doesNotMatch(canonical,/hoopfeed_send_share_atomic"/);
 assert.match(route,/db\.rpc\("hoopfeed_send_share_atomic"/);
});
