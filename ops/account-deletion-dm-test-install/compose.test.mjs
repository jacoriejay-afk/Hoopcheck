import test from "node:test";
import assert from "node:assert/strict";
import {compose} from "./compose.mjs";

test("Test packet is rollback-only unless explicitly acknowledged",()=>{
 const rollback=compose();
 assert.match(rollback,/Exact Test cluster required/);
 assert.match(rollback,/Test transaction still open/);
 assert.match(rollback,/Test installation postcondition held/);
 assert.match(rollback,/ROLLBACK;\s*$/);
 assert.doesNotMatch(rollback,/\bCOMMIT;/);
 assert.throws(()=>compose({install:true}),/acknowledgment required/);
 assert.throws(()=>compose({install:true,approval:"wrong"}),/acknowledgment required/);
 const install=compose({install:true,approval:"oibsppyngtbfaitlxlvl:d5fa9b9240d922aaee42caf8e991b7dc354bc485"});
 assert.equal(install.replace(/COMMIT;\s*$/,"ROLLBACK;\n"),rollback);
});
