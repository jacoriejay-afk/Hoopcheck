import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {settingsSectionTitle} from "../../../lib/mobile-copy/settings-section-copy.ts";
const source=readFileSync(new URL("../app/settings.tsx",import.meta.url),"utf8");
const group=(key)=>source.split('group(settingsSectionTitle(language,"'+key+'")')[1]?.split('group(settingsSectionTitle')[0]??"";
test("four localized groups organize the existing rows without new destinations",()=>{
 assert.deepEqual([...source.matchAll(/group\(settingsSectionTitle\(language,"(\w+)"/g)].map(match=>match[1]),["account","notifications","privacy","about"]);
 assert.match(group("account"),/router\.push\("\/account\/edit"\)/);
 for(const name of ["TipOffModePicker","GlassAppearancePicker","AlternateIcons","BottomBarSetting","AccountLanguageSetting","MembershipPreview"])assert.match(group("account"),new RegExp("<"+name));
 assert.match(group("account"),/preferences\.haptics/);
 assert.match(group("notifications"),/router\.push\("\/notifications"\)/);
 assert.match(group("privacy"),/EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED==="true"[^\n]+"\/account\/delete"/);
 assert.match(group("privacy"),/<BlockedAccounts \/>/);
 assert.match(group("privacy"),/preferences\.appLock/);
 assert.match(group("privacy"),/clearCachedDirectoryData/);
 assert.match(group("about"),/router\.push\("\/account\/support"\)/);
 assert.match(group("about"),/router\.push\("\/about"\)/);
});
test("shared headings are available for the app locale matrix and fall back safely",()=>{
 const keys=["account","notifications","privacy","about"];
 const locales="en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ");
 assert.deepEqual(keys.map(key=>settingsSectionTitle("en",key)),["Account","Notifications","Privacy","About"]);
 for(const lang of locales)for(const key of keys)assert.ok(settingsSectionTitle(lang,key));
 assert.equal(settingsSectionTitle("ar","notifications"),"الإشعارات");
 assert.equal(settingsSectionTitle("unknown","privacy"),"Privacy");
});
