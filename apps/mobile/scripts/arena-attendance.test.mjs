import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const exports={};
vm.runInNewContext(ts.transpileModule(read("../src/native/arenaAttendance.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,require:id=>id.endsWith("/contracts")?{NATIVE2_ENABLED:{arenaCheckIn:false}}:id.endsWith("readDeadline")?{readWithDeadline:fn=>fn()}:undefined});
const owner="11111111-1111-4111-8111-111111111111",game="22222222-2222-4222-8222-222222222222";
const now=Date.parse("2026-12-01T12:00:00Z"),row={id:"33333333-3333-4333-8333-333333333333",user_id:owner,game_id:game,status:"verified",checked_in_at:"2026-12-01T11:00:00Z"};
test("attendance record status is independent of chat and fails closed on mismatches",()=>{
 assert.equal(exports.parseArenaAttendance(null,owner,game,now),"none");
 for(const status of ["verified","pending","rejected"])assert.equal(exports.parseArenaAttendance({...row,status},owner,game,now),status);
 for(const bad of [{user_id:game},{game_id:owner},{status:"approved"},{checked_in_at:"invalid"},{checked_in_at:"2099-01-01T00:00:00Z"},{id:"invalid"}])assert.throws(()=>exports.parseArenaAttendance({...row,...bad},owner,game,now));
});
test("disabled feature never reads attendance, changes chat, or writes records",async()=>{
 const db=new Proxy({}, {get(){throw Error("unexpected database access")}});
 await assert.rejects(exports.readArenaAttendance(db,owner,game,new AbortController().signal,()=>true),/not available/);
 const source=read("../src/native/arenaAttendance.ts"),ui=read("../components/ArenaAttendance.tsx"),gameScreen=read("../app/fan-live.tsx");
 assert.match(source,/\.eq\("user_id",owner\)\.eq\("game_id",gameId\)/);
 assert.doesNotMatch(source,/\.insert\(|\.update\(|\.upsert\(|\.rpc\(/);
 assert.match(ui,/NATIVE2_ENABLED\.arenaCheckIn&&active/);
 assert.match(gameScreen,/const chatEnabled = active && account\.features\.canUseLiveGameChat && !offline/);
});

test("Arena submission is explicit, scoped and never grants chat access",()=>{
 const ui=read("../components/ArenaAttendance.tsx"),client=read("../src/native/arenaCheckIn.ts");
 assert.match(ui,/const canSubmit=allowed&&nativeArenaSubmissionEnabled/);
 assert.match(ui,/value.status!=="none"\|\|value.uncertain/);
 assert.match(ui,/token!==venueToken.current/);
 assert.match(ui,/const venue=value.venue,consent=value.consent/);
 assert.match(ui,/await guardNativeRawHttp\(\(\)=>submitArenaCheckIn\(venue,consent,token,controller.signal\)\)/);
 assert.match(ui,/await sameSession\(\);\s+venueToken.current=null;setState/);
 assert.match(ui,/disabled=\{busy\|\|!value.consent\}/);
 assert.match(ui,/No GPS or background location is collected/);
 assert.match(client,/consent!==true/);
 assert.doesNotMatch(ui,/\.insert\(|\.update\(|\.upsert\(|\.rpc\(|expo-location/);
});
