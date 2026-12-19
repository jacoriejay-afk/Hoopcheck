import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { nativeLanguageCopy } from "../src/native/languageCopy.ts";
import { welcomeBasketballLabel, welcomeEditorialLayout, welcomeGlass } from "../src/native/welcomeGlass.ts";
const contrast = (a,b) => {
  const luminance = hex => [1,3,5].reduce((sum, start, i) => {
    const n = parseInt(hex.slice(start,start+2),16)/255;
    return sum + [.2126,.7152,.0722][i]*(n <= .04045 ? n / 12.92 : ((n+.055)/1.055)**2.4);
  }, 0);
  const [min,max]=[luminance(a),luminance(b)].sort((x,y)=>x-y);
  return (max+.05)/(min+.05);
};
test("both Welcome palettes meet contrast for hero and editorial line, including opaque glass", () => {
  for(const [palette,opaque] of [[welcomeGlass.light,"#FFFFFF"],[welcomeGlass.dark,"#09090B"]]){
    for(const ink of [palette.ink,palette.label]){
      assert.ok(contrast(ink,palette.background)>=4.5);
      assert.ok(contrast(ink,opaque)>=4.5);
    }
  }
  assert.notEqual(welcomeGlass.light.ink,welcomeGlass.dark.ink);
});
test("eyebrow is available in all 19 languages and large type owns the full column",()=>{
  for(const language of Object.keys(nativeLanguageCopy)){
    assert.ok(welcomeBasketballLabel(language).length>3);
    if(language!=="en")assert.notEqual(welcomeBasketballLabel(language),welcomeBasketballLabel("en"));
  }
  assert.equal(welcomeEditorialLayout(320,1).showCourt,true);
  assert.equal(welcomeEditorialLayout(320,1.3).showCourt,false);
  assert.equal(welcomeEditorialLayout(600,1.7).showCourt,false);
  assert.equal(welcomeEditorialLayout(600,1).roomy,true);
});
test("guest heading uses approved type, original artwork and no member route/action",()=>{
  const source=readFileSync(new URL("../components/HomeWelcomeBanner.tsx",import.meta.url),"utf8");
  const guest=source.slice(source.indexOf("if (!member && !pending)"),source.indexOf('\n  const profileLabel ='));
  assert.ok(guest.length>0);
  assert.match(guest,/<BrandHeading size="hero"/);
  assert.match(guest,/editorial\("label",label\)/);
  assert.match(guest,/<Image accessible=\{false\} source=\{mark\}/);
  assert.match(guest,/accessibilityElementsHidden importantForAccessibility="no-hide-descendants"/);
  assert.doesNotMatch(guest,/router\.push|member\.tier/);
});

test("member Home keeps original artwork and surfaces the same signed-in shortcuts before stories",()=>{
  const banner=readFileSync(new URL("../components/HomeWelcomeBanner.tsx",import.meta.url),"utf8");
  const dashboard=readFileSync(new URL("../app/dashboard.tsx",import.meta.url),"utf8");
  const court=readFileSync(new URL("../components/HomeCourtside.tsx",import.meta.url),"utf8");
  assert.match(banner,/require\("\.\.\/assets\/appearance\/hoopcheck-wordmark\.png"\)/);
  assert.match(banner,/require\("\.\.\/assets\/hoopcheck-mark\.png"\)/);
  assert.match(dashboard,/<HomeSocialShortcuts \/>/);
  assert.doesNotMatch(dashboard,/currentAccount \? <HomeSocialShortcuts/);
  assert.ok(dashboard.indexOf("<HomeSocialShortcuts") < dashboard.indexOf("<HomeCourtside refreshVersion"));
  assert.ok(dashboard.indexOf("<HomeSocialShortcuts") < dashboard.indexOf("<HoopStoriesRail"));
  assert.match(court,/label: "HoopFeed"[^}]+href: "\/feed"/);
  assert.match(court,/label: "HoopReels"[^}]+href: "\/reels"/);
  assert.match(court,/width < 345 \|\| fontScale > 1.25/);
});
