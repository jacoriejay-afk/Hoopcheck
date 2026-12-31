import assert from "node:assert/strict";
import {test} from "node:test";
import {nextDockTravel} from "../src/native/dockScrollPolicy.ts";
import {mainDockSelection} from "../src/native/mainDock.ts";

test("dock minimizes on downward travel and expands on upward travel or at the top",()=>{
 let travel={last:0,distance:0};
 function scroll(y){const result=nextDockTravel(travel,y);travel=result.travel;return result.compact;}
 assert.equal(scroll(12),0);
 assert.equal(scroll(25),1);
 assert.equal(scroll(23),0);
 assert.equal(scroll(55),1);
 assert.equal(scroll(49),null);
 assert.equal(scroll(40),0);
 assert.equal(scroll(-8),0);
 const before=travel;
 assert.equal(scroll(NaN),null);
 assert.deepEqual(travel,before);
});
test("alerts do not select the chat dock tab",()=>{
 assert.equal(mainDockSelection("/messages"),"messages");
 assert.equal(mainDockSelection("/messages/thread"),"messages");
 assert.equal(mainDockSelection("/notifications"),null);
});
