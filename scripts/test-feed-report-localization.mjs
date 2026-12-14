import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {feedReportCopy,reportText,reportCategoryText} from "../lib/mobile-copy/feed-report-copy.ts";
import {launchAccountCopy} from "../lib/mobile-copy/launch-account-copy.ts";
test("all 19 languages localize reporting UI and preserve canonical category prefixes",()=>{
 assert.deepEqual(Object.keys(feedReportCopy).sort(),Object.keys(launchAccountCopy).sort());
 for(const [lang,row] of Object.entries(feedReportCopy)){
  assert.deepEqual(Object.keys(row),Object.keys(feedReportCopy.en));
  for(const val of Object.values(row))assert.ok(val.trim());
  assert.equal(reportCategoryText(lang,"Suspected recruitment scam"),row.scam);
  assert.equal(reportCategoryText(lang,"Spam or repeated unwanted contact"),row.spam);
 }
 assert.equal(reportText("constructor","post"),"Report this post");
 for(const path of ["components/HoopFeedReportAction.tsx","apps/mobile/components/FeedReport.tsx"]){
  const source=readFileSync(new URL("../"+path,import.meta.url),"utf8");
  assert.ok(source.includes("reportCategoryText(language,category)"));
  assert.ok(source.includes('category+": "+'));
  assert.ok(source.includes('rt(notice)')||source.includes('rt(message)'));
 }
});
