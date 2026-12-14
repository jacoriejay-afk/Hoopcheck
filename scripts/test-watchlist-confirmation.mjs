import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../lib/watchlist-baseline.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {empty,confirmed,patchFor,parseRow}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const base={id:'row',...empty,follow:true,notify:true,alert_reviews:true};
const all={...base,alert_trust_score:true,alert_roster_spots:false,alert_pay_warning:true,muted:false};
const check=(old,key,extra={})=>{const patch=patchFor(old,key);return confirmed({...old,...patch,...extra},patch,old);};
test('new follow honors existing database defaults for optional preferences',()=>{const patch=patchFor(null,'follow');assert.equal(confirmed({...all,...patch},patch,null),true);});
test('legitimate basic change preserves unrelated preferences',()=>assert.equal(check(all,'alert_reviews'),true));
test('legitimate advanced mute changes only mute',()=>assert.equal(check(all,'muted'),true));
test('unfollow preserves independent options',()=>assert.equal(check(all,'follow'),true));
test('old schema baseline works without optional columns',()=>assert.equal(check(parseRow(base),'alert_updates'),true));
test('wrong row and absent result are not confirmation',()=>{const patch=patchFor(all,'muted');assert.equal(confirmed(null,patch,all),false);assert.equal(check(all,'muted',{id:'other'}),false);});
for(const [label,key,extra] of [
 ['mute unexpectedly changed during basic edit','alert_updates',{muted:true}],
 ['Trust Score opt-in unexpectedly removed','muted',{alert_trust_score:false}],
 ['roster alert unexpectedly enabled','alert_reviews',{alert_roster_spots:true}],
 ['payment alert unexpectedly removed','follow',{alert_pay_warning:false}],
 ['unrelated review setting changed','muted',{alert_reviews:false}],
 ['aggregate notify unexpectedly changed','muted',{notify:false}],
 ['follow unexpectedly removed','alert_updates',{follow:false}],
 ['missing selected advanced field','alert_updates',{muted:undefined}],
 ['unrelated ratings changed','follow',{alert_ratings:true}],
])test(label,()=>assert.equal(check(all,key,extra),false));
