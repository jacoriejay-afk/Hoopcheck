import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL("../"+path, import.meta.url),"utf8");

test("all international detail layouts apply app direction to their body, not only the hero",()=>{
 for(const path of ["teams/[id]","womens/[id]","leagues/[id]","womens/leagues/[id]","players/[id]"]){
  const src=read("app/"+path+".tsx");
  assert.match(src,/const direction=nativeDirection\(language\)/,path);
  assert.match(src,/<SafeAreaView[^\n]*direction/,path);
 }
 for(const path of ["app/teams/[id].tsx","app/womens/[id].tsx"]) assert.match(read(path),/<ClubPlayerReviewCard\b/,path);
 assert.match(read("components/ClubPlayerReviews.tsx"),/<View style=\{\{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",alignItems:"center",gap:8\}\}>/);
});
test("profile reporting remains usable when enlarged, and can't dismiss in flight",()=>{
 const player=read("app/players/[id].tsx");
 assert.match(player,/ProfileReportInput=Platform.OS==="web"\?TextInput:BottomSheetTextInput/);
 assert.match(player,/dismissible=\{!reportSubmitting\}/);
 assert.match(player,/flexDirection:stackedReportActions\?"column":"row"/);
 assert.match(player,/textAlign:direction==="rtl"\?"right":"left"/);
 assert.match(player,/if\(reportInFlight\.current\)return; setReporting\(false\)/);
 assert.match(player,/Authorization: `Bearer \$\{session\.access_token\}`/);
});
test("team filters fit small screens without changing applied directories",()=>{
 const filters=read("components/TeamDirectoryFilters.tsx");
 assert.match(filters,/stackControls=width<365\|\|fontScale>1\.2/);
 assert.match(filters,/maxHeight:Math.min\(260,Math.max\(120,height\*0\.34\)\)/);
 assert.match(filters,/readTeamFacets\(supabase,women,controller.signal\)/);
 assert.match(filters,/onApply\(chosen\)/);
});
test("Market private panels share an RTL body rail while preserving gated transport",()=>{
 for(const path of ["PlayerMarketPanel","RecruiterMarketPanel","MarketAlertsPanel"]){
  const src=read("components/"+path+".tsx");
  assert.match(src,/contentContainerStyle=\{\{direction,padding:t\.spacing\.md,paddingBottom:t\.spacing\.xxl,gap:t\.spacing\.sm,width:"100%",maxWidth:760,alignSelf:"center"/);
 }
 const status=read("app/player-market.tsx");
 assert.match(status,/!PLAYER_MARKET_NAVIGATION_ACCEPTED\|\|availability==="held"/);
 assert.match(status,/readMarketAccess\(supabase,request.signal\)/);
 assert.match(read("components/PlayerMarketPanel.tsx"),/aria-selected=\{tab===key\}/);
});
