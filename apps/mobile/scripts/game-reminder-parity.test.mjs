import {nativeScheduleSection,nativeScheduleParams} from "../src/native/liveScheduleView.ts";
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {gameReminder} from "../src/native/gameReminder.ts";
import {gameReminderCopy} from "../src/native/gameReminderCopy.ts";
import {nativeLanguageCopy} from "../src/native/languageCopy.ts";

const owner="11111111-1111-4111-8111-111111111111",game="22222222-2222-4222-8222-222222222222";
const signal=()=>new AbortController().signal;
const session=(id=owner,token="fixture")=>({data:{session:{user:{id},access_token:token}},error:null});
function fixture(row=null,options={}){
 const calls=[];
 let checks=0,requests=0;
 const query={
  select(...a){calls.push(["select",...a]);return query;},
  insert(a){calls.push(["insert",a]);return query;},
  delete(){calls.push(["delete"]);return query;},
  eq(...a){calls.push(["eq",...a]);return query;},
  setHeader(...a){calls.push(["header",...a]);return query;},
  abortSignal(value){assert.equal(value.aborted,false);return query;},
  async maybeSingle(){return options.responses?.[requests++]??{data:row,error:options.error??null};},
 };
 const client={from(name){calls.push(["table",name]);return query;},auth:{async getSession(){return checks++?options.after??session():options.before??session();}}};
 return {client,calls};
}
test("game reminder reads are scoped to the same viewer, bearer and exact game",async()=>{
 const f=fixture({game_id:game});
 assert.equal(await gameReminder(f.client,owner,game,"read",signal(),()=>false),true);
 assert.deepEqual(f.calls,[["table","fan_live_game_reminders"],["select","game_id"],["eq","user_id",owner],["eq","game_id",game],["header","Authorization","Bearer fixture"]]);
 assert.equal(await gameReminder(fixture().client,owner,game,"read",signal(),()=>false),false);
 await assert.rejects(gameReminder(fixture(null,{error:"read failed"}).client,owner,game,"read",signal(),()=>true));
});
test("reminder writes require eligible time, the current viewer and the exact confirmed receipt",async()=>{
 const f=fixture({game_id:game});
 assert.equal(await gameReminder(f.client,owner,game,"set",signal(),()=>true),true);
 assert.deepEqual(f.calls[1],["insert",{user_id:owner,game_id:game}]);
 const removal=fixture({game_id:game});
 assert.equal(await gameReminder(removal.client,owner,game,"remove",signal(),()=>true),false);
 assert.deepEqual(removal.calls.slice(1,4),[["delete"],["eq","user_id",owner],["eq","game_id",game]]);
 await assert.rejects(gameReminder(fixture().client,owner,game,"remove",signal(),()=>true));
 const wrong=fixture({game_id:game},{before:session("other")});
 await assert.rejects(gameReminder(wrong.client,owner,game,"set",signal(),()=>true));assert.deepEqual(wrong.calls,[]);
 const late=fixture({game_id:game});
 await assert.rejects(gameReminder(late.client,owner,game,"set",signal(),()=>false));assert.deepEqual(late.calls,[]);
 await assert.rejects(gameReminder(fixture({game_id:owner}).client,owner,game,"set",signal(),()=>true));
 await assert.rejects(gameReminder(fixture({game_id:game},{after:session(owner,"changed")}).client,owner,game,"set",signal(),()=>true));
 await assert.rejects(gameReminder(fixture().client,owner,game,"set",AbortSignal.abort(),()=>true));
});
test("an already-saved reminder recovers only from the exact viewer-owned receipt",async()=>{
 const conflict={data:null,error:{code:"23505"}};
 const f=fixture(null,{responses:[conflict,{data:{game_id:game},error:null}]});
 assert.equal(await gameReminder(f.client,owner,game,"set",signal(),()=>true),true);
 assert.deepEqual(f.calls.slice(-5),[["table","fan_live_game_reminders"],["select","game_id"],
  ["eq","user_id",owner],["eq","game_id",game],["header","Authorization","Bearer fixture"]]);
 for(const receipt of [{data:null,error:null},{data:{game_id:owner},error:null},{data:null,error:{code:"42501"}}]){
  await assert.rejects(gameReminder(fixture(null,{responses:[conflict,receipt]}).client,owner,game,"set",signal(),()=>true));
 }
 const switched=fixture(null,{after:session("other"),responses:[conflict,{data:{game_id:game},error:null}]});
 await assert.rejects(gameReminder(switched.client,owner,game,"set",signal(),()=>true));
});
test("upcoming eligible fixtures show the private control, with all supported language labels",()=>{
 const screen=readFileSync(new URL("../app/fan-live.tsx",import.meta.url),"utf8");
 assert.match(screen,/active&&uid&&account\.features\.canUseLiveGameHub&&game\.status==="scheduled"&&game\.scheduled_at&&fixtureScheduleState\(game,clockMs\)\.upcoming\s*\?<GameReminder/);
 assert.match(screen,/params:nativeScheduleParams\(side,section\)/);
 assert.match(screen,/params: nativeScheduleParams\(side,section,item\.id\)/);
 assert.match(screen,/requestedTab==="my-teams"&&!account\?\.features\.canUseLiveGameHub\?"upcoming":requestedTab/);
 assert.deepEqual(Object.keys(gameReminderCopy).sort(),Object.keys(nativeLanguageCopy).sort());
 assert.ok(Object.values(gameReminderCopy).every(row=>row.length===4&&row.every(Boolean)));
});

test("native game room navigation retains only the selected schedule context",()=>{
 const section=nativeScheduleSection("my-teams");
 const route=nativeScheduleParams("womens",section,game);
 assert.deepEqual(route,{side:"womens",section:"my-teams",gameId:game});
 assert.deepEqual(nativeScheduleParams("womens",section),{side:"womens",section:"my-teams"});
 assert.equal(nativeScheduleSection(["past","my-teams"]),"upcoming");
 assert.deepEqual(nativeScheduleParams("mens",nativeScheduleSection("results")),{side:"mens",section:"past"});
});
