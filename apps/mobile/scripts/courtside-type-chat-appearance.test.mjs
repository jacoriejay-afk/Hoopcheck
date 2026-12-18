import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {supportsEditorialType} from "../src/native/editorialGlyphs.ts";
import {readChatAppearance,chatAppearanceKey,defaultChatAppearance,chatAppearanceColors} from "../src/native/chatAppearance.ts";
const read=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");
test("Barlow fonts support localized Latin text without forcing unsupported scripts or emoji",()=>{
  for(const value of ["Welcome back","Benvenuto","Compétition","Şəhər","Łódź","Žalgiris","@hoopcheck\n"]) assert.equal(supportsEditorialType(value),true,value);
  for(const value of ["العربية","עברית","Україна","Ελλάδα","日本語","中国","Hi 🏀"]) assert.equal(supportsEditorialType(value),false,value);
  assert.match(read("../app/_layout.tsx"),/const \[editorialReady\] = useFonts\(editorialFonts\)/);
  assert.match(read("../src/editorialType.ts"),/ready&&.*supportsHoopCheckDisplay\(value\):supportsEditorialType\(value\)/);
  assert.doesNotMatch(read("../src/primitives.tsx"),/Text\.defaultProps/);
});
test("chat preferences are local, scoped to owner and thread, and fail to defaults",()=>{
  const viewer="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",thread="33333333-3333-4333-8333-333333333333";
  assert.notEqual(chatAppearanceKey(viewer,thread),chatAppearanceKey(other,thread));
  assert.notEqual(chatAppearanceKey(viewer,thread),chatAppearanceKey(viewer,other));
  assert.equal(chatAppearanceKey(viewer,""),null);
  assert.equal(chatAppearanceKey("",thread),null);
  assert.deepEqual(readChatAppearance('{"palette":"slate","compact":true}'),{palette:"slate",compact:true});
  assert.deepEqual(readChatAppearance('{"palette":"unknown","compact":true}'),defaultChatAppearance);
  assert.deepEqual(readChatAppearance('{"palette":"classic","compact":"yes"}'),defaultChatAppearance);
  assert.deepEqual(readChatAppearance("not json"),defaultChatAppearance);
});
test("custom chat palettes keep foreground and timestamp contrast and do not alter eligibility",()=>{
  const lum=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).reduce((sum,x,i)=>sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0);
  for(const name of ["courtside","slate"]) for(const dark of [false,true]){
    const p=chatAppearanceColors(name,dark);
    for(const ink of [p.outInk,p.outMeta])assert.ok((lum(ink)+.05)/(lum(p.out)+.05)>=4.5);
  }
  const screen=read("../app/messages.tsx");
  assert.ok(screen.indexOf('testID="hoopchat-pinned-composer"') > screen.indexOf("footer={<View"));
  assert.ok(screen.indexOf('testID="hoopchat-attachment-menu"') > screen.indexOf('testID="hoopchat-pinned-composer"'));
  assert.match(screen,/opened&&selected\?\.status==="accepted"\?<View testID="hoopchat-pinned-composer"/);
  assert.match(screen,/hoopChatAttachmentsEnabled\?/);
  assert.match(screen,/hoopChatAttachmentsEnabled&&hoopChatVoiceEnabled&&Platform.OS!=="web"&&!retryMedia\?/);
  assert.match(screen,/ConversationSafety/);
});
