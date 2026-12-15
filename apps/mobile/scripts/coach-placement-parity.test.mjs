import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("native coach placement matches narrow web role and request contract",()=>{
 const screen=read("app/account/coach-placement.tsx");
 assert.match(screen,/account\.user\.accountType!=="coach"/);
 assert.match(screen,/account\.hasPaidMembership/);
 assert.match(screen,/supabase\.auth\.getUser\(token\)/);
 assert.match(screen,/result\.data\.coach_verified===true/);
 assert.match(screen,/\.eq\("user_id",owner\)/);
 assert.match(screen,/\.in\("id",ids\)/);
 assert.match(screen,/\.insert\(\{user_id:owner,team_id:team\.id,requested_role:role,note:note\.trim\(\)\|\|null,status:"pending"\}\)/);
 assert.match(screen,/setUncertain\(true\)/);
 assert.doesNotMatch(screen,/\.update\(|reviewer_id:|service_role/);
 assert.match(read("components/FeatureDiscovery.tsx"),/href:"\/account\/coach-placement",group:"Career",eligible:coach/);
});
