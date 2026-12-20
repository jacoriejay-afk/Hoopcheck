import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";

const read=(rel)=>readFileSync(new URL(rel,import.meta.url),"utf8");

test("primary navigation exposes tab semantics and honours reduced transparency",()=>{
  const tabBar=read("../components/TabBar.tsx");
  assert.match(tabBar,/accessibilityRole="tablist"/);
  assert.match(tabBar,/accessibilityRole="tab"/);
  assert.match(tabBar,/accessibilityState=\{\{selected:current(?:,busy:cameraBusy)?\}\}/);
  assert.match(tabBar,/accessibilityLabel=\{badge\?/);
  assert.match(tabBar,/<GlassSurface navigation branded/);
  assert.match(read("../components/GlassSurface.tsx"),/AccessibilityInfo\.isReduceTransparencyEnabled\(\)/);
  assert.match(read("../components/GlassSurface.tsx"),/glassMaterial\(material, Platform\.OS !== "ios" \|\| reduceTransparency, chromeCanSample\)/);
});

test("shared primitives carry button semantics and labelled inputs",()=>{
  const primitives=read("../src/primitives.tsx");
  assert.match(primitives,/accessibilityRole="button"/);
  assert.match(primitives,/export function Input/);
  assert.match(primitives,/export function Button/);
});

test("account and settings flows label their controls",()=>{
  const account=read("../app/account.tsx");
  assert.match(account,/accessibilityRole="button" accessibilityLabel=\{title\}/);
  assert.match(account,/accessibilityRole="header"/);
  const settings=read("../app/settings.tsx");
  assert.match(settings,/<TipOffModePicker \/>/);
  const picker=read("../components/TipOffModePicker.tsx");
  assert.match(picker,/accessibilityRole="radiogroup" accessibilityLabel=\{heading\}/);
  assert.match(picker,/accessibilityRole="radio"/);
  assert.match(picker,/accessibilityState=\{\{\s*checked:/);
});

test("creator showcase editor is operable by assistive technology",()=>{
  const studio=read("../app/account/creator-showcase.tsx");
  assert.match(studio,/accessibilityRole="radiogroup" accessibilityLabel="Creator category"/);
  assert.match(studio,/accessibilityRole="radio"/);
  assert.match(studio,/accessibilityLabel="Public creator name"/);
  assert.match(studio,/accessibilityLabel="Publish my creator showcase"/);
  assert.match(studio,/accessibilityRole="alert"/);
});
