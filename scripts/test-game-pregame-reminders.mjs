import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import ts from "typescript";

const compile=path=>ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const availability={};
new Function("exports",compile("../lib/game-availability.ts"))(availability);
const worker={};
new Function("require","exports",compile("../lib/game-schedule/pregame-reminders.ts"))(name=>{
  if(name==="node:crypto")return {createHash};
  if(name.endsWith("/game-availability.ts"))return availability;
  throw Error(name);
},worker);
export const {sendPregameReminders}=worker;

const now=Date.parse("2026-12-14T10:00:00Z");
const fixture=(id,scheduled_at,status="scheduled")=>({id,scheduled_at,status,started_at:null,ends_at:null,opponent_name:"Fixture club"});
const date=mins=>new Date(now+mins*60_000).toISOString();
const reminder=(id,game,user="account")=>({id,game_id:game.id,user_id:user,fixture:game,notified_at:null});
function createFixture({queue=[],preferences=[],current=queue.map(row=>row.fixture),prefError=false,receiptFailure=false}={}){
  const database=new Map(),writes=[],marks=[],calls=[];
  const db={from(table){
    const log={table,fields:"",conditions:[],limit:Infinity,operation:"read"};
    calls.push(log);
    return {
      select(fields){log.fields=fields;return this;},
      is(name,value){log.conditions.push(["is",name,value]);return this;},
      eq(name,value){log.conditions.push(["eq",name,value]);return this;},
      in(name,value){log.conditions.push(["in",name,value]);return this;},
      gt(name,value){log.conditions.push(["gt",name,value]);return this;},
      lte(name,value){log.conditions.push(["lte",name,value]);return this;},
      order(){return this;},
      limit(n){log.limit=n;return this;},
      upsert(batch,opts){log.operation="insert";log.batch=batch;log.opts=opts;return this;},
      update(){log.operation="mark";return this;},
      async abortSignal(signal){
        assert.equal(signal.aborted,false);
        if(table==="user_preferences")return prefError?{data:null,error:{}}:{data:preferences,error:null};
        if(table==="fan_live_games")return {data:current,error:null};
        if(table==="notifications"&&log.operation==="insert"){
          assert.deepEqual(log.opts,{onConflict:"id",ignoreDuplicates:true});
          for(const notice of log.batch){writes.push(notice);if(!database.has(notice.id))database.set(notice.id,notice);}
          return {data:null,error:null};
        }
        if(table==="notifications")return {data:receiptFailure?[]:[...database.values()],error:null};
        if(log.operation==="mark"){
          const ids=log.conditions.find(([op,key])=>op==="in"&&key==="id")[2];
          marks.push(...ids);
          return {data:ids.map(id=>({id})),error:null};
        }
        const field=(row,key)=>key.startsWith("fixture.")?row.fixture[key.slice(8)]:row[key];
        const matched=queue.filter(row=>log.conditions.every(([op,key,v])=>op==="gt"?field(row,key)>v:op==="lte"?field(row,key)<=v:field(row,key)===v));
        return {data:matched.slice(0,log.limit),error:null};
      },
    };
  }};
  return {db,calls,writes,marks,database};
}

test("eligible fixture join is applied before the queue limit and skips old/unconfirmed schedule rows",async()=>{
  const due=fixture("due",date(30));
  const old=Array.from({length:1100},(_,i)=>reminder("old"+i,fixture("old"+i,date(-30))));
  const queue=[...old,reminder("cancelled",fixture("cancelled",date(20),"cancelled")),reminder("future",fixture("future",date(65))),reminder("due",due)];
  const service=createFixture({queue});
  assert.deepEqual(await sendPregameReminders(service.db,()=>now),{eligible:1,marked:1});
  assert.match(service.calls[0].fields,/fixture:fan_live_games!inner\(/);
  assert.deepEqual(service.marks,["due"]);
  assert.equal(service.writes.length,1);
  const h=createHash("sha256").update(JSON.stringify(["hoopcheck:game-reminder:v1","account","due"])).digest("hex");
  assert.equal(service.writes[0].id,h.slice(0,8)+"-"+h.slice(8,12)+"-8"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32));
});

test("preference read failure, malformed preference, reschedule, and missing receipt never mark a delivery",async()=>{
  const game=fixture("game",date(15)),queue=[reminder("due",game)];
  for(const options of [
    {prefError:true,throws:true},{receiptFailure:true,throws:true},
    {preferences:[{user_id:"account",notifications_enabled:"yes"}]},
    {current:[fixture("game",date(25))]},
  ]){
    const service=createFixture({queue,...options});
    if(options.throws)await assert.rejects(sendPregameReminders(service.db,()=>now),/remain pending/);
    else await sendPregameReminders(service.db,()=>now);
    assert.deepEqual(service.marks,[]);
    assert.equal(service.writes.length,options.receiptFailure?1:0);
  }
});

test("opt-out remains silent; same exact receipt survives worker replay",async()=>{
  const game=fixture("game",date(15));
  const service=createFixture({queue:[reminder("allowed",game,"listener"),reminder("opted-out",game,"private")],
    preferences:[{user_id:"private",notifications_enabled:false}]});
  await sendPregameReminders(service.db,()=>now);
  await sendPregameReminders(service.db,()=>now);
  assert.deepEqual(service.marks,["opted-out","allowed","opted-out","allowed"]);
  assert.ok(service.writes.every(row=>row.user_id==="listener"));
  assert.equal(service.database.size,1);
});
