import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("discovery keeps eligibility and adds compact feature icons",()=>{const s=read("../components/FeatureDiscovery.tsx");assert.match(s,/item.eligible!==false&&item.available/);assert.match(s,/featureIcons\[item.title\]/);});
test("Home uses verified paid status and native stack applies status contrast",()=>{assert.match(read("../app/dashboard.tsx"),/tier:currentAccount.hasPaidMembership\?currentAccount.tier:"free"/);assert.match(read("../app/_layout.tsx"),/statusBarStyle: nativeStatusBarStyle\(pathname,theme.dark\)/);});
