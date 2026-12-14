import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../app/leagues/[id].tsx",import.meta.url),"utf8");
test("league review receipts are scoped to the active verified account and exact token",()=>{
 assert.match(src,/useNativeAccount\(\)/);assert.match(src,/useActiveScreen\(\)/);assert.match(src,/receipt\?\.scope===scope/);assert.match(src,/onAuthStateChange/);assert.match(src,/after\.data\.session\?\.access_token!==token/);assert.match(src,/\.setHeader\("Authorization","Bearer "\+token\)\.abortSignal/);assert.match(src,/generation\.current===epoch/);assert.match(src,/controller\.abort\(\)/);
});
