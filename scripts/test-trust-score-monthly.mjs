import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculateTrustScore, calculateTrustScoreForModel, selectTrustScoreModel, trustScoreMonthStart, trustScoreHistoryEnabled } from "../lib/trust-score.ts";
import { readCompleteTrustReviews } from "../lib/server/review-trust-verification.ts";
import { recordLegacyTrustScoreSnapshot } from "../lib/server/trust-score-legacy-snapshot.ts";
import { recordMonthlyTrustScoreSnapshot } from "../lib/server/trust-score-monthly-snapshot.ts";
import { readTrustAlertRecipients } from "../lib/server/trust-alert-recipients.ts";

const v2 = "v2-utc-month";
const now = new Date("2026-10-31T23:59:00Z");
const input = { averageRating: 5, now, reviews: [{ createdAt: now.toISOString(), reviewerVerified: true }] };
const month = value => ({ ...value, reviews: value.reviews.map(r => ({ ...r, createdAt: trustScoreMonthStart(r.createdAt) })) });

test("monthly model requires exact server opt-in; v1 calculation is unchanged", () => {
  for (const flag of [undefined, null, false, true, "false", "TRUE", "1", " true "]) assert.equal(selectTrustScoreModel(flag), "v1");
  assert.equal(selectTrustScoreModel("true"), v2);
  const { scoreModel, ...legacy } = calculateTrustScoreForModel(input, "v1");
  assert.equal(scoreModel, "v1");
  assert.deepEqual(legacy, calculateTrustScore(input));
  assert.equal(legacy.score, 82);
});

test("UTC month conversion matches SQL, handles leap days and offsets", () => {
  assert.equal(trustScoreMonthStart("2024-02-29T23:59:59Z"), "2024-02-01T00:00:00.000Z");
  assert.equal(trustScoreMonthStart("2026-11-01T01:00:00+04:00"), "2026-10-01T00:00:00.000Z");
  assert.equal(trustScoreMonthStart("2026-10-31T23:30:00-02:00"), "2026-11-01T00:00:00.000Z");
  assert.equal(trustScoreMonthStart("invalid"), "invalid");
});

test("both review families preserve full monthly score through retention, not legacy score", () => {
  for (const kind of ["men", "women"]) {
    for (const rating of [1, 3, 5]) for (const verified of [false, true]) for (let day = 1; day <= 31; day++) {
      const raw = { averageRating: rating, now, reviews: [
        { createdAt: `2026-10-${String(day).padStart(2, "0")}T15:00:00Z`, reviewerVerified: verified },
        { createdAt: "2026-08-20T07:12:00Z", reviewerVerified: !verified },
      ] };
      assert.deepEqual(calculateTrustScoreForModel(raw, v2), calculateTrustScoreForModel(month(raw), v2), kind);
    }
  }
  assert.equal(calculateTrustScoreForModel(input, v2).score, 72);
  assert.equal(calculateTrustScoreForModel(month(input), v2).score, 72);
  assert.match(calculateTrustScoreForModel(input, v2).explanation, /UTC calendar months/);
  assert.equal(input.reviews[0].createdAt, now.toISOString());
});

test("empty and invalid reviews do not invent a score", () => {
  for (const model of ["v1", v2]) {
    assert.equal(calculateTrustScoreForModel({ ...input, reviews: [] }, model).score, null);
    assert.equal(calculateTrustScoreForModel({ ...input, reviews: [{ createdAt: "invalid", reviewerVerified: false }] }, model).score, null);
  }
});

const target = "11111111-1111-4111-8111-111111111111";
const prior = { score: 80, snapshot_day: "2026-10-30", model_version: v2 };
function fixture({ baseline = null, inserted = { snapshot_day: "2026-10-31" }, baselineError = null, insertError = null } = {}) {
  const calls = [];
  const db = { from(table) {
    assert.equal(table, "trust_score_monthly_snapshots");
    return {
      select(fields) {
        calls.push(["read", fields]);
        const chain = { eq(k,v) { calls.push(["eq",k,v]); return chain; }, gte(k,v) { calls.push(["gte",k,v]); return chain; }, lt(k,v) { calls.push(["lt",k,v]); return chain; }, order(k,v) { calls.push(["order",k,v]); return chain; }, limit(n) { assert.equal(n,1); return chain; }, maybeSingle() { return Promise.resolve({ data: baseline, error: baselineError }); } };
        return chain;
      },
      upsert(value, options) {
        calls.push(["write",value,options]);
        return { select(fields) { assert.equal(fields,"snapshot_day"); return { maybeSingle() { return Promise.resolve({ data: inserted, error: insertError }); } }; } };
      },
    };
  } };
  return {db,calls};
}

test("first baseline never alerts; all target types write only versioned aggregate data", async () => {
  for (const kind of ["team", "coach", "womens-team"]) {
    const { db, calls } = fixture();
    assert.equal(await recordMonthlyTrustScoreSnapshot(db,kind,target,72,now),null);
    assert.deepEqual(calls.find(c=>c[0]==="write"), ["write", {target_type:kind,target_id:target,score:72,snapshot_day:"2026-10-31",model_version:v2}, {onConflict:"target_type,target_id,snapshot_day",ignoreDuplicates:true}]);
    assert.deepEqual(calls.find(c=>c[0]==="gte"),["gte","snapshot_day","2026-10-01"]);
    assert.deepEqual(calls.find(c=>c[0]==="lt"),["lt","snapshot_day","2026-10-31"]);
    assert.deepEqual(calls.find(c=>c[0]==="order"),["order","snapshot_day",{ascending:false}]);
  }
});

test("only a new same-model daily snapshot and movement greater than five can alert", async () => {
  for (const [score,inserted,expected] of [[72,{snapshot_day:"2026-10-31"},80],[75,{snapshot_day:"2026-10-31"},null],[90,null,null]]) {
    const {db} = fixture({baseline:prior,inserted});
    assert.equal(await recordMonthlyTrustScoreSnapshot(db,"team",target,score,now),expected);
  }
});

test("wrong-version, stale, future and malformed baselines fail before write", async () => {
  for (const baseline of [{...prior,model_version:"v1"},{...prior,snapshot_day:"2026-09-30"},{...prior,snapshot_day:"2026-11-01"},{...prior,score:"80"},{...prior,score:101}]) {
    const {db,calls}=fixture({baseline});
    await assert.rejects(recordMonthlyTrustScoreSnapshot(db,"team",target,72,now));
    assert.equal(calls.some(c=>c[0]==="write"),false);
  }
});

test("missing schema, failed write and invalid inputs cannot trigger alerts", async () => {
  for (const options of [{baselineError:{code:"42P01"}},{baseline:prior,insertError:{code:"42501"}},{baseline:prior,inserted:{snapshot_day:"2026-10-30"}}]) {
    const {db}=fixture(options);
    await assert.rejects(recordMonthlyTrustScoreSnapshot(db,"team",target,72,now));
  }
  const {db,calls}=fixture();
  await assert.rejects(recordMonthlyTrustScoreSnapshot(db,"league",target,72,now));
  await assert.rejects(recordMonthlyTrustScoreSnapshot(db,"team",target,101,now));
  await assert.rejects(recordMonthlyTrustScoreSnapshot(db,"team",target,72,new Date("bad")));
  assert.equal(calls.length,0);
});

test("snapshot history requires explicit independent schema activation, regardless of score model", () => {
  for (const flag of [undefined, null, false, true, "false", "TRUE", "1", " true ", ""]) {
    assert.equal(trustScoreHistoryEnabled(flag), false);
  }
  assert.equal(trustScoreHistoryEnabled("true"), true);
  assert.equal(selectTrustScoreModel(undefined), "v1");
  assert.equal(selectTrustScoreModel("true"), v2);
});

test("both known Trust Score producers guard the optional history path before database access", () => {
  const get = readFileSync(new URL("../app/api/trust-score/route.ts", import.meta.url), "utf8");
  const moderate = readFileSync(new URL("../app/api/admin/reviews/[reviewId]/route.ts", import.meta.url), "utf8");
  const guard = "trustScoreHistoryEnabled(process.env.HOOPCHECK_TRUST_SCORE_HISTORY_ACCEPTED)";
  const getStart = get.indexOf("if (" + guard);
  const getEnd = get.indexOf("const headers =", getStart);
  assert.ok(getStart > get.indexOf("scores[id] =") && getEnd > getStart);
  for (const call of ['recordLegacyTrustScoreSnapshot(db', 'recordMonthlyTrustScoreSnapshot(db', 'readTrustAlertRecipients(db', 'db.from("notifications")']) {
    const index = get.indexOf(call);
    assert.ok(index > getStart && index < getEnd, call);
  }
  assert.match(get.slice(getStart, getEnd), /catch \{[\s\S]*Trust Score history unavailable/);
  const adminStart = moderate.indexOf("if (!" + guard + ") return;");
  assert.ok(adminStart > moderate.indexOf("async function notifyTrustScoreMovement("));
  assert.ok(adminStart < moderate.indexOf("const db = createClient", adminStart));
  for (const call of ['recordLegacyTrustScoreSnapshot(db', 'recordMonthlyTrustScoreSnapshot(db', 'readTrustAlertRecipients(db', 'db.from("notifications")']) {
    assert.ok(moderate.indexOf(call) > adminStart, call);
  }
  assert.match(moderate, /await authorizeModeratorRequest\(request\)/);
});

test("Trust Score uses scoped session and MFA authorization before reviews, optional writes and returned scores", () => {
  const get=readFileSync(new URL("../app/api/trust-score/route.ts",import.meta.url),"utf8");
  const viewer=readFileSync(new URL("../lib/server/trust-score-viewer.ts",import.meta.url),"utf8");
  assert.match(get,/Authorization: "Bearer " \+ bearer/);
  assert.match(get,/await readTrustViewer\(scoped, bearer\)/);
  assert.ok(get.indexOf("const viewer =") < get.indexOf("const reviewQuery ="));
  assert.equal(get.split("if (!await stillAuthorized()) return denied();").length-1,3);
  for(const needle of ['auth.getUser(token)','assuranceForVerifiedUser(token, user)','confirm_active_account_session','moderation_status !== "normal"','subscription.error || role.error','"client_id" in claims']) assert.ok(viewer.includes(needle),needle);
  assert.doesNotMatch(viewer,/SERVICE_ROLE_KEY/);
});

test("legacy history writers use the same UTC-day baseline and only one successful insert can alert",async()=>{
 for(const [baseline,inserted,score,expected] of [
 [null,{snapshot_day:"2026-10-31"},72,null],
 [{score:80,snapshot_day:"2026-10-30"},{snapshot_day:"2026-10-31"},72,80],
 [{score:80,snapshot_day:"2026-10-30"},null,72,null],
 [{score:80,snapshot_day:"2026-10-30"},{snapshot_day:"2026-10-31"},75,null]
 ]){
  const calls=[];
  const db={from(table){
   assert.equal(table,"trust_score_snapshots");
   const chain={select(fields){calls.push(["select",fields]);return chain;},eq(){return chain;},gte(k,v){assert.equal(k,"snapshot_day");assert.equal(v,"2026-10-01");return chain;},lt(k,v){assert.equal(v,"2026-10-31");return chain;},order(k,v){assert.deepEqual([k,v],["snapshot_day",{ascending:false}]);return chain;},limit(n){assert.equal(n,1);return chain;},maybeSingle:async()=>({data:baseline,error:null})};
   return {...chain,upsert(value,opts){calls.push(["write",value,opts]);return {select(fields){assert.equal(fields,"snapshot_day");return {maybeSingle:async()=>({data:inserted,error:null})};}};}};
  }};
  assert.equal(await recordLegacyTrustScoreSnapshot(db,"team",target,score,now),expected);
  assert.deepEqual(calls.find(c=>c[0]==="write"),["write",{target_type:"team",target_id:target,score,snapshot_day:"2026-10-31"},{onConflict:"target_type,target_id,snapshot_day",ignoreDuplicates:true}]);
 }
});

test("Trust Score review pagination never truncates at a server row cap",async()=>{
 const rows=Array.from({length:237},(_,i)=>({id:"00000000-0000-4000-8000-"+String(i+1).padStart(12,"0")}));
 const calls=[];
 const collected=await readCompleteTrustReviews(async(after,limit)=>{
  calls.push(after);assert.equal(limit,200);
  return {data:rows.filter(row=>after===null||row.id>after).slice(0,70),error:null};
 });
 assert.deepEqual(collected,rows);assert.equal(calls.length,5);
});
test("Trust Score review collection rejects duplicates, unordered rows, incomplete reads and excess rows",async()=>{
 const one={id:"00000000-0000-4000-8000-000000000001"};
 const two={id:"00000000-0000-4000-8000-000000000002"};
 for(const page of [[one,one],[two,one],[{id:"bad"}],null])await assert.rejects(readCompleteTrustReviews(async()=>({data:page,error:null})));
 let calls=0;await assert.rejects(readCompleteTrustReviews(async()=>++calls===1?{data:[one],error:null}:{data:null,error:{code:"42501"}}));
 let n=0;await assert.rejects(readCompleteTrustReviews(async()=>({data:Array.from({length:200},()=>({id:"00000000-0000-4000-8000-"+String(++n).padStart(12,"0")})),error:null})),/limit exceeded/);
});

test("trust alert recipients use complete bounded reads and global opt-in",async()=>{
 const ids=Array.from({length:105},(_,i)=>"11111111-1111-4111-8111-"+String(i+1).padStart(12,"0"));
 const opted=ids.filter((_,i)=>i%2===0);
 const calls=[];
 const db={from(table){
  const eq={},state={after:null,batch:null};
  const chain={select(f){assert.equal(f,"user_id");return chain;},eq(k,v){eq[k]=v;return chain;},in(k,v){assert.equal(k,"user_id");assert.ok(v.length<=100);state.batch=v;return chain;},order(k,v){assert.equal(k,"user_id");assert.deepEqual(v,{ascending:true});return chain;},limit(n){assert.equal(n,100);return chain;},gt(k,v){assert.equal(k,"user_id");state.after=v;return chain;},then(resolve){
   calls.push(table);
   let rows;
   if(table==="user_watchlists"){assert.deepEqual(eq,{target_type:"team",target_id:target,follow:true,alert_trust_score:true,muted:false});rows=ids;}
   else {assert.equal(table,"user_preferences");assert.deepEqual(eq,{notifications_enabled:true});rows=opted.filter(x=>state.batch.includes(x));}
   return Promise.resolve({data:rows.filter(x=>state.after===null||x>state.after).slice(0,37).map(user_id=>({user_id})),error:null}).then(resolve);
  }};return chain;
 }};
 assert.deepEqual(await readTrustAlertRecipients(db,"team",target),opted);
 assert.ok(calls.filter(x=>x==="user_watchlists").length>3);
 assert.ok(calls.filter(x=>x==="user_preferences").length>2);
 await assert.rejects(readTrustAlertRecipients(db,"womens-team",target));
});
test("trust recipient reads fail closed on invalid, duplicate, or unavailable rows",async()=>{
 for(const response of [{data:null,error:{code:"42501"}},{data:[{user_id:"bad"}],error:null},{data:[{user_id:target},{user_id:target}],error:null}]){
  const db={from(){const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,gt:()=>q,then:resolve=>Promise.resolve(response).then(resolve)};return q;}};
  await assert.rejects(readTrustAlertRecipients(db,"team",target));
 }
});

test("both snapshot models reject noncanonical calendar receipts and invalid target IDs before writes",async()=>{
 for(const writer of [recordLegacyTrustScoreSnapshot,recordMonthlyTrustScoreSnapshot]){
  await assert.rejects(writer({from(){throw Error("unexpected database access");}},"team","not-a-uuid",72,now),/Invalid/);
  for(const snapshot_day of ["2026-10-15junk","2026-10-1","2026-10-00"]){
   const {db,calls}=fixture({baseline:{...prior,snapshot_day}});
   await assert.rejects(writer(db,"team",target,72,now));
   assert.equal(calls.some(c=>c[0]==="write"),false);
  }
 }
});
