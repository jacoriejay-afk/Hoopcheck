import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {encodeHomeTeamSnapshot,decodeHomeTeamSnapshot,canRenderSavedHomeTeams} from "../src/native/homeTeamSnapshot.ts";
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,"0")}`;
const owner={owner:id(1),session:id(2)};
const teams=[{target_id:id(3),display_name:"Pro Hooper",credential:"must not persist"}];
test("stores only minimized public team labels and binds snapshot to owner and session",()=>{
 const raw=encodeHomeTeamSnapshot(owner,teams);
 assert.ok(raw);
 assert.doesNotMatch(raw,/credential|must not persist/);
 assert.deepEqual(decodeHomeTeamSnapshot(raw,owner),[{target_id:id(3),display_name:"Pro Hooper"}]);
 assert.equal(decodeHomeTeamSnapshot(raw,{...owner,owner:id(9)}),null);
 assert.equal(decodeHomeTeamSnapshot(raw,{...owner,session:id(9)}),null);
 assert.equal(decodeHomeTeamSnapshot(raw,{owner:"",session:""}),null);
});
test("rejects malformed cache, bounds bytes and caps the rail without inventing entries",()=>{
 assert.equal(decodeHomeTeamSnapshot("oops",owner),null);
 assert.equal(encodeHomeTeamSnapshot(owner,[{target_id:"wrong",display_name:"Club Insider"}]),null);
 const saved=encodeHomeTeamSnapshot(owner,Array.from({length:8},(_,i)=>({target_id:id(12+i),display_name:"Club Insider"})));
 assert.equal(decodeHomeTeamSnapshot(saved,owner).length,4);
 assert.deepEqual(decodeHomeTeamSnapshot(encodeHomeTeamSnapshot(owner,[]),owner),[]);
 assert.equal(decodeHomeTeamSnapshot(JSON.stringify({v:2,...owner,teams}),owner),null);
 assert.equal(encodeHomeTeamSnapshot(owner,Array.from({length:4},(_,i)=>({target_id:id(24+i),display_name:"\n".repeat(90)})))?.length<1800,true);
});
test("does not show even public snapshots on security challenge or online verification error",()=>{
 assert.equal(canRenderSavedHomeTeams("challenge",true,false,""),false);
 assert.equal(canRenderSavedHomeTeams("error",false,false,""),false);
 assert.equal(canRenderSavedHomeTeams("ready",false,false,"Signed out"),false);
 assert.equal(canRenderSavedHomeTeams("loading",false,false,""),true);
 assert.equal(canRenderSavedHomeTeams("error",true,false,"Offline"),false);
 assert.equal(canRenderSavedHomeTeams("ready",true,false,"Offline"),true);
});
test("render fallback is owner/session-bound, cleared on sign-out, and never renders the loading placeholder over saved labels",()=>{
 const provider=readFileSync(new URL("../src/native/HomeCourtCache.tsx",import.meta.url),"utf8");
 const home=readFileSync(new URL("../components/HomeCourtside.tsx",import.meta.url),"utf8");
 assert.match(provider,/event==="SIGNED_OUT"[\s\S]*?setIdentity\(null\)[\s\S]*?deleteItemAsync\(teamKey/);
 assert.match(provider,/owner&&identity\?\.owner===owner&&record&&sameHomeSnapshotIdentity\(identity,record\.identity\)/);
 assert.match(home,/if\(!account&&safeTeams!==null\)return [^\n]+teamsRail/);
 assert.match(home,/result\.window!=="medium"&&result\.window!=="long"/);
 assert.match(home,/teams:teams===null&&base\.teams!=null\?base\.teams:teams/);
 assert.equal(home.match(/testID="home-offline-indicator"/g).length,1);
});
