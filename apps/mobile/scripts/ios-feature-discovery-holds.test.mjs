import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as runtime from "react/jsx-runtime";
import {gameSchedulePublished} from "../../../lib/game-schedule/release.ts";
import * as ranking from "../../../lib/directory/search-relevance.ts";

function fixture(){
 const config={account:{user:{id:"pro-hooper",accountType:"player"},features:{canReadHoopFeed:true},hasPaidMembership:true,tier:"premium"},flow:"held",stories:false,language:"en"};
 const platform={OS:"ios"},nav=[];
 const copy=(_language,label)=>label;
 const values={
  "../../../lib/game-schedule/release":{gameSchedulePublished},
  "@expo/vector-icons":{Ionicons:"Icon"},"react-native":{View:"View",Platform:platform,StyleSheet:{hairlineWidth:1}},"react/jsx-runtime":runtime,
  "./AppText":{AppText:"Text"},"./CourtCardPress":{CourtCardPress:"Action"},"../../../lib/directory/search-relevance":ranking,
  "../src/native/useGlobalGroupSearch":{useGlobalGroupSearch:()=>[]},"../src/lib/supabase":{supabase:{}},
  "expo-router":{useRouter:()=>({push:href=>nav.push(href)})},"../src/theme":{useEntryTheme:()=>({})},
  "../src/native/useNativeAccount":{useNativeAccount:()=>({account:config.account})},
  "../src/native/NativeLanguageProvider":{useNativeLanguage:()=>({language:config.language})},
  "../src/native/featureCopy":{nativeFeatureText:copy},"../src/native/discoveryCopy":{discoveryText:copy},
  "../src/native/languageCopy":{nativeDirection:()=>"ltr"},"../src/native/playerProfiles":{canBrowsePlayers:()=>false},
  "../src/native/privateVideoCapture":{privateCaptureAllowed:()=>false},"../src/native/cameraCapture":{nativeCameraEnabled:false},
  "../src/native/highlightExport":{highlightRendererAvailable:()=>false},"../src/native/careerClaims":{},"../src/native/verifiedClubRoster":{},
  "../src/native/nativeReelCatalog":{},"../src/native/arenaSelfCheckIn":{},"../src/native/teamFixtureIntake":{teamFixtureIntakeRole:()=>false},
  "../src/native/arenaClubSetup":{},"../src/native/playerMarketTransport":{nativeMarketAvailability:()=>config.flow},
  "../../../lib/player-market/player-market-release":{marketRole:role=>role==="player"?"player":null,PLAYER_MARKET_NAVIGATION_ACCEPTED:true},
  "../src/native/reelSubmissions":{},"../src/lib/native2/contracts":{NATIVE2_ENABLED:{}},
  "../src/native/photoStories":{get photoStoriesEnabled(){return config.stories;}},
 };
 const exports={};
 const code=ts.transpileModule(readFileSync(new URL("../components/FeatureDiscovery.tsx",import.meta.url),"utf8"),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
 }).outputText;
 vm.runInNewContext(code,{exports,require:id=>values[id],process:{env:{}}});
 const search=query=>flatten(exports.FeatureDiscovery({query}));
 return {config,platform,nav,search};
}
function flatten(node){
 if(Array.isArray(node))return node.flatMap(flatten);
 return node?.props ? [node,...flatten(node.props.children)]:[];
}
const held=nodes=>nodes.find(n=>n.props.testID==="feature-release-hold");
const action=(nodes,label)=>nodes.find(n=>n.type==="Action"&&n.props.accessibilityLabel===label);

test("exact iPhone searches show a release hold without an actionable or upgrade row",()=>{
 const f=fixture();
 for(const query of ["Player Market","HoopReels","Reel submissions","Career Claims","photo stories"]){
  const result=f.search(query);
  assert.ok(held(result),query);
  assert.equal(held(result).props.onPress,undefined);
 }
 assert.equal(action(f.search("Player Market"),"Player Market"),undefined);
 assert.equal(held(f.search("market")),undefined);
 assert.equal(held(f.search("")),undefined);
 f.platform.OS="android";assert.equal(held(f.search("Player Market")),undefined);
 f.platform.OS="ios";f.config.account=null;assert.equal(held(f.search("Player Market")),undefined);
});
test("enabled capabilities keep their guarded routes; roles still hide held features they cannot access",()=>{
 const f=fixture();
 f.config.account.user.accountType="fan";f.config.account.features.canReadHoopFeed=false;
 for(const query of ["Player Market","HoopReels","Career Claims","photo stories"])assert.equal(held(f.search(query)),undefined);
 f.config.account.user.accountType="player";f.config.account.features.canReadHoopFeed=true;f.config.flow="ready";f.config.stories=true;
 for(const label of ["Player Market","HoopStories"]){const result=f.search(label);assert.equal(held(result),undefined);assert.ok(action(result,label), label+":"+JSON.stringify(result.map(n=>[n.type,n.props.accessibilityLabel])));action(result,label).props.onPress();}
 assert.equal(f.nav[0],"/player-market");assert.equal(f.nav[1].pathname,"/feed");assert.equal(f.nav[1].params.stories,"1");
});
