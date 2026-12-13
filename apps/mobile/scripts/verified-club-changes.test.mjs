import test from "node:test";
import assert from "node:assert/strict";
import {verifiedClubChanges} from "../src/native/verifiedClubChanges.ts";
const a={id:"a",team_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",womens_team_id:null,season_start_year:2024,season_end_year:2025,verification_status:"verified",start_date:"2024-09-01",end_date:"2025-05-01",historicalClub:{name:"Club A"}};
const b={...a,id:"b",team_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",season_start_year:2025,season_end_year:2026,start_date:"2025-09-01",end_date:"2026-05-01",historicalClub:{name:"Club B"}};
test("only complete, ordered verified distinct club records generate private chronology",()=>{
 assert.deepEqual(verifiedClubChanges([b,a],false),{state:"available",changes:[{id:"a:b",from:"Club A",to:"Club B",lastRecordedEnd:"2025-05-01",nextRecordedStart:"2025-09-01"}]});
 assert.deepEqual(verifiedClubChanges([a,{...b,team_id:a.team_id,historicalClub:{name:"Renamed A"}}],false).changes,[]);
 for(const status of ["pending","rejected","revoked"])assert.deepEqual(verifiedClubChanges([a,{...b,verification_status:status}],false).changes,[]);
});
test("partial records, overlaps, missing names and invalid dates abstain",()=>{
 assert.equal(verifiedClubChanges([a,b],true).state,"unavailable");
 for(const change of [{start_date:"2025-05-01"},{start_date:"2025-02-30"},{start_date:null},{historicalClub:null},{womens_team_id:b.team_id},{season_start_year:2026}])assert.equal(verifiedClubChanges([a,{...b,...change}],false).state,"unavailable");
});

test("duplicate receipts cannot manufacture a move or erase a later verified club",()=>{
 const expected=verifiedClubChanges([a,b],false);
 assert.deepEqual(verifiedClubChanges([b,a,a],false),expected);
 assert.equal(verifiedClubChanges([a,{...a,verification_status:"revoked"},b],false).state,"unavailable");
 assert.equal(verifiedClubChanges([a,{...a,end_date:"2025-06-01"},b],false).state,"unavailable");
});
test("overlapping same-club records use the actual outer dates",()=>{
 const extension={...a,id:"extension",start_date:"2025-04-01",end_date:"2025-06-01"};
 const nested={...a,id:"nested",start_date:"2025-01-01",end_date:"2025-02-01"};
 const expected={state:"available",changes:[{id:"extension:b",from:"Club A",to:"Club B",lastRecordedEnd:"2025-06-01",nextRecordedStart:"2025-09-01"}]};
 assert.deepEqual(verifiedClubChanges([b,extension,nested,a],false),expected);
 assert.deepEqual(verifiedClubChanges([a,nested,extension,b],false),expected);
});
test("overlapping different clubs remain unavailable even after nested records",()=>{
 const long={...a,end_date:"2025-12-01"};
 const nested={...a,id:"nested",start_date:"2025-01-01",end_date:"2025-02-01"};
 assert.equal(verifiedClubChanges([long,nested,b],false).state,"unavailable");
 assert.equal(verifiedClubChanges([a,{...a,id:"alias",historicalClub:{name:"Other label"}},b],false).state,"unavailable");
});
test("men's and women's directory IDs cannot be conflated",()=>{
 const women={...b,team_id:null,womens_team_id:a.team_id};
 assert.equal(verifiedClubChanges([a,women],false).changes.length,1);
 assert.equal(verifiedClubChanges([a,{...women,start_date:"2025-04-01"}],false).state,"unavailable");
});
test("malformed receipts fail closed rather than throwing or producing a claim",()=>{
 for(const row of [null,{}, {...a,id:"bad:id"},{...a,team_id:123},{...a,womens_team_id:""},{...a,historicalClub:{name:123}},{...a,start_date:"2025-02-30"}])assert.deepEqual(verifiedClubChanges([row,b],false),{state:"unavailable",changes:[]});
});
test("bounded or partial input never claims a complete chronology",()=>{
 assert.equal(verifiedClubChanges(Array(101).fill(a),false).state,"unavailable");
 assert.equal(verifiedClubChanges([a,b],true).state,"unavailable");
});
