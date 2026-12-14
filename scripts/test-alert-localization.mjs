import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {alertCopy,localizedAlerts,alertDirection,alertCategory,loadedAlertLabel} from "../lib/alerts/localized-copy.ts";
import {ALERT_FILTERS} from "../lib/alerts/list.ts";
import {launchAccountCopy} from "../lib/mobile-copy/launch-account-copy.ts";
test("all 19 languages cover canonical alert filter IDs and empty states",()=>{
 assert.deepEqual(Object.keys(alertCopy).sort(),Object.keys(launchAccountCopy).sort());
 for(const [lang,row] of Object.entries(alertCopy)){
  assert.deepEqual(Object.keys(row),Object.keys(alertCopy.en));
  for(const [id] of ALERT_FILTERS)assert.ok(localizedAlerts(lang)[id].trim());
  for(const value of Object.values(row))assert.ok(value.trim());
 }
 assert.equal(localizedAlerts("constructor"),alertCopy.en);
 assert.equal(alertDirection("ar"),"rtl");assert.equal(alertDirection("he"),"rtl");assert.equal(alertDirection("en"),"ltr");
});
test("localized alerts retain filter IDs and original content",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const web=read("app/notifications/page.tsx"),native=read("apps/mobile/app/notifications.tsx");
 assert.ok(web.includes("setFilter(key)")&&native.includes("setFilter(value)"));
 assert.ok(web.includes('{n.title}')&&web.includes('{n.body}')&&native.includes('{item.title}')&&native.includes('{item.body}'));
 assert.ok(web.includes("dir={alertDirection(language)}")&&native.includes("accessibilityLabel={tabText(tab.id)}"));
});

test("known categories and loaded-result summaries translate without changing the original row",()=>{
 const row=Object.freeze({target_type:"group_invite",notification_type:"group_invitation",title:"Nombre @تجربة",body:"Original user text",read_at:null});
 assert.equal(alertCategory("es",row.notification_type,row.target_type),"Solicitudes");
 assert.equal(alertCategory("ar","trust_score","team"),localizedAlerts("ar").trust);
 assert.equal(alertCategory("constructor","unexpected","unknown"),"Activity");
 assert.equal(row.title,"Nombre @تجربة");assert.equal(row.body,"Original user text");
 for(const locale of Object.keys(alertCopy))assert.ok(loadedAlertLabel(locale).length);
 assert.notEqual(loadedAlertLabel("he"),loadedAlertLabel("en"));
});
