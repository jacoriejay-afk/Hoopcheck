import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canonicalAnalyticsWebView} from "../lib/analytics/canonical-web-view.ts";
import {aggregateWebActivation} from "../lib/owner/activation-diagnostics.ts";

const id="00000000-0000-4000-8000-000000000001";

test("the web page-view tracker strips identifiers and keeps existing approved research categories",()=>{
 for(const route of ["teams","leagues","womens","players"]){
  assert.equal(canonicalAnalyticsWebView(`/${route}/${id}`),`/${route}`);
  assert.equal(canonicalAnalyticsWebView(`/${route}/`),`/${route}`);
 }
 assert.equal(canonicalAnalyticsWebView("/pre-sign"),"/pre-sign");
 assert.equal(canonicalAnalyticsWebView("/"),"/");
});

test("private routes, secrets, arbitrary paths, links and malformed identifiers never become analytics paths",()=>{
 for(const path of [
  `/messages/${id}`,"/auth/callback","/reset-password","/account","/settings","/admin",
  "/owner-hq/activation","/help/private","/womens/leagues/"+id,"/feed?q=private","/search#private",
  "/players/private-name","https://hoopcheck.online/teams","//teams","/teams//","/players/%2F",
  "/feed\\admin","/teams/ ",
 ])assert.equal(canonicalAnalyticsWebView(path),null,path);
});

test("approved research detail and its normalized root have identical aggregate meaning",()=>{
 const at="2026-12-01T00:00:00Z",seen="2026-12-02T00:00:00Z";
 const profiles=Array.from({length:20},(_,i)=>({id:String(i),created_at:at}));
 const visits=profiles.slice(0,10).map(p=>({user_id:p.id,created_at:seen,path:`/teams/${id}`}));
 assert.deepEqual(aggregateWebActivation(profiles,visits),{profiles:20,observed:10});
 assert.deepEqual(aggregateWebActivation(profiles,visits.map(v=>({...v,path:canonicalAnalyticsWebView(v.path)}))),{profiles:20,observed:10});
});

test("tracker does not write the original pathname, and leaves last-seen separate",()=>{
 const tracker=readFileSync(new URL("../components/AnalyticsTracker.tsx",import.meta.url),"utf8");
 assert.match(tracker,/const route=canonicalAnalyticsWebView\(pathname\)/);
 assert.match(tracker,/rpc\("touch_last_seen"\)/);
 assert.match(tracker,/if\(!active\|\|!route\)return;\s*await supabase.from\("analytics_events"\).insert\([^\n]*path:route/);
 assert.doesNotMatch(tracker,/path:pathname/);
});
