import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const source=readFileSync(new URL("../components/HomeCourtside.tsx",import.meta.url),"utf8");
const banner=readFileSync(new URL("../components/HomeWelcomeBanner.tsx",import.meta.url),"utf8");
test("signed-in Home restores a compact identity card without a giant promotional hero",()=>{
 const member=banner.slice(banner.indexOf('const greeting = nativeText(language,"welcomeBack")'));
 assert.match(member,/minHeight=24\+Math.ceil\(84\*scale\)/);
 assert.match(member,/<TipOffPanel testID="home-welcome-banner"/);
 assert.doesNotMatch(member,/size="hero"|guest-welcome-glass/);
});
test("Home keeps the Brief, real Feed preview and My Teams in order",()=>{
 const page=source.slice(source.indexOf('return <View style={{gap:12,marginBottom:8}}>'));
 assert.ok(page.indexOf('title="The Brief"')<page.indexOf('testID="home-feed-preview"'));
 assert.ok(page.indexOf('testID="home-feed-preview"')<page.indexOf('{teamsRail}'));
 assert.match(page,/data\.posts\.map\(post/);
 assert.match(page,/cta=\{feedAccess\?"Open HoopFeed":undefined\}/);
 assert.match(page,/gameSchedulePublished\&\&/);
});
test("empty and blocked cards explain status without manufacturing data",()=>{
 assert.match(source,/title="No upcoming fixtures"/);
 assert.match(source,/title="No community posts yet"/);
 assert.match(source,/accessibilityLabel="Find teams"/);
 assert.match(source,/backgroundColor:theme.surface/);
});
