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

test("score and stat fields accept localized number-pad digits but retain renderer-safe text and integer bounds",()=>{
 assert.equal(formatHoopCamScore("HC","OPP","٨٢","۷۸","FINAL"),"HC 82 - 78 OPP | FINAL");
 assert.equal(formatHoopCamStats("٢٤","۸","５","","٠"),"24 PTS 8 REB 5 AST 0 BLK");
 for(const invalid of ["١٬٠","٢٫٥","−٢","١٠٠٠","2e1","0x8","１２.３"]){
  assert.throws(()=>formatHoopCamScore("HC","OPP",invalid,"20",""));
  assert.throws(()=>formatHoopCamStats(invalid,"","","",""));
 }
});
