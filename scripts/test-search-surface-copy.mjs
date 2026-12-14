import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {searchSurfaceCopy,searchSurfaceText} from "../lib/mobile-copy/search-surface-copy.ts";

test("search surfaces use complete 19-language UI labels and preserve literal user queries",()=>{
 assert.deepEqual(Object.keys(searchSurfaceCopy).sort(),"en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ").sort());
 const query="FC $& יونيון 🏀";
 for(const [locale,row] of Object.entries(searchSurfaceCopy)){
  assert.equal(row.length,18);
  assert.ok(row.every(v=>typeof v==="string"&&v.trim().length>0));
  assert.equal(searchSurfaceText(locale,"remove",query).includes((locale==="ar"||locale==="he")?"\u2068"+query+"\u2069":query),true);
  assert.ok(searchSurfaceText(locale,"page","٣").includes("٣"));
 }
 assert.equal(searchSurfaceText("unsupported","offline"),searchSurfaceText("en","offline"));
 for (const file of ["app/search/page.tsx","components/SearchHistory.tsx","apps/mobile/app/search.tsx","apps/mobile/components/RecentSearches.tsx"]){
  assert.match(readFileSync(new URL("../"+file,import.meta.url),"utf8"),/searchSurfaceText/);
 }
});
