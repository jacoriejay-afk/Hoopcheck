import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {parseMarketOperation,marketRoleAllows} from "../lib/player-market/player-market-request.mjs";
import {validMarketResponse} from "../lib/player-market/player-market-transport.mjs";
import {executeMarketRequest} from "../lib/player-market-api.mjs";
const owner="00000000-0000-4000-8000-000000000001";
const peer="00000000-0000-4000-8000-000000000002";
const board={action:"my_board",offset:0};
const scout={action:"scout_players",position:"PG",region:"Europe",availableBy:"2027-01-10",offset:0};
const row={player_id:peer,username:"pro-hooper",display_name:"Pro Hooper",position:"PG",years_pro:3,available_from:"2026-12-31",expires_at:"2027-01-12T00:00:00Z"};
const saved={...row,saved_at:"2026-12-19T17:00:00Z"};

test("the Scout request accepts only authorized filters, no owner/height/passport/film inference",()=>{
 assert.deepEqual(parseMarketOperation(scout),scout);
 assert.deepEqual(parseMarketOperation(board),board);
 for(const extra of [{owner},{heightCm:198},{passport:"Example"},{level:"pro"},{hasFilm:true}])
  assert.equal(parseMarketOperation({...scout,...extra}),null);
 assert.equal(parseMarketOperation({...scout,availableBy:"2027-02-30"}),null);
 assert.equal(marketRoleAllows("player","my_board"),false);
 assert.equal(marketRoleAllows("fan","scout_players"),false);
 assert.equal(marketRoleAllows("scout","scout_players"),true);
});

test("Scout and Board require expected fields, a bounded page and no duplicate player identities",()=>{
 assert.ok(validMarketResponse("my_board",[saved]));
 assert.ok(validMarketResponse("scout_players",[row]));
 assert.equal(validMarketResponse("my_board",[saved,saved]),false);
 assert.equal(validMarketResponse("my_board",[{...saved,private_note:"hidden"}]),false);
 assert.equal(validMarketResponse("my_board",[row]),false);
 assert.equal(validMarketResponse("scout_players",Array.from({length:25},(_,i)=>({...row,player_id:"00000000-0000-4000-8000-"+String(i+10).padStart(12,"0")}))),false);
});

test("independent flag and live recruiter role are checked before database execution",async()=>{
 let calls=0;
 const execute=async()=>{calls++;return {data:[saved]};};
 const input={payload:board,token:"token",enabled:true,authenticate:async()=>({authenticated:true,role:"scout"}),execute,confirmScoutRead:async()=>true};
 assert.equal((await executeMarketRequest(input)).status,503);
 assert.equal((await executeMarketRequest({...input,scoutBoardEnabled:true,authenticate:async()=>({authenticated:true,role:"player"})})).status,403);
 assert.equal(calls,0);
 assert.equal((await executeMarketRequest({...input,scoutBoardEnabled:true})).status,200);
 assert.equal(calls,1);
});

test("scouting contact uses only the existing HoopChat consent path and a current actor",async()=>{
 const source=readFileSync(new URL("../lib/player-market/scout-board.ts",import.meta.url),"utf8");
 const ts=await import(process.env.MARKET_TYPESCRIPT||"typescript");
 const js=ts.default.transpileModule(source,{compilerOptions:{target:ts.default.ScriptTarget.ES2022,module:ts.default.ModuleKind.CommonJS}}).outputText;
 const exports={};
 new Function("require","exports",js)(()=>({validMarketId:v=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)}),exports);
 const controls={basicDmEnabled:true,dmRequestsEnabled:true};
 const scope={owner,sessionOwner:owner,premium:true,recruiter:true,online:true};
 const now=Date.parse("2026-12-19T12:00:00Z");
 assert.deepEqual(exports.marketRequestEntry(scope,row,controls,now),{pathname:"/messages",params:{dm:"1",peer},href:"/messages?dm=1&peer="+peer});
 for(const change of [{sessionOwner:peer},{premium:false},{recruiter:false},{online:false}])
  assert.equal(exports.marketRequestEntry({...scope,...change},row,controls,now),null);
 assert.equal(exports.marketRequestEntry(scope,row,{...controls,dmRequestsEnabled:false},now),null);
 assert.equal(exports.marketRequestEntry(scope,{...row,expires_at:"2020-01-01"},controls,now),null);
 assert.equal(exports.marketRequestEntry(scope,{...row,player_id:owner},controls,now),null);
});

test("new private reads require same-bearer confirmation after the RPC settles",async()=>{
 let executed=false;
 const input={enabled:true,scoutBoardEnabled:true,token:"fixture-bearer",payload:board,
  authenticate:async()=>({authenticated:true,role:"scout"}),
  execute:async()=>{executed=true;return {data:[saved]};}};
 for(const confirmScoutRead of [undefined,async token=>{assert.equal(token,"fixture-bearer");assert.equal(executed,true);return false;}]){
  executed=false;
  const result=await executeMarketRequest({...input,confirmScoutRead});
  assert.equal(result.status,403);
  assert.doesNotMatch(JSON.stringify(result.body),/Pro Hooper|saved_at/);
 }
 const result=await executeMarketRequest({...input,confirmScoutRead:async()=>true});
 assert.equal(result.status,200);
 assert.deepEqual(result.body,{ok:true,data:[saved]});
 const route=readFileSync(new URL("../app/api/player-market/route.ts",import.meta.url),"utf8");
 assert.match(route,/confirmScoutRead:async[\s\S]*?authorize\(jwt\)[\s\S]*?scoutBoardEnabled\(\)&&!signal\.aborted&&!!current&&current\.owner===state\.initiating\.owner&&current\.role===state\.initiating\.role/);
});

