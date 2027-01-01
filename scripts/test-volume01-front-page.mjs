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
 assert.match(banner,/<Link href="\/rewards"[^>]*>\s*<h2 id="volume01-front-title">/);
 assert.deepEqual([...banner.matchAll(/href:"([^"]+)"/g)].map(match=>match[1]),["/feed","/directory","/pre-sign"]);
 assert.match(banner,/Season preview:.*HoopStreak check-ins, HoopPoints and HoopPass rewards are planned for Volume 01/);
 assert.doesNotMatch(banner,/app store|google play|download now|available now|earn .*HP|live now/i);
 assert.doesNotMatch(banner,/supabase|fetch\(|process\.env/);
 assert.match(banner,/<Link href="\/membership"/);
});

test("the season overview opens while the rewards rollout is held",()=>{
 const page=read("../app/rewards/page.tsx"),screen=read("../components/Volume01Rewards.tsx");
 assert.match(page,/<Volume01WebScreen\/>/);
 assert.match(screen,/!volume01WebEnabled\|\|!owner\|\|!state\?<Volume01SeasonPreview>/);
 const preview=screen.slice(screen.indexOf("function Volume01SeasonPreview"),screen.indexOf("export function Volume01WebScreen"));
 for(const field of ["EARNING","MILESTONES","SHOP"]) assert.match(preview,new RegExp(`\\b${field}\\b`));
 assert.doesNotMatch(preview,/<button|rewardsRequest/);
 assert.match(preview,/<Volume01MembershipOptions\/>/);
 assert.match(screen,/<Link href="\/membership"/);
 assert.match(screen,/if\(!showPreview&&\(!volume01WebEnabled\|\|viewer!==owner\)\)return null/);
 assert.match(read("../app/dashboard/page.tsx"), /<Volume01WebShortcut owner=\{authenticatedUserId\} showPreview\/>/);
 assert.doesNotMatch(read("../app/profile/page.tsx"), /<Volume01WebShortcut[^>]*showPreview/);
 const offer=read("../lib/rewards/volume01-membership-copy.ts");
 assert.match(offer,/No separate Volume 01 purchase/);
 assert.match(offer,/Season rewards have separate availability/);
});
