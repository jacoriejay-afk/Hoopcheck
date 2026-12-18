import assert from "node:assert/strict";
import { test } from "node:test";
import { supportsHoopCheckDisplay } from "../src/native/brandGlyphs.ts";

test("HoopCheck lettering accepts supported text without forcing unsupported letters into a display font", () => {
  for (const label of ["Browse categories", "Know who you’re signing with.", "HoopFeed", "Build 25", "Women’s basketball"]) {
    assert.equal(supportsHoopCheckDisplay(label), true, label);
  }
  for (const label of ["", "  ", "™", "Équipes", "Ação", "Türkçe", "Україна", "العربية", "日本語", "Play 🏀"]) {
    assert.equal(supportsHoopCheckDisplay(label), false, label);
  }
});

test("heading roles reserve the bundled display face and keep quiet labels semibold", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const { default: ts } = await import("typescript");
  const { supportsHoopCheckDisplay: editorialDisplay, supportsEditorialType } = await import("../src/native/editorialGlyphs.ts");

  const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
  const theme = {
    foreground: "#110e0c",
    type: { display: { fontFamily: "HoopCheckDisplay" }, brandHeading: { hero:31, page:29, section:21, label:16, navigation:21 } },
  };
  let displayReady = true, barlowReady = true;
  const react = {
    createContext: () => ({}),
    useContext: () => displayReady,
    createElement: (type, props, children) => ({ type, props, children }),
  };
  function load(path, imports) {
    const { outputText } = ts.transpileModule(read(path), {compilerOptions:{module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.ReactJSX}});
    const exports = {};
    runInNewContext(outputText, {exports, require(name) {
      assert.ok(name in imports, name);
      return imports[name];
    }});
    return exports;
  }
  const { useEditorialType } = load("../src/editorialType.ts", {
    react: { ...react, useContext: () => barlowReady },
    "./theme": { tokens:{type:{ui:{fontFamily:"System"}}} },
    "./native/editorialGlyphs": { supportsHoopCheckDisplay:editorialDisplay, supportsEditorialType },
  });
  const { BrandHeading } = load("../components/BrandHeading.tsx", {
    react, "react-native": { Text:"text" }, "react/jsx-runtime": {jsx:react.createElement},
    "../src/native/brandGlyphs": {supportsHoopCheckDisplay}, "../src/native/editorialGlyphs": {supportsHoopCheckDisplay:editorialDisplay,supportsEditorialType},
    "../src/theme": {useEntryTheme:()=>theme}, "../src/editorialType": {useEditorialType},
  });
  const render = (size, children="Court report", props={}) => BrandHeading({size,children,...props});
  for (const role of ["hero","page","section","navigation"]) {
    const style = render(role).props.style[1];
    assert.equal(style.fontFamily,"HoopCheckDisplay");
    assert.equal(style.textTransform,"uppercase");
    assert.equal(style.fontSize,theme.type.brandHeading[role]);
  }
  for (const [role,face] of [["label","HCBarlowSemi"]]) {
    const style = render(role).props.style[1];
    assert.equal(style.fontFamily,face);
    assert.equal(style.fontSize,theme.type.brandHeading[role]);
    assert.equal(style.textTransform,undefined);
  }
  assert.equal(render("page","Équipes").props.style[1].fontFamily,"HCBarlowSemi");
  for (const value of ["العربية","עברית","日本語","Court 🏀"]) {
    // Unsupported RTL and mixed runs must retain native shaping.
    const node = render("navigation",value,{accessibilityRole:"header",nativeID:"title"});
    const style = node.props.style[1];
    assert.equal(node.props.children,value);
    assert.equal(node.props.accessibilityRole,"header");
    assert.equal(node.props.nativeID,"title");
    assert.equal("allowFontScaling" in node.props,false); // retain native Dynamic Type
    assert.equal(style.fontFamily,"System");
    assert.equal(style.writingDirection,"auto");
    assert.equal(style.letterSpacing,0);
    assert.ok(style.lineHeight>render("navigation").props.style[1].lineHeight);
  }
  displayReady = false;
  assert.equal(render("hero").props.style[1].fontFamily,"HCBarlowSemi");
  barlowReady = false;
  assert.equal(render("hero").props.style[1].fontFamily,"System");
  assert.equal(render("hero","HoopCheck",{style:{fontSize:30}}).props.style[2].fontSize,30);
});
