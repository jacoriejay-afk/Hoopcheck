import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import {act,create} from "react-test-renderer";
import {createFeedEntryBudget,MAX_INITIAL_FEED_ENTRANCES} from "../src/motion/feedEntryBudget.ts";
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const source=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const require=createRequire(import.meta.url);

test("only the first visible cohort is offered and each row can claim once",()=>{
 const motion=createFeedEntryBudget();
 motion.arm("owner/regular");
 assert.deepEqual(motion.offer("owner/regular",[],100),[]);
 assert.equal(MAX_INITIAL_FEED_ENTRANCES,3);
 assert.deepEqual(motion.offer("owner/regular",["a","a","b","c","d"],100),["a","b","c"]);
 assert.equal(motion.claim("owner/regular","d",110),false);
 assert.equal(motion.claim("owner/regular","a",110),true);
 assert.equal(motion.claim("owner/regular","a",111),false);
 assert.deepEqual(motion.offer("owner/regular",["d"],112),[]);
 assert.equal(motion.claim("owner/regular","b",400),false);
 motion.arm("owner/filter");
 motion.arm("owner/regular");
 assert.equal(motion.claim("owner/regular","c",121),false);
 assert.deepEqual(motion.offer("owner/regular",["e"],120),[]);
});
test("closing before a viewability event permanently suppresses entry",()=>{
 const motion=createFeedEntryBudget();
 motion.arm("owner/regular");motion.close();motion.arm("owner/regular");
 assert.deepEqual(motion.offer("owner/regular",["a"],100),[]);
 assert.equal(motion.claim("owner/regular","a",101),false);
});
test("recycled measurement and Reduce Motion never transform content or change opacity or layout",async()=>{
 let reduced=false,animations=0,claims=0;
 const offsets=[];
 const file=source("../components/FeedEntryMotion.tsx");
 const exports={};
 const stub={
  "react-native-reanimated":{__esModule:true,default:{View:"AnimatedView"},cancelAnimation(){},
   useSharedValue(value){return React.useRef({value,get(){return this.value;},set(next){this.value=next;offsets.push(next);}}).current;},
   useAnimatedStyle(effect){return effect();},withTiming(value){animations++;return value;}},
  "../src/motion/Provider":{useMotionSetting:()=>reduced},
  "../src/motion/config":{motion:{timing:{duration:160},menuReveal:140}},
 };
 const code=ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(code,{exports,require:id=>stub[id]||require(id)});
 const budget=createFeedEntryBudget();budget.arm("scope");budget.offer("scope",["a","b"],100);
 const claim=(scope,id)=>{claims++;return budget.claim(scope,id,101);};
 const view=(rowId,ready)=>React.createElement(exports.FeedEntryMotion,{scope:"scope",rowId,ready,claim},React.createElement("Media"));
 let tree;
 await act(async()=>{tree=create(view("a",false));});
 assert.equal(claims,0);
 await act(async()=>tree.update(view("a",true)));
 assert.equal(animations,1);
 assert.ok(offsets.includes(4));
 await act(async()=>tree.update(view("outside",false)));
 await act(async()=>tree.update(view("a",true)));
 assert.equal(animations,1,"recycled id cannot replay");
 reduced=true;
 await act(async()=>tree.update(view("b",true)));
 assert.equal(animations,1);
 assert.equal(offsets.at(-1),0);
 assert.doesNotMatch(file,/opacity|height|layout=|entering=/);
 const feed=source("../app/feed.tsx");
 assert.match(feed,/const cell=target==="Cell",inView=/);
 assert.match(feed,/ready=\{inView&&regularEntryMode&&!reduced/);
 assert.match(feed,/const armLookahead=\(\)=>\{\s*stopEntry\(\);/);
 assert.match(feed,/!focused\|\|!canRead\|\|enteredRegularScope\.current!==scope/);
 await act(async()=>tree.unmount());
});
