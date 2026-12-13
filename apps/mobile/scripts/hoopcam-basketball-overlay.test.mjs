import test from "node:test";
import assert from "node:assert/strict";
import {formatHoopCamScore,formatHoopCamStats,validateHoopCamEdit} from "../src/native/hoopCamEdit.ts";
test("scoreboard formats bounded manual scores and period",()=>{
 assert.equal(formatHoopCamScore(" HC ","opp","82","78","FINAL"),"HC 82 - 78 OPP | FINAL");
 for(const args of [["","A","1","2",""],["A","B","-1","2",""],["A","B","1000","2",""],["A","B","1","2","Q5"]])assert.throws(()=>formatHoopCamScore(...args));
 const caption=formatHoopCamScore("ABCDE","FGHIJ","999","999","FINAL");
 assert.ok(caption.length<=40);assert.equal(validateHoopCamEdit({preset:"scoreboard",caption}).caption,caption);
});
test("player stats support optional values and remain within caption bounds",()=>{
 assert.equal(formatHoopCamStats("24","8","5","","0"),"24 PTS 8 REB 5 AST 0 BLK");
 const caption=formatHoopCamStats("999","999","999","999","999");
 assert.ok(caption.length<=40);assert.equal(validateHoopCamEdit({preset:"stats",caption}).caption,caption);
 assert.throws(()=>formatHoopCamStats("","","","",""));assert.throws(()=>formatHoopCamStats("2.5","","","",""));
});
