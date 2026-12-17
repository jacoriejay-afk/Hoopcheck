import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const web=readFileSync(new URL("../../../app/search/page.tsx",import.meta.url),"utf8");
test("web search independently queries active women's leagues and renders canonical detail links",()=>{
 assert.match(web,/from\("womens_leagues"\)\.select\("id, name, country, level, logo_url"\)\s*\.eq\("active", true\)/);
 assert.match(web,/womensLeagueResult/);
 assert.match(web,/href=\{\x60\/womens\/leagues\/\$\{league\.id\}\x60\}/);
 assert.match(web,/from\("leagues"\)[\s\S]*?\.eq\("active", true\)\.eq\("basketball_type", "mens"\)/);
});
test("web results bind query, account, filters and pagination to the settled scope",()=>{
 assert.match(web,/JSON.stringify\(\[userId, currentRole\?\.accountType, query, countryFilter, verifiedOnly, typeFilter, page\]\)/);
 assert.match(web,/settledScope === resultScope/);
 assert.match(web,/if \(!active \|\| signal\.aborted\) return/);
 assert.match(web,/usernameResult\.error \? null/);
 assert.match(web,/!verifiedOnly \|\| x\.player_verified === true/);
 assert.match(web,/controller\.abort\(\)/);
});
