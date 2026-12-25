import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import {nativeLanguageCopy,nativeText,nativeDirection} from "../src/native/languageCopy.ts";
import {nativeLocales,formatNativeNumber} from "../src/native/languageFormat.ts";
import {profileStatsLayout} from "../src/native/profileStatsLayout.ts";
import {tipOffPalette} from "../src/native/tipOffPalette.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

function loadWelcome({width,fontScale,language,OS="ios",state={active:true,reduced:true},animations=[],cancels=[]}){
  const source=read("../components/HomeWelcomeBanner.tsx");
  const js=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};
  const theme={
    ...tipOffPalette(false,"ios"),
    spacing:{xs:4,sm:8,md:12,lg:16},
    type:{body:{fontSize:15,lineHeight:22},caption:{fontSize:12,lineHeight:18}},
  };
  const mock={
    "react":React,
    "react-native":{Platform:{OS},StyleSheet:{hairlineWidth:1},Image:"Image",Text:"Text",View:"View",useWindowDimensions:()=>({width,fontScale})},
    "react-native-reanimated":{__esModule:true,default:{View:"AnimatedView"},FadeInDown:{duration:()=>({withInitialValues:()=>({})})},
      useSharedValue:initial=>React.useRef({value:initial,get(){return this.value;},set(next){this.value=next;}}).current,
      useAnimatedStyle:fn=>fn(),withTiming:(target,config)=>{animations.push({target,config});return target;},cancelAnimation:()=>cancels.push(true)},
    "react-native-svg":{__esModule:true,default:"Svg",Circle:"Circle",Path:"Path"},
    "../src/motion/Provider":{useMotionSetting:()=>state.reduced},
    "../src/motion/config":{motion:{timing:{reduceMotion:"system"}}},
    "../src/native/useActiveScreen":{useActiveScreen:()=>state.active},
    "../src/theme":{useEntryTheme:()=>theme},
    "../src/native/NativeLanguageProvider":{useNativeLanguage:()=>({language})},
    "../src/native/languageCopy":{nativeDirection,nativeText},
    "../src/editorialType":{useEditorialType:()=>()=>({})},
    "./BrandHeading":{BrandHeading:"BrandHeading"},
    "../src/native/welcomeGlass":{},
    "../assets/hoopcheck-mark.png":1,
    "../assets/hoopcheck-mark-light.png":2,
    "../assets/appearance/hoopcheck-wordmark.png":3,
  };
  new Function("exports","require","React",js)(exports,id=>{assert.ok(id in mock,id);return mock[id];},React);
  return exports.HomeWelcomeBanner;
}

test("Member greeting preserves the complete name and localized date, including compact RTL Dynamic Type",async()=>{
  for(const language of Object.keys(nativeLanguageCopy)){
    const Banner=loadWelcome({width:320,fontScale:2,language});
    const member={name:language==="ar"?"لاعب كرة سلة محترف باسم طويل للاختبار":"A very long verified member name for basketball"};
    let tree;
    await act(async()=>{tree=create(React.createElement(Banner,{member}));});
    try{
      const banner=tree.root.findByProps({testID:"home-welcome-banner"});
      assert.equal(banner.props.style.direction,nativeDirection(language));
      const [title,date]=banner.findAllByType("Text");
      assert.equal(title.props.accessibilityRole,"header");
      assert.ok(title.props.children.includes(member.name));
      assert.ok(title.props.children.includes(nativeText(language,"welcomeBack")));
      assert.ok(title.props.accessibilityLabel.includes(date.props.children));
      assert.equal(title.props.numberOfLines,undefined);
      assert.equal(date.props.numberOfLines,undefined);
      assert.equal(date.props.accessible,false);
      assert.equal(title.parent.props.style[0].flexDirection,"column");
      assert.equal(banner.props.style.minHeight,44);
    }finally{await act(async()=>tree.unmount());}
  }
});
test("Ordinary-width member Home preserves an inline compact strip without exposing identity while pending",async()=>{
  const Banner=loadWelcome({width:390,fontScale:1,language:"en"});
  let tree;
  await act(async()=>{tree=create(React.createElement(Banner,{pending:true}));});
  try{
    const [title,date]=tree.root.findAllByType("Text");
    assert.equal(title.props.children,nativeText("en","welcomeBack"));
    assert.equal(title.parent.props.style[0].flexDirection,"row");
    assert.equal(title.parent.props.style[0].flexWrap,"wrap");
    assert.ok(title.props.accessibilityLabel.includes(date.props.children));
  }finally{await act(async()=>tree.unmount());}
});

test("First verified active Home greeting settles once, never on refresh, refocus, account changes or Reduce Motion",async()=>{
  for(const [OS,reduced,want] of [["ios",false,1],["ios",true,0],["android",false,0],["web",false,0]]){
    const state={active:false,reduced}, animations=[],cancels=[];
    const Banner=loadWelcome({width:390,fontScale:1,language:"en",OS,state,animations,cancels});
    const member={name:"Fixture member"};
    let tree;
    await act(async()=>{tree=create(React.createElement(Banner,{pending:true}));});
    try{
      state.active=true;
      await act(async()=>tree.update(React.createElement(Banner,{pending:true})));
      assert.equal(animations.length,0);
      await act(async()=>tree.update(React.createElement(Banner,{member})));
      assert.equal(animations.length,want);
      if(want)assert.equal(animations[0].config.duration,180);
      await act(async()=>tree.update(React.createElement(Banner,{member:{name:"Changed display name"}})));
      state.active=false;
      await act(async()=>tree.update(React.createElement(Banner,{member})));
      if(want)assert.ok(cancels.length>0);
      state.active=true;
      await act(async()=>tree.update(React.createElement(Banner,{member})));
      state.reduced=!state.reduced;
      await act(async()=>tree.update(React.createElement(Banner,{member})));
      assert.equal(animations.length,want);
    }finally{await act(async()=>tree.unmount());}
  }
});

test("Inline native photo fits the complete image inside the existing bounded frame; Story, compact, web and video paths stay distinct",()=>{
  const media=read("../components/FeedMedia.tsx");
  const expression=media.match(/contentFit=\{([^}]+)\} transition=\{immersive&&!reduced\?160:0\}/)?.[1];
  assert.ok(expression);
  const fit=new Function("immersive","story","Platform","return "+expression);
  for(const OS of ["ios","android","web"])for(const story of [false,true])for(const immersive of [false,true]){
    assert.equal(fit(immersive,story,{OS}),OS==="web"&&immersive&&!story?"cover":"contain");
  }
  assert.match(media,/immersive\?\{width:"100%",aspectRatio:4\/5,maxHeight:600,minHeight:120\}:\{width:"100%",aspectRatio:4\/3,maxHeight:260,minHeight:120\}/);
  assert.match(media,/video&&inlineTimeline\?feedInlineVideoHeight\(measuredWidth,aspect,height,viewportHeight\):height/);
  assert.match(media,/shouldAuthorize&&source\?\.identity===mediaIdentity\?source.uri:null/);
  assert.match(media,/cachePolicy="none"/);
  assert.equal([...media.matchAll(/<Image\b/g)].length,2,"No extra image decoder or preview");
});

test("Profile stat grid adapts to available content width rather than shrinking large system fonts; exact numbers remain localized",()=>{
  assert.deepEqual(profileStatsLayout(358,1),{columns:4,basis:"25%"});
  assert.deepEqual(profileStatsLayout(288,1),{columns:2,basis:"50%"});
  assert.deepEqual(profileStatsLayout(358,1.45),{columns:2,basis:"50%"});
  assert.deepEqual(profileStatsLayout(288,2),{columns:1,basis:"100%"});
  assert.deepEqual(profileStatsLayout(648,2.2),{columns:2,basis:"50%"});
  for(const [language,locale] of Object.entries(nativeLocales)){
    assert.equal(formatNativeNumber(language,0),new Intl.NumberFormat(locale).format(0));
    assert.equal(formatNativeNumber(language,1234567),new Intl.NumberFormat(locale).format(1234567));
  }
  const profile=read("../app/account.tsx");
  const stats=profile.slice(profile.indexOf("Account activity"),profile.indexOf("Teams followed"));
  assert.match(stats,/statValue=item.value===null\?"—":formatNativeNumber\(language,item.value\)/);
  assert.match(stats,/announced=item.value===null\?statLabel:/);
  assert.match(stats,/accessibilityLabel=\{announced\}/);
  assert.match(stats,/item.open&&item.value!==null/);
  assert.match(stats,/borderEndWidth:\(index\+1\)%statLayout.columns===0\?0:/);
  assert.match(stats,/borderTopWidth:index>=statLayout.columns\?/);
  assert.doesNotMatch(stats,/numberOfLines|maxFontSizeMultiplier|fontSize:30/);
  assert.match(profile,/stats\?\.owner===account.user.id&&activeScreen&&stats.role===account.user.accountType&&stats.canRead===Boolean\(account.features.canReadHoopFeed\)/);
});

const lum=hex=>[1,3,5].reduce((sum,start,i)=>{
  const x=parseInt(hex.slice(start,start+2),16)/255;
  return sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
},0);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test("HoopGroups selected small-text controls and errors keep 4.5:1 contrast across existing appearances, with unchanged access gates",()=>{
  for(const os of ["ios","android","web"])for(const [dark,orange] of [[false,false],[true,false],[true,true]]){
    const p=tipOffPalette(dark,os,orange);
    assert.ok(contrast(p.accentText,p.accentSurface)>=4.5,[os,dark,orange,"selection"]);
    for(const surface of [p.background,p.surface]){
      assert.ok(contrast(p.accentText,surface)>=4.5,[os,dark,orange,"action"]);
      assert.ok(contrast(p.error,surface)>=4.5,[os,dark,orange,"error"]);
    }
  }
  const groups=read("../components/HoopGroupsChannels.tsx");
  assert.match(groups,/color:filter===value\?theme.accentText:theme.foreground/);
  assert.match(groups,/color:newCategory===item.value\?theme.accentText:theme.foreground/);
  assert.match(groups,/color:channel\?\.id===item.id\?theme.accentText:theme.foreground/);
  assert.match(groups,/color:theme.accentText,fontWeight:"800"\}\}>\{creating\?"Cancel"/);
  assert.match(groups,/accessibilityRole="alert" style=\{\{color:theme.error\}\}>\{error\}/);
  assert.match(groups,/accessibilityRole="alert" style=\{\{color:theme.error\}\}>\{postError\}/);
  assert.match(groups,/accessibilityRole="radio" accessibilityState=\{\{checked:newCategory===item.value\}\}[\s\S]*?style=\{\{minHeight:44/);
  assert.match(groups,/showDirectory&&Boolean\(userId\)&&!loading&&!filtered.length&&!error&&!offline/);
  assert.match(groups,/membership|member/);
});
