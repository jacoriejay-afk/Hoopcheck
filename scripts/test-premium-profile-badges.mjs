import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {badgeAction,badgeCase,badgeOption} from "../lib/community/premium-badges-contract.ts";
const first={id:"player-paint-artist",label:"Paint Artist",description:"A personal basketball badge."};
const next={id:"player-road-runner",label:"Road Runner",description:"A personal basketball badge."};
test("badge inputs accept collect and select only, never an owner or invented fields",()=>{
 assert.deepEqual(badgeAction({action:"collect",badgeId:first.id}),{action:"collect",badgeId:first.id});
 assert.deepEqual(badgeAction({action:"select",badgeId:null}),{action:"select",badgeId:null});
 for(const data of [{action:"collect",badgeId:null},{action:"select",badgeId:"../../Founder"},{action:"grant",badgeId:first.id},{action:"select",badgeId:first.id,owner:"foreign"}])
   assert.equal(badgeAction(data),null);
});
test("catalog response must prove selection is eligible, present and collected; inactive case retains IDs privately",()=>{
 const state={eligible:true,catalog:[first,next],collected:[first.id],selected:first.id};
 assert.deepEqual(badgeCase(state),state);
 assert.equal(badgeCase({...state,selected:next.id}),null);
 assert.equal(badgeCase({...state,eligible:false}),null);
 assert.equal(badgeCase({...state,catalog:[first,first]}),null);
 assert.deepEqual(badgeCase({eligible:false,catalog:[],collected:[first.id],selected:null}),{eligible:false,catalog:[],collected:[first.id],selected:null});
 assert.deepEqual(badgeOption({...first,owner:"private"}),first);
});
test("review-only SQL and API preserve owner, export, and public projection boundaries",()=>{
 const sql=readFileSync(new URL("../supabase/candidates/premium_profile_badges_review_only.sql",import.meta.url),"utf8");
 const api=readFileSync(new URL("../app/api/profile/badges/route.ts",import.meta.url),"utf8");
 assert.match(sql,/VALUES \(true, false\)/);
 assert.match(sql,/policy WHERE singleton AND enabled AND scope_version='owned-records-v6-premium-badges'/);
 assert.match(sql,/REFERENCES public\.profiles\(id\) ON DELETE CASCADE/);
 assert.match(sql,/FOREIGN KEY\(owner_id,badge_id\).*ON DELETE CASCADE/);
 assert.match(sql,/confirm_active_account_session\(\)/);
 assert.match(sql,/mfa_satisfied\(\)/);
 assert.match(sql,/e\.plan='premium' AND e\.status IN \('active','trialing'\)/);
 assert.match(sql,/c\.account_role=v_role/);
 assert.match(sql,/active_role\(v_owner\) NOT IN \('player','coach','agent','scout','manager','club_admin'\)/);
 assert.match(sql,/get_public_player_profile\(p_profile_id\) p WHERE p\.id=p_profile_id/);
 assert.match(sql,/b\.blocker_id=p_profile_id AND b\.blocked_id=v_owner/);
 assert.match(sql,/premium_badges_owned\(text,uuid\) FROM PUBLIC,anon,authenticated,service_role/);
 assert.match(api,/HOOPCHECK_PROFILE_BADGES_ENABLED!=="true"/);
 assert.match(api,/db\.auth\.getUser\(bearer\)/);
 assert.match(api,/readJsonBody\(request,512\)/);
 assert.doesNotMatch(api,/SERVICE_ROLE|request\.cookies/);
});

test("v6 worker preserves parsed prior sections and exact guarded rollback",()=>{
 const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
 const old=read("../supabase/candidates/account_export_comment_checks_v5_review_only.sql");
 const newer=read("../supabase/candidates/account_export_premium_badges_v6_review_only.sql");
 const rollback=read("../supabase/candidates/account_export_premium_badges_v6_rollback_review_only.sql");
 const native=read("../apps/mobile/src/native/accountExport.ts");
 const worker=source=>source.match(/CREATE OR REPLACE FUNCTION hoopcheck_export_private\.work_one\(\)[\s\S]*?AS \$f\$([\s\S]*?)\$f\$;/)[1];
 const hash=source=>createHash("md5").update(worker(source)).digest("hex");
 assert.equal(hash(old),"c7c010e3e9d60b7d047be8c808906221");
 assert.match(newer,new RegExp("md5\\(p\\.prosrc\\)='c7c010e3e9d60b7d047be8c808906221'"));
 assert.equal(hash(newer),"1955068853964e98e01f62bf532fee0f");
 assert.equal(worker(rollback),worker(old));
 for(const previous of ["comment_checks_owned","historical_career_v5_owned","achievement_claims_v5_owned","group_chat_owned","chat_attachments_owned"]) {
   assert.ok(worker(newer).includes(previous));
 }
 assert.match(newer,/pg_try_advisory_xact_lock\(pg_catalog\.hashtextextended\(j\.owner_id::text,17001\)\)/);
 assert.match(newer,/premium_badges_owned\(j\.scope_version,j\.owner_id\)/);
 assert.match(newer,/AND md5\(p\.prosrc\)='936cde223b96a7a64c205a3007716eb6'/);
 assert.match(newer,/state IN \('queued','ready'\)/);
 assert.match(rollback,/EXISTS\(SELECT 1 FROM hoopcheck_premium_badges\.collected\)/);
 assert.match(native,/"owned-records-v6-premium-badges"/);
});
