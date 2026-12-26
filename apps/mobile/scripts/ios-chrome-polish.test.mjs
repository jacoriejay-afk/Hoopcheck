import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {chromeHorizontalInset,iosChromeGutter} from "../src/native/secondaryChrome.ts";
import {legacyClearChromeFloor} from "../src/native/courtChrome.ts";
import {tipOffPalette} from "../src/native/tipOffPalette.ts";

test("Shared iOS portrait and asymmetric safe-area gutter stays within available horizontal space",()=>{
  assert.equal(chromeHorizontalInset,12);
  for(const [left,right,want] of [[0,0,12],[0,7,12],[47,0,47],[0,47,47],[51,47,51]]){
    assert.equal(iosChromeGutter(left,right),want);
    assert.ok(want>=left&&want>=right);
  }
  const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
  for(const component of ["NativePageHeader","OrangeIdentityHeader","TabBar"]){
    assert.match(read("../components/"+component+".tsx"),/iosChromeGutter\(insets.left,insets.right\)/);
  }
  assert.match(read("../app/dashboard.tsx"),/pinnedHeader:[^\n]*paddingHorizontal:chromeHorizontalInset/);
  assert.match(read("../app/feed.tsx"),/paddingHorizontal:timelineFullScreen\?\(Platform.OS==="ios"\?chromeHorizontalInset:8\):13/);
});

const lum=rgb=>rgb.reduce((sum,byte,i)=>{
  const x=byte/255;
  return sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
},0);
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);

test("Legacy iOS floor keeps actual light, dark and Orange theme chrome ink readable over extreme media",()=>{
  for(const [dark,orange] of [[false,false],[true,false],[true,true]]){
    const p=tipOffPalette(dark,"ios",orange), color=legacyClearChromeFloor(p.nav,dark);
    const fields=color.match(/^rgba\((\d+),(\d+),(\d+),(0\.\d+)\)$/)?.slice(1).map(Number);
    assert.ok(fields,color);
    const alpha=fields.pop();
    assert.ok(alpha>0&&alpha<1,"Fallback is translucent, not an opaque bar");
    assert.deepEqual(fields,rgb(p.nav));
    for(const base of [0,255]){
      const composed=fields.map(value=>value*alpha+base*(1-alpha));
      assert.ok(ratio(composed,rgb(p.foreground))>=4.5,{dark,orange,base,color});
    }
  }
});
