import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../src/primitives.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(compiled.diagnostics?.length, 0);
function fixture(dark=true) {
  let state=false;
  const theme={dark, courtside:{card:{radius:12},hero:{radius:14}},radius:{control:12,card:16,hero:20,pill:999},glassFill:dark?'rgba(23,23,23,0.88)':'rgba(255,255,255,0.64)',spacing:{sm:8,md:12,lg:16},touch:{standard:44,prominent:48},border:dark?'#414141':'#D2DAE5',accent:dark?'#FF5A1F':'#AF4218',accentSurface:dark?'#321D14':'#FFEEE3',surface:dark?'#171717':'#FFFFFF',foreground:dark?'#F7F7F5':'#131B2B',button:'#FF5A1F',onButton:'#111111',input:dark?'#141414':'#FFFFFF',muted:'#BDBDBD',type:{ui:{fontFamily:'System'},button:{fontSize:15},body:{fontSize:15}}};
  const jsx=(type,props,key)=>({type,props,key});
  const modules={'../components/BrandHeading':{BrandHeading:'BrandHeading'},'./editorialType':{useEditorialType:()=>()=>({fontFamily:'System'})},react:{Children:{toArray:v=>Array.isArray(v)?v:[v]},useState:()=>[state,v=>{state=v}]},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',Text:'Text',Pressable:'Pressable',TextInput:'TextInput',StyleSheet:{hairlineWidth:1}},'./theme':{useEntryTheme:()=>theme}};
  const exports={}; vm.runInNewContext(compiled.outputText,{exports,require:name=>modules[name]});return {...exports,theme};
}
const press = (component, pressed=false) => component.props.style({pressed})[0];
test('primary button keeps brand color and immediate pressed feedback',()=>{const f=fixture(); const b=f.Button({children:'Join'});assert.equal(press(b).backgroundColor,'#FF5A1F');assert.equal(press(b,true).opacity,.85);assert.equal(press(b).minHeight,48)});
test('secondary pressed style uses active theme in both themes',()=>{for(const dark of [true,false]){const f=fixture(dark);const b=f.Button({secondary:true,children:'Cancel'});assert.equal(press(b,true).borderColor,f.theme.accent);assert.equal(press(b,true).backgroundColor,f.theme.accentSurface)}});
test('disabled secondary button does not show pressed color',()=>{const f=fixture();const b=f.Button({secondary:true,disabled:true,children:'Wait'});assert.equal(press(b,true).backgroundColor,press(b).backgroundColor);assert.equal(press(b,true).borderColor,f.theme.border);assert.equal(press(b,true).opacity,.60)});
test('accessibility busy state retained with actual disabled state',()=>{const f=fixture();const b=f.Button({disabled:true,accessibilityState:{busy:true,disabled:false},children:'Wait'});assert.equal(b.props.accessibilityState.disabled,true);assert.equal(b.props.accessibilityState.busy,true)});
test('caller style function remains last',()=>{const f=fixture();const override={borderRadius:30};const b=f.Button({children:'Go',style:()=>override});assert.equal(b.props.style({pressed:true})[1],override)});
test('mixed numeric text labels stay inside native Text',()=>{const f=fixture();const b=f.Button({children:['Rotate photo ',2]});assert.equal(b.props.children({pressed:false}).type,'Text')});
test('input focus and blur retain original callbacks',()=>{const f=fixture();const events=[];const props={onFocus:e=>events.push(e),onBlur:e=>events.push(e)};const a=f.Input(props);assert.equal(a.props.style[0].borderColor,f.theme.border);a.props.onFocus('focus');const b=f.Input(props);assert.equal(b.props.style[0].borderColor,f.theme.accent);b.props.onBlur('blur');assert.equal(f.Input(props).props.style[0].borderColor,f.theme.border);assert.deepEqual(events,['focus','blur'])});
test('noneditable field does not show a focus accent',()=>{const f=fixture();f.Input({}).props.onFocus({});assert.equal(f.Input({editable:false}).props.style[0].borderColor,f.theme.border)});
test('input caller styling and keyboard behavior preserved',()=>{const f=fixture(false);const style={paddingHorizontal:7};const a=f.Input({style,keyboardAppearance:'dark'});assert.equal(a.props.style[1],style);assert.equal(a.props.keyboardAppearance,'dark')});
test('sections retain caller overrides and do not create a default nested box',()=>{const f=fixture();const style={borderWidth:0};const a=f.GlassCard({style});assert.equal(a.props.style[0].borderWidth,undefined);assert.equal(a.props.style[0].backgroundColor,undefined);assert.equal(a.props.style[0].paddingVertical,12);assert.equal(a.props.style[0].minWidth,0);assert.equal(a.props.style[1],style)});
test('pressable cards retain touch target and disabled feedback',()=>{const f=fixture();const a=f.PressableCard({disabled:true});assert.equal(press(a,true).minHeight,44);assert.equal(press(a,true).opacity,.60)});
