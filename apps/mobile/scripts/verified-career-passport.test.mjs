import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verifiedCareerPassport} from "../src/native/careerClaims.ts";
const base={id:"one",team_id:"club",womens_team_id:null,season_start_year:2023,season_end_year:2024,verification_status:"verified",historicalClub:{name:"Club",league:"League",division:null,country:" Portugal "}};
test("private passport counts only separately verified canonical club-season records",()=>{
 const rows=[base,{...base,id:"duplicate-season",historicalClub:{...base.historicalClub,country:"portugal"}},{...base,id:"two",team_id:"club2",season_start_year:2024,season_end_year:2025,historicalClub:{...base.historicalClub,country:"Austria"}},{...base,id:"pending",team_id:"p",verification_status:"pending",historicalClub:{...base.historicalClub,country:"Greece"}},{...base,id:"revoked",team_id:"r",verification_status:"revoked"},{...base,id:"unresolved",historicalClub:null}];
 assert.deepEqual(verifiedCareerPassport(rows,true),{clubs:2,seasons:2,countries:["Austria","Portugal"],unresolved:1,partial:true});
 assert.deepEqual(verifiedCareerPassport([],false),{clubs:0,seasons:0,countries:[],unresolved:0,partial:false});
});
test("a player can open their own Passport while verified past-team claims remain gated and private",()=>{
 const screen=readFileSync(new URL("../app/account/career-history.tsx",import.meta.url),"utf8");
 const profile=readFileSync(new URL("../app/players/[id].tsx",import.meta.url),"utf8");
 const pdf=readFileSync(new URL("../src/native/playerPassport.ts",import.meta.url),"utf8");
 assert.match(screen,/nativeCareerClaimsEnabled\?<Intake[\s\S]*?:<ScrollView[\s\S]*?<CurrentCareerPassport/);
 assert.match(screen,/readOwnProfile\(supabase,owner\)/);
 assert.match(screen,/value.id!==owner\|\|value.account_type!=="player"/);
 assert.match(screen,/verifiedCareerPassport\(history\.claims,history\.hasMore\|\|historyOffset>0\)/);
 assert.match(profile,/player\.id === viewerId && accountType === "player" && account\?\.user\.id === viewerId/);
 assert.match(profile,/nativeCareerClaimsEnabled\?"Add or verify past teams":"Career team verification status"/);
 assert.doesNotMatch(pdf,/verifiedCareerPassport|history\.claims/);
});
