import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("public homepage places Volume 01 outside screen-size-specific wrappers",()=>{
 const route=read("../app/page.tsx"),home=read("../app/HomeClient.tsx");
 assert.match(route,/<HomeClient sessionHint=\{sessionHint\}/);
 assert.match(home,/<HomeDirectoryStats[^>]*\/>\s*<\/div>\s*<Volume01FrontPage \/>/);
 assert.match(home,/return <PublicHome\/>/);
});

test("Volume 01 links only to established entry routes and labels held features as previews",()=>{
 const banner=read("../components/Volume01FrontPage.tsx");
 assert.match(banner,/aria-labelledby="volume01-front-title"/);
 assert.match(banner,/WHAT’S NEW/);
 assert.deepEqual([...banner.matchAll(/href:"([^"]+)"/g)].map(match=>match[1]),["/feed","/directory","/pre-sign"]);
 assert.match(banner,/Season preview:.*HoopStreak check-ins, HoopPoints and HoopPass rewards are planned for Volume 01/);
 assert.doesNotMatch(banner,/app store|google play|download now|available now|earn .*HP|live now/i);
 assert.doesNotMatch(banner,/supabase|fetch\(|process\.env/);
});
