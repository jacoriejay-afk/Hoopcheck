import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("Native Home removes planned release copy from signed-in Home and retains both compact rewards discovery shortcuts",()=>{
 const dashboard=read("../app/dashboard.tsx");
 assert.doesNotMatch(dashboard,/Volume01HomePreview/);
 assert.match(dashboard,/currentAccount&&width>=400&&<Volume01Shortcut/);
 assert.match(dashboard,/currentAccount&&width<400&&<Volume01Shortcut/);
});

test("Native Tip-Off preview does not claim gated tools are available or load any rewards data",()=>{
 const preview=read("../components/Volume01HomePreview.tsx");
 assert.match(preview,/WHAT’S NEW/);
 assert.match(preview,/<Link href="\/account\/rewards" asChild>/);
 assert.match(preview,/accessibilityRole="header">Volume 01 · Tip-Off/);
 assert.match(preview,/Planned rollout: HoopPass rewards, HoopReels and more fan tools/);
 assert.doesNotMatch(preview,/fetch\(|supabase|process\.env|useVolume01|useRouter/);
 assert.doesNotMatch(preview,/app store|google play|download now|available now|earn .*HP|live now/i);
});

test("the native destination shows the season details before rewards open",()=>{
 const route=read("../app/account/rewards.tsx"),screen=read("../components/Volume01Rewards.tsx");
 assert.match(route,/Volume01RewardsScreen/);
 const preview=screen.match(/!volume01NativeEnabled\|\|!account\|\|!state\?<>([\s\S]*?)<\/>:<\>/)?.[1];
 assert.ok(preview);
 for(const field of ["EARNING","MILESTONES","SHOP"]) assert.match(preview,new RegExp(`\\b${field}\\b`));
 assert.doesNotMatch(preview,/action:"(?:checkin|redeem|protect)"/);
 assert.match(preview,/<Volume01MembershipOptions\/>/);
 assert.match(screen,/useVolume01\(\{enabled:volume01NativeEnabled/);
 assert.match(screen,/if\(!ordinary\|\|!active\)return null/);
 assert.match(screen,/router\.push\("\/membership"\)/);
 assert.match(screen,/if\(!nativeRawCapabilityAllowed\("first-party-api"\)\)return null/);
 assert.match(read("../app/account.tsx"), /<Volume01Shortcut /);
});
