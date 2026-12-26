import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {tipOffFinish,tipOffPalette} from "../src/native/tipOffPalette.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
function lum(hex){
  return [1,3,5].reduce((sum,start,i)=>{
    const x=parseInt(hex.slice(start,start+2),16)/255;
    return sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  },0);
}
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test("Tip-Off hero finishes keep regular and secondary text legible on native and web",()=>{
  for(const os of ["ios","android","web"])for(const [dark,orange] of [[true,false],[false,false],[true,true]]){
    const p=tipOffPalette(dark,os,orange),f=tipOffFinish(dark,os,orange);
    for(const bg of [f.heroStart,f.heroEnd,f.inset,f.selection])
      for(const ink of [p.foreground,p.muted,p.accentText])assert.ok(contrast(bg,ink)>=4.5,[os,dark,bg,ink,contrast(bg,ink)].join(" "));
  }
});
test("New signature mastheads use one static opaque panel, with no additional live blur or repeating motion",()=>{
  for(const path of ["../components/EntityHero.tsx","../components/team-reference.tsx","../app/players/[id].tsx"]){
    const src=read(path);
    assert.equal([...src.matchAll(/<TipOffPanel\b/g)].length,1,path);
  }
  const home=read("../components/HomeWelcomeBanner.tsx");
  assert.doesNotMatch(home,/BlurView|GlassView|withRepeat/);
  assert.equal([...home.matchAll(/<TipOffPanel\b/g)].length,1,"One static member identity panel");
  assert.equal([...home.matchAll(/useSharedValue\(1\)/g)].length,1,"One finite greeting settle, never card motion");
  assert.match(home,/if\(!memberReady\|\|!active\|\|played.current\)return/);
  assert.match(home,/minHeight=24\+Math.ceil\(84\*scale\)/);
  assert.match(home,/accessibilityRole="header" accessibilityLabel=\{label\}/);
  const src=read("../components/TipOffPanel.tsx");
  assert.match(src,/pointerEvents="none" accessible=\{false\}/);
  assert.match(src,/borderCurve: "continuous"/);
  assert.doesNotMatch(src,/BlurView|GlassView|withRepeat|useSharedValue/);
});
test("More polished reading surfaces do not alter the membership, profile or media gates",()=>{
  const feed=read("../app/feed.tsx"),player=read("../app/players/[id].tsx"),profile=read("../app/account.tsx");
  assert.match(feed,/const photoVisible=inView\|\|\(cell&&focused&&canRead&&blocksVerified&&focusedPost&&post\.id===linkedId\)/);
  assert.match(feed,/canReadHoopFeed/);
  assert.match(player,/\(activeScreen\|\|viewerId===id\)&&!offline&&canReadPosts\?<NativeProfilePosts[^>]*active=\{activeScreen\}/);
  assert.match(profile,/!offline&&account\.features\.canReadHoopFeed&&openPostsFor===account\.user\.id\?<View[^>]*><NativeProfilePosts[^>]*active=\{activeScreen\}/);
  const profilePosts=read("../components/NativeProfilePosts.tsx");
  assert.match(profilePosts,/<FeedMedia[^>]*enabled=\{active\}/);
  assert.match(profile,/<PrivateCoverPhoto key=\{account.user.id\} owner=\{account.user.id\}/);
});
