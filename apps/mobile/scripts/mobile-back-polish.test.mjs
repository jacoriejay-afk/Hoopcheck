import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {createBackActionGate} from "../src/native/backActionGate.ts";
import {isStoryEdgeBack} from "../src/native/storyPlayback.ts";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("back taps cannot pop multiple screens during one transition",()=>{
 const gate=createBackActionGate();let pops=0;
 const pop=()=>{pops++;};
 assert.equal(gate.run(pop,1000),true);
 assert.equal(gate.run(pop,1010),false);
 assert.equal(gate.run(pop,1399),false);
 assert.equal(gate.run(pop,1400),true);
 assert.equal(pops,2);
 assert.equal(gate.run(pop,NaN),false);
});

test("a failed back action can be retried immediately",()=>{
 const gate=createBackActionGate();
 assert.throws(()=>gate.run(()=>{throw Error("unavailable");},10));
 assert.equal(gate.run(()=>{},11),true);
});

test("Story edge back requires a deliberate inward swipe in the reading direction",()=>{
 assert.equal(isStoryEdgeBack(12,390,80,12,false),true);
 assert.equal(isStoryEdgeBack(378,390,-80,12,true),true);
 for(const args of [[120,390,80,0,false],[12,390,-80,0,false],[12,390,60,0,false],
  [12,390,80,70,false],[12,390,80,0,true],[400,390,80,0,false],
  [12,0,80,0,false],[NaN,390,80,0,false]])assert.equal(isStoryEdgeBack(...args),false);
});

test("Story dismissal takes priority over changing authors and entry matches the viewer",()=>{
 const viewer=read("../components/HoopStoryViewer.tsx");
 assert.ok(viewer.indexOf("if(isStoryEdgeBack(")<viewer.indexOf("else if(axis===\"horizontal\""));
 const entry=read("../components/PhotoStories.tsx");
 assert.match(entry,/if\(Platform\.OS!=="web"\)return <Modal visible presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent animationType=\{reduced\?"none":"fade"\}/);
 assert.match(entry,/story-native-entry-state" style=\{\{flex:1,backgroundColor:"#090909"/);
 for(const header of ["NativePageHeader","OrangeIdentityHeader"])assert.match(read(`../components/${header}.tsx`),/<NativeBackButton/);
});
