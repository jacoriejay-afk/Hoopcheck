import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import ts from "typescript";
const source=await readFile(new URL("../lib/player-market/market-presentation.ts",import.meta.url),"utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {marketHeadline}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"));

test("market copy describes existing workflows rather than implying access",()=>{
  assert.equal(marketHeadline(true,false).lane,"PLAYER WORKSPACE");
  assert.match(marketHeadline(true,false).detail,/track applications/);
  assert.equal(marketHeadline(false,true).lane,"RECRUITING WORKSPACE");
  assert.match(marketHeadline(false,true).detail,/Scout available talent/);
  assert.equal(marketHeadline(false,false).lane,"BASKETBALL RECRUITMENT");
});

test("website and native keep account-controlled panels and market filters",async()=>{
  for (const path of ["components/PlayerMarketPanel.tsx","apps/mobile/components/PlayerMarketPanel.tsx"]){
    const text=await readFile(new URL("../"+path,import.meta.url),"utf8");
    assert.match(text,/marketHeadline\(canPlay,canRecruit\)/);
    assert.match(text,/setPosition\(/);
    assert.match(text,/setRegion\(/);
    assert.match(text,/shareConsent:true/);
    assert.match(text,/canRecruit&&/);
  }
});
