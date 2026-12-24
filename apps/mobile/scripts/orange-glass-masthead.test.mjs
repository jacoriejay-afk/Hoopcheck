import {mainDockDestinations,mainDockRoutes} from "../src/native/mainDock.ts";
import {courtChrome,courtChromeOpacity} from "../src/native/courtChrome.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url),"utf8");
test("Approved Design 10 uses the authentic animated brand, orange masthead and legible controls",()=>{
  const home=read("../app/dashboard.tsx"), feed=read("../app/feed.tsx"), header=read("../components/OrangeIdentityHeader.tsx");
  assert.match(home,/<HomeBrandLockup size=\{width<360\?28:width<400\?34:37\} \/>/);
  assert.match(feed,/<OrangeIdentityHeader\/>/);
  assert.match(header,/<BrandLockup size=\{markSize\} ink=\{theme.chrome.ink\} animated \/>/);
  assert.match(header,/header: "#F54B0B"/);
  // The owner-approved social feed uses neutral theme surfaces, while the
  // shared orange masthead and its contrast contract remain unchanged.
  assert.match(feed,/accessibilityRole="tablist"[^\n]*borderBottomWidth:StyleSheet.hairlineWidth/);
  assert.match(feed,/borderBottomColor:selected\?theme\.accent:"transparent"/);
  assert.match(feed,/color:selected\?theme\.accentText:theme\.muted/);
  function luminance(color){return [0,2,4].reduce((l,start,index)=>{const val=parseInt(color.slice(start,start+2),16)/255;return l+[.2126,.7152,.0722][index]*(val<=.04045?val/12.92:((val+.055)/1.055)**2.4);},0);}
  const bar=header.match(/header: "#([A-F0-9]{6})"/)[1], sub=header.match(/subnav: "#([A-F0-9]{6})"/)[1], control=header.match(/controlBackground: "#([A-F0-9]{6})"/)[1];
  assert.ok(1.05/(luminance(bar)+.05)>=3,"Header icons must meet non-text contrast");
  for(const color of [sub,control])assert.ok(1.05/(luminance(color)+.05)>=4.5,"Small text and controls must remain legible");
});
test("Alerts stay in the header, Messages in the dock, camera gated and all Feed tabs remain",()=>{
 const feed=read("../app/feed.tsx"),header=read("../components/OrangeIdentityHeader.tsx"),tab=read("../components/TabBar.tsx");
 assert.match(header,/<AlertBell ink=\{theme.chrome.ink\} \/>/);
 assert.equal(mainDockDestinations.find(item => item.id === "messages")?.label,"HoopChat");
 assert.equal(mainDockRoutes.messages,"/messages");
 assert.ok(mainDockDestinations.every(item => !/alert|notification/i.test(item.label)));
 assert.match(tab,/visibleMainDock\(dockLayout\)\.filter/);
 assert.match(tab,/privateCaptureAllowed\("highlight"/);
 assert.match(feed,/nativeCuratedReelsEnabled/); assert.doesNotMatch(feed,/accessibilityLabel="Open messages"/);
 // Defect 16 one-door rule: the feed carries no camera door — the gated
 // HoopCam entry is the dock centre button asserted above (TabBar).
 assert.doesNotMatch(feed,/privateCaptureAllowed\("highlight"/);
});

test("Shared Orange Glass chrome and owner-selected navigation use one material",()=>{
 const home=read("../app/dashboard.tsx"),header=read("../components/OrangeIdentityHeader.tsx"),dock=read("../components/TabBar.tsx"),glass=read("../components/GlassSurface.tsx");
 assert.match(home,/<GlassSurface navigation branded fixedBackdrop clearChrome court=/);
 assert.match(header,/<GlassSurface navigation branded fixedBackdrop clearChrome/);
 assert.match(dock,/<GlassSurface navigation branded fixedBackdrop clearChrome testID="court-bottom-chrome"/);
 assert.match(glass,/courtColors/);
 assert.match(home,/<HomeWelcomeBanner member=/);
 assert.match(read("../app/account.tsx"),/<OrangeIdentityHeader includeTopInset floating=\{floatingHeader\}/);
 assert.doesNotMatch(read("../app/account.tsx"),/<GlassSurface navigation branded court/);
 assert.match(read("../app/notifications.tsx"),/borderBottomColor:section===tab.id\?theme.accent:"transparent"/);
 assert.match(read("../app/index.tsx"),/<GlassSurface navigation branded fixedBackdrop clearChrome/);
});

test("Orange Glass foreground remains readable over the brightest underlying content",()=>{
 const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 const luminance=components=>components.reduce((l,raw,i)=>{const val=raw/255;return l+[.2126,.7152,.0722][i]*(val<=.04045?val/12.92:((val+.055)/1.055)**2.4);},0);
 for(const bg of [...courtChrome.dark,...courtChrome.light])for(const material of ["clear","tinted","system","solid"]){const strength=courtChromeOpacity(material==="solid",material);const behind=rgb(bg).map(channel=>channel*strength+255*(1-strength));for(const ink of [courtChrome.ink,courtChrome.quiet])assert.ok((luminance(rgb(ink))+.05)/(luminance(behind)+.05)>=4.5);}
});
