import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {discoveryText} from "../src/native/discoveryCopy.ts";
test("feature directory localizes non-brand labels in every supported language",()=>{
 const labels=["Community","Creator Studio","My Reel submissions","Basketball tools","Arena Check-in","Travel Mode","Watchlist","Career","Private career history","Career Passport","Pre-Sign Check","Find a team to review","Workspaces","Arena club setup","Security","Privacy Center","Support"];
 const languages=["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"];
 for(const lang of languages)for(const label of labels)assert.ok(discoveryText(lang,label)?.trim(),lang+":"+label);
 assert.equal(discoveryText("ar","Security"),"الأمان");
 assert.equal(discoveryText("az","Community"),"İcma");
 assert.equal(discoveryText("fr","HoopChat"),undefined);
 const source=readFileSync(new URL("../components/FeatureDiscovery.tsx",import.meta.url),"utf8");
 assert.match(source,/nativeDirection\(language\)/);
 assert.match(source,/discoveryText\(language,label\)\?\?nativeFeatureText/);
});
