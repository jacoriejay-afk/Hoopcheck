import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const load=async p=>import("data:text/javascript;base64,"+Buffer.from(ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64"));
const {empty,fields,advancedFields,advancedWatchlistEnabled,parseRow,patchFor,confirmed}=await load("lib/watchlist-baseline.ts");
const old={id:"row",...empty,follow:true,alert_reviews:true};
test("new follows opt out and select only baseline fields",()=>{assert.equal(fields,"id,follow,notify,alert_reviews,alert_ratings,alert_updates");assert.deepEqual(patchFor(null,"follow"),{...empty,follow:true});assert.equal(patchFor(null,"alert_reviews"),null);});
test("follow transitions preserve all existing preferences",()=>{assert.deepEqual(patchFor(old,"follow"),{follow:false});assert.deepEqual(patchFor({...old,follow:false},"follow"),{follow:true});assert.equal(patchFor({...old,follow:false},"alert_reviews"),null);});
test("only explicit basic edits change selected alert and notify",()=>{assert.deepEqual(patchFor(old,"alert_reviews"),{alert_reviews:false,notify:false});assert.deepEqual(patchFor(old,"alert_updates"),{alert_updates:true,notify:true});assert.equal(patchFor(old,"alert_trust_score"),null);});
test("invalid, missing, stale or wrong-row readback does not confirm",()=>{assert.throws(()=>parseRow({...old,notify:null}));assert.deepEqual(parseRow({...old,muted:true}),old);assert.equal(confirmed(null,{follow:false},old),false);assert.equal(confirmed({...old,id:"other",follow:false},{follow:false},old),false);assert.equal(confirmed(old,{follow:false},old),false);assert.equal(confirmed({...old,follow:false},{follow:false},old),true);});
test("caller pinning, account fences and compare-and-set are present",()=>{const s=read("components/WatchButton.tsx");assert.doesNotMatch(s,/SERVICE_ROLE/);assert.match(s,/getUser\(s.access_token\)/);assert.match(s,/onAuthStateChange/);assert.match(s,/generation.current\+\+/);assert.equal(s.split('.setHeader("Authorization",scope.bearer)').length-1,3);for(const k of ["follow","notify","alert_reviews","alert_ratings","alert_updates"])assert.ok(s.includes('.eq("'+k+'",old.'+k+')'));assert.match(s,/confirmed\(row,patch,old\)/);assert.match(s,/if\(current\(\)\)recover\(\)/);});
test("history flag remains default-off for both Trust Score producers",async()=>{const {trustScoreHistoryEnabled}=await load("lib/trust-score.ts");for(const v of [undefined,null,false,true,"false","TRUE","1"," true "])assert.equal(trustScoreHistoryEnabled(v),false);assert.equal(trustScoreHistoryEnabled("true"),true);const guard="trustScoreHistoryEnabled(process.env.HOOPCHECK_TRUST_SCORE_HISTORY_ACCEPTED)";assert.ok(read("app/api/trust-score/route.ts").includes("if ("+guard));assert.ok(read("app/api/admin/reviews/[reviewId]/route.ts").includes("if (!"+guard+") return;"));});

test("Trust Score preference is opt-in, preserves basic alert choices and remains absent on old schemas",()=>{
 const row=parseRow({...old,alert_trust_score:false},true);
 assert.equal(row.alert_trust_score,false);
 assert.deepEqual(patchFor(row,"alert_trust_score"),{alert_trust_score:true});
 assert.deepEqual(patchFor({...row,alert_trust_score:true},"alert_trust_score"),{alert_trust_score:false});
 assert.equal(patchFor({...row,follow:false},"alert_trust_score"),null);
 assert.equal(patchFor(null,"alert_trust_score"),null);
 assert.throws(()=>parseRow(old,true));
 assert.equal(confirmed({...row,alert_trust_score:true},{alert_trust_score:true},row),true);
 assert.equal(confirmed(row,{alert_trust_score:true},row),false);
 const s=read("components/WatchButton.tsx");
 assert.match(s,/r\.error\?\.code==="42703"/);
 assert.match(s,/targetType==="team"\|\|targetType==="coach"/);
 assert.match(s,/update\.eq\("alert_trust_score",old\.alert_trust_score\)/);
 assert.match(s,/latest\.data\.session\.access_token!==scope\.bearer/);
 assert.match(s,/Delivery requires the history service to be active/);
});

test("advanced controls are exact-opt-in, schema-scoped and independent of basic notification choices",()=>{
 for(const v of [undefined,null,false,true,"false","TRUE","1"," true "])assert.equal(advancedWatchlistEnabled(v),false);
 assert.equal(advancedWatchlistEnabled("true"),true);
 assert.equal(advancedFields,fields+",alert_trust_score,alert_roster_spots,alert_pay_warning,muted");
 const row=parseRow({...old,alert_trust_score:false,alert_roster_spots:false,alert_pay_warning:true,muted:false},true,true);
 assert.deepEqual(patchFor(row,"alert_roster_spots"),{alert_roster_spots:true});
 assert.deepEqual(patchFor(row,"alert_pay_warning"),{alert_pay_warning:false});
 assert.deepEqual(patchFor(row,"muted"),{muted:true});
 assert.deepEqual(patchFor({...row,muted:true},"muted"),{muted:false});
 assert.deepEqual(patchFor(row,"alert_reviews"),{alert_reviews:false,notify:false});
 assert.deepEqual(patchFor(row,"follow"),{follow:false});
 for(const key of ["alert_roster_spots","alert_pay_warning","muted"]){
  assert.equal(patchFor(old,key),null);assert.equal(patchFor(null,key),null);
  assert.equal(patchFor({...row,follow:false},key),null);
  assert.throws(()=>parseRow({...row,[key]:null},true,true));
 }
 assert.equal(confirmed({...row,muted:true},{muted:true},row),true);
 assert.equal(confirmed(row,{muted:true},row),false);
 const s=read("components/WatchButton.tsx");
 assert.ok(s.includes('targetType==="team"&&advancedWatchlistEnabled(process.env.NEXT_PUBLIC_HOOPCHECK_ADVANCED_WATCHLIST_ENABLED)'));
 for(const key of ["alert_roster_spots","alert_pay_warning","muted"])assert.ok(s.includes('.eq("'+key+'",old.'+key+')'));
 assert.ok(s.includes('advancedSupported=false;r=await read(trustFields)'));
 assert.ok(s.includes("parseRow(r.data,trustSupported,advancedSupported)"));
});

test("atomic Trust Score mode uses one service RPC without a legacy fallback",async()=>{
 const {atomicTrustHistoryEnabled,recordAtomicTrustHistory}=await load("lib/server/trust-history-atomic.ts");
 for(const flag of [undefined,null,false,true,"false","TRUE","1"," true "])assert.equal(atomicTrustHistoryEnabled(flag),false);
 assert.equal(atomicTrustHistoryEnabled("true"),true);
 const id="11111111-1111-4111-8111-111111111111",now=new Date("2026-12-04T23:59:00Z");
 let calls=0;
 const db={rpc(name,args){calls++;assert.equal(name,"record_trust_history_atomic");assert.deepEqual(args,{p_model:"v1",p_target_type:"team",p_target_id:id,p_score:72,p_day:"2026-12-04"});return Promise.resolve({data:true,error:null});}};
 await recordAtomicTrustHistory(db,"v1","team",id,72,now);assert.equal(calls,1);
 for(const [model,kind,score,date] of [["v1","womens-team",72,now],["bad","team",72,now],["v1","team",101,now],["v1","team",72,new Date("bad")]])await assert.rejects(recordAtomicTrustHistory(db,model,kind,id,score,date));
 assert.equal(calls,1);
 for(const result of [{data:null,error:{code:"42501"}},{data:false,error:null},{data:1,error:null}])await assert.rejects(recordAtomicTrustHistory({rpc:async()=>result},"v1","team",id,72,now));
 for(const path of ["app/api/trust-score/route.ts","app/api/admin/reviews/[reviewId]/route.ts"]){
  const source=read(path);
  assert.ok(source.includes("atomicTrustHistoryEnabled(process.env.HOOPCHECK_TRUST_SCORE_ATOMIC_ACCEPTED)"));
  assert.ok(source.indexOf("await recordAtomicTrustHistory(db")>source.indexOf("trustScoreHistoryEnabled(process.env.HOOPCHECK_TRUST_SCORE_HISTORY_ACCEPTED)"));
 }
});
