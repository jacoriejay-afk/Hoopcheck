import assert from "node:assert/strict";
import { test } from "node:test";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as runtime from "react/jsx-runtime";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("iOS teams get a native open and share menu; players cannot load or export a profile in the peek",()=>{
 const link=Object.assign(()=>null,{Trigger:"NativeTrigger",Preview:"NativePreview",Menu:"NativeMenu",MenuAction:"NativeAction"});
 const platform={OS:"ios"}, calls=[];
 const modules={
  "react/jsx-runtime":runtime,
  "expo-router":{Link:link},
  "react-native":{Platform:platform,Pressable:"TriggerButton",View:"View"},
  "./AppText":{AppText:"Text"},
  "./CourtCardPress":{CourtCardPress:"FallbackCard"},
  "../src/native/haptics":{useHaptics:()=>kind=>calls.push(kind)},
  "../src/theme":{useEntryTheme:()=>({})},
 };
 const exports={};
 const code=ts.transpileModule(read("../components/DirectoryContextLink.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(code,{exports,require:id=>modules[id]});
 const render=props=>exports.DirectoryContextLink({
  href:"/teams/club-id",label:"Club Insider",openLabel:"Open",detailsLabel:"Details",
  canUseNativeMenu:true,onOpen:()=>calls.push("open"),onAccessibleDetails:()=>calls.push("details"),children:"Club Insider",...props,
 });
 const prefetch=()=>calls.push("prefetch");
 const team=render({onPressIn:prefetch,publicPreview:{title:"Club Insider",detail:"Public league"},share:{label:"Share",run:()=>calls.push("share")}});
 assert.equal(team.type,link);
 assert.equal(team.props.push,true);
 const [trigger,preview,menu]=team.props.children;
 assert.equal(trigger.type,link.Trigger);
 assert.equal(trigger.props.children.props.onLongPress,undefined);
 trigger.props.children.props.onPressIn();
 assert.deepEqual(calls.splice(0),["prefetch"]);
 assert.equal(preview.type,link.Preview);
 assert.equal(preview.props.children.props.children[1].props.children,"Public league");
 const [open,share]=menu.props.children;
 assert.equal(menu.type,link.Menu);
 assert.equal(open.type,link.MenuAction);
 open.props.onPress();share.props.onPress();
 assert.deepEqual(calls,["tab","open","share"]);
 const player=render({href:"/players/profile-id",label:"Pro Hooper"});
 assert.equal(player.props.children[1],null);
 assert.equal(player.props.children[2].props.children.length,1);
 assert.equal(render({canUseNativeMenu:false}).type,"FallbackCard");
 platform.OS="android";
 const fallback=render({onPressIn:prefetch});
 assert.equal(fallback.type,"FallbackCard");
 fallback.props.onPressIn();
 assert.equal(calls.at(-1),"prefetch");
 fallback.props.onLongPress();
 fallback.props.onAccessibilityAction({nativeEvent:{actionName:"directory-details"}});
 assert.deepEqual(calls.slice(-2),["details","details"]);
});

test("the player directory retains its existing access gate and never supplies a share action or preview route",()=>{
 const players=read("../app/players.tsx"), teams=read("../components/TeamDirectoryScreen.tsx");
 assert.match(players,/<PlayerAccess>/);
 assert.match(players,/<DirectoryContextLink href=\{`\/players\/\$\{item.id\}`\}/);
 assert.match(players,/keyExtractor=\{item => item.id\}/);
 assert.match(players,/target==="Cell"&&!offline&&!loading&&!error/);
 assert.doesNotMatch(players,/publicPreview=|share=|write.?review/i);
 assert.match(teams,/publicPreview=\{\{title:item.name,detail:/);
 assert.match(teams,/publicDirectoryShare\(women\?"womens":"teams",team.id,team.name\)/);
});
