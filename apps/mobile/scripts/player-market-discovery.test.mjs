import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import {marketRole} from "../../../lib/player-market/player-market-release.ts";

const read=(path)=>readFileSync(new URL(path,import.meta.url),"utf8");
test("eligible roles see the Home and Explore Player Market shortcut without a tier gate",()=>{
 for(const role of ["player","coach","agent","scout","manager"])assert.ok(marketRole(role));
 for(const role of ["fan","club_admin","admin",undefined])assert.equal(marketRole(role),null);
 assert.match(read("../app/dashboard.tsx"),/<PlayerMarketShortcut accountType=\{currentAccount\?\.user\.accountType\} surface="home"/);
 assert.match(read("../app/search.tsx"),/<PlayerMarketShortcut accountType=\{account\?\.user\.accountType\} surface="explore"/);
 assert.match(read("../app/search.tsx"),/hidePlayerMarket=\{showMarketShortcut\}/);
 const shortcut=read("../components/PlayerMarketShortcut.tsx");
 assert.match(shortcut,/if \(!PLAYER_MARKET_NAVIGATION_ACCEPTED \|\| !marketRole\(accountType\)\) return null/);
 assert.match(shortcut,/router\.push\("\/player-market"\)/);
 assert.doesNotMatch(shortcut,/hasPaidMembership|router\.push\("\/membership"\)|fetch\(/);
});
test("a held native release does not offer an upgrade; accepted routes still verify account and tier",()=>{
 const screen=read("../app/player-market.tsx");
 assert.match(screen,/availability==="held"[\s\S]+?Player Market is not available yet[\s\S]+?return <MarketAccount/);
 assert.match(screen,/readMarketAccess\(supabase,request\.signal\)/);
 assert.match(screen,/access\.kind==="premium-required"\)return <MarketStatus[\s\S]*?premium\/>/);
 assert.match(screen,/account\.role==="recruiter"/);
});
