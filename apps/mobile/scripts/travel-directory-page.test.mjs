import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const helper=readFileSync(new URL("../src/native/travelDiscovery.ts",import.meta.url),"utf8");
const component=readFileSync(new URL("../components/TravelDiscovery.tsx",import.meta.url),"utf8");
const start=component.indexOf("   if(result.error||!Array.isArray(result.data)||current.controller.signal.aborted)");
const end=component.indexOf("\n  }catch",start);
assert.ok(start>=0&&end>start);
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};new Function("exports","require",compile(helper))(exports,id=>{assert.equal(id,"../countryFlag");return {countryFlag:()=>"flag"};});
const page=new Function("result","selected","current","TEAM_PAGE_SIZE","setRows","setMore","parseTravelDirectoryPage",compile(component.slice(start,end)));
const id=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const row=(n=1)=>({id:id(n),name:"Club "+n,country:"Azerbaijan",extra:"not projected"});
function parse(data,{error=null,aborted=false}={}){
 const output={};page({data,error},"Azerbaijan",{controller:{signal:{aborted}}},40,rows=>output.rows=rows,more=>output.more=more,exports.parseTravelDirectoryPage);return output;
}
test("empty page is a confirmed empty result",()=>assert.deepEqual(parse([]),{rows:[],more:false}));
test("valid rows retain their order and project only display fields",()=>assert.deepEqual(parse([row(2),row(1)]),{rows:[{id:id(2),name:"Club 2",country:"Azerbaijan"},{id:id(1),name:"Club 1",country:"Azerbaijan"}],more:false}));
test("valid lookahead preserves the 40-row page and next indicator",()=>{const p=parse(Array.from({length:41},(_,i)=>row(i)));assert.equal(p.rows.length,40);assert.equal(p.more,true);});
test("foreign country mixed with valid data rejects whole page",()=>assert.throws(()=>parse([row(),{...row(2),country:"Portugal"}])));
test("missing name rejects whole page",()=>assert.throws(()=>parse([row(),{...row(2),name:undefined}])));
test("whitespace-only name is invalid",()=>assert.throws(()=>parse([{...row(),name:"   "}])));
test("unsafe route identifier is invalid",()=>assert.throws(()=>parse([{...row(),id:"../account"}])));
test("duplicate IDs reject whole page",()=>assert.throws(()=>parse([row(),row()])));
test("case-variant UUID duplicates are invalid",()=>{const a={...row(),id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"};assert.throws(()=>parse([a,{...a,id:a.id.toUpperCase()}]));});
test("oversized page rejects even if all records valid",()=>assert.throws(()=>parse(Array.from({length:42},(_,i)=>row(i)))));
test("invalid lookahead cannot signal a next page",()=>assert.throws(()=>parse([...Array.from({length:40},(_,i)=>row(i)),{...row(41),country:null}])));
test("transport errors and cancellation are not successful pages",()=>{assert.throws(()=>parse([row()],{error:true}));assert.throws(()=>parse([row()],{aborted:true}));assert.throws(()=>parse(null));});
