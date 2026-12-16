import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkedMarketRelease } from "./player-market-release-preflight.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
test("the checked-in Player Market gates and exact rehearsal artifacts are reported separately",()=>{
 const report = checkedMarketRelease();
 assert.equal(report.status,"HOLD");
 assert.equal(report.sourceGates.native,false);
 assert.equal(report.sourceGates.web,true);
 assert.equal(report.sourceGates.navigation,true);
 assert.equal(report.sourceGates.serverEnvironment,"Not checked");
 assert.equal(report.sourceGates.webEnvironment,"Not checked");
 assert.equal(report.integrity.length,3);
});
test("preflight fails closed on changed artifacts or unrecognizable gates and never announces activation",()=>{
 assert.throws(()=>checkedMarketRelease(path=>path.includes("roundtrip") ? Buffer.concat([read(path),Buffer.from("\n")]) : read(path)),/Reviewed file changed/);
 assert.throws(()=>checkedMarketRelease(path=>path.includes("web-transport") ? "" : read(path)),/Cannot attest/);
 const enabled = checkedMarketRelease(path=>/transport/i.test(path) ? String(read(path)).replace("MARKET_CLIENT_ACCEPTED:boolean=false","MARKET_CLIENT_ACCEPTED:boolean=true") : read(path));
 assert.equal(enabled.sourceGates.web,true);
 assert.equal(enabled.sourceGates.native,true);
 assert.equal(enabled.status,"HOLD");
});
