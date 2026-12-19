import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
function compile(path,imports,exportName="default"){const source=readFileSync(new URL("../"+path,import.meta.url),"utf8");const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const m={exports:{}};new Function("require","exports","module",code)(imports,m.exports,m);return m.exports[exportName];}
test("security headers remain private while recovery and billing tracing are preserved",async()=>{
 const config=compile("next.config.ts",name=>{assert.equal(name,"./lib/auth/password-recovery");return {appRecoveryPath:"/recover-password"}});
 const headers=await config.headers(),entry=path=>Object.fromEntries(headers.find(x=>x.source===path).headers.map(x=>[x.key,x.value]));
 assert.equal(entry("/account/security")["Cache-Control"],"private, no-store, max-age=0");
 assert.equal(entry("/account/security")["Referrer-Policy"],"no-referrer");
 assert.equal(entry("/account/security")["X-Robots-Tag"],"noindex");
 for(const path of ["/reset-password","/recover-password"]){assert.equal(entry(path)["Cache-Control"],"no-store");assert.equal(entry(path)["Referrer-Policy"],"no-referrer");}
 assert.deepEqual(await config.rewrites(),[{source:"/recover-password",destination:"/reset-password"}]);
 assert.ok(config.outputFileTracingIncludes["/api/membership"].length);
 assert.ok(!(await config.redirects()).some(x=>x.source==="/messages"));
});
test("sitemap uses stable pages, excludes private and suspended rows, and avoids fabricated modification dates",async()=>{
 const calls=[];
 const db={from(table){const filters=[];let ordered=false;return {select(){return this},eq(k,v){filters.push([k,v]);return this},order(k,o){assert.equal(k,"id");assert.equal(o.ascending,true);ordered=true;return this},async range(from,to){assert.ok(ordered);calls.push({table,filters,from,to});if(table==="womens_leagues")return {data:filters.some(([key,value])=>key==="active"&&value===true)?[{id:"women-league"}]:[{id:"women-league"},{id:"inactive"}],error:null};if(table==="profiles")return {data:[{id:"public",profile_visibility:"public",moderation_status:"normal"},{id:"private",profile_visibility:"private",moderation_status:"normal"},{id:"suspended",profile_visibility:"public",moderation_status:"suspended"}],error:null};return {data:table==="teams"&&from===0?Array.from({length:500},(_,i)=>({id:"club-"+i})):table==="teams"&&from===500?[{id:"club-500"}]:[],error:null};}}}};
 process.env.NEXT_PUBLIC_SUPABASE_URL="https://fixture.example";process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="fixture";
 const published=compile("lib/game-schedule/release.ts",name=>{throw Error(name);},"gameSchedulePublished");
 const sitemap=compile("app/sitemap.ts",name=>name==="@supabase/supabase-js"?{createClient:()=>db}:name==="../lib/site-url"?{SITE_URL:"https://hoopcheck.online"}:name==="../lib/game-schedule/release"?{gameSchedulePublished:published}:(()=>{throw Error(name)})());
 const rows=await sitemap(),urls=rows.map(x=>x.url);
 assert.equal(urls.includes("https://hoopcheck.online/live-games"),published);
 assert.equal(urls.filter(x=>x.includes("/teams/club-")).length,501);
 assert.ok(urls.includes("https://hoopcheck.online/players/public"));assert.ok(!urls.some(x=>/players\/(private|suspended)$/.test(x)));
 assert.deepEqual(calls.find(x=>x.table==="profiles").filters,[["account_type","player"],["profile_visibility","public"],["moderation_status","normal"]]);
 assert.ok(urls.includes("https://hoopcheck.online/womens/leagues/women-league"));
 assert.ok(!urls.includes("https://hoopcheck.online/womens/leagues/inactive"));
 assert.deepEqual(calls.find(x=>x.table==="womens_leagues").filters,[["active",true]]);
 assert.ok(rows.every(x=>!Object.hasOwn(x,"lastModified")));
 assert.equal(new Set(urls).size,urls.length);
});

test("women's league metadata uses its own public route and excludes unavailable leagues",async()=>{
 const id="00000000-0000-4000-8000-000000000001";
 const calls=[];
 let data={id,name:"Test Basketball League",country:"Portugal"};
 const db={from(table){calls.push(table);return {select(cols){calls.push(cols);return this},eq(k,v){calls.push([k,v]);return this},async maybeSingle(){return {data,error:null}}}}};
 process.env.NEXT_PUBLIC_SUPABASE_URL="https://fixture.example";
 process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="fixture";
 const metadata=compile("app/womens/leagues/[id]/layout.tsx",name=>name==="@supabase/supabase-js"?{createClient:()=>db}:name==="../../../../lib/site-url"?{SITE_URL:"https://hoopcheck.online"}:(()=>{throw Error(name)})(),"generateMetadata");
 const params=Promise.resolve({id});
 const available=await metadata({params});
 assert.match(available.title,/Test Basketball League/);
 assert.match(available.description,/Portugal/);
 assert.doesNotMatch(available.description,/rating|review/i);
 assert.equal(available.alternates.canonical,`https://hoopcheck.online/womens/leagues/${id}`);
 assert.deepEqual(calls,["womens_leagues","id,name,country",["id",id],["active",true]]);
 data=null;
 const unavailable=await metadata({params});
 assert.equal(unavailable.robots.index,false);
 assert.equal(unavailable.alternates.canonical,available.alternates.canonical);
});
