import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
const src=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
function fixture(row){
 const calls=[];const query={select(fields){calls.push(["select",fields]);return this},eq(key,value){calls.push(["eq",key,value]);return this},async maybeSingle(){return {data:row,error:null}}};
 const db={from(table){calls.push(["table",table]);return query},rpc:async(name)=>{calls.push(["rpc",name]);throw Error("Anonymous review access is forbidden");}};
 const code=ts.transpileModule(src("lib/seo-metadata.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};new Function("require","exports","module",code)(name=>name==="server-only"?{}:name==="@supabase/supabase-js"?{createClient:()=>db}:name==="./site-url"?{SITE_URL:"https://hoopcheck.online"}:(()=>{throw Error(name)})(),m.exports,m);
 process.env.NEXT_PUBLIC_SUPABASE_URL="https://fixture.example";process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="fixture";
 return {...m.exports,calls};
}
test("player metadata requires public normal player and missing profile is noindex",async()=>{
 const f=fixture(null);assert.equal(await f.getProfileSeo("player","fixture"),null);
 for(const [key,value] of [["account_type","player"],["profile_visibility","public"],["moderation_status","normal"]])assert.ok(f.calls.some(c=>c[0]==="eq"&&c[1]===key&&c[2]===value));
 assert.deepEqual(f.profileMetadata(null,"/players/fixture").robots,{index:false,follow:true});
});
test("both team kinds select only public identity fields and preserve league context",async()=>{
 for(const kind of ["team","womens_team"]){const f=fixture({id:"fixture",name:"Club",city:"City",country:"Country",league_name:"League",league_id:"league",private_note:"secret"});const p=await f.getProfileSeo(kind,"fixture");assert.equal(p.leagueName,"League");assert.equal(p.leagueId,"league");assert.equal(p.location,"City, Country");assert.deepEqual(f.calls.find(c=>c[0]==="select"),["select","id,name,city,country,league_name,league_id"]);assert.ok(!JSON.stringify(p).includes("secret"));}
});
test("both team loading views retain public identity without exposing review data",()=>{
 for(const dir of ["app/teams/[id]","app/womens/[id]"]){const layout=src(dir+"/layout.tsx"),page=src(dir+"/page.tsx");assert.match(layout,/PublicTeamProvider identity=\{profile \? \{ name: profile.name, location: profile.location, leagueName: profile.leagueName, leagueId: profile.leagueId \}/);assert.match(page,/const publicIdentity = usePublicTeamIdentity\(\)/);assert.match(page,/publicIdentity.name/);assert.match(page,/publicIdentity.leagueName/);assert.match(page,/ReviewMembershipGate/);}
});

test("anonymous metadata never calls a membership-gated review RPC or publishes a fabricated review count",async()=>{
 const f=fixture({id:"fixture",name:"Club",city:"City"});const p=await f.getProfileSeo("team","fixture");assert.equal(p.reviewCount,null);assert.equal(p.rating,null);assert.ok(!f.calls.some(c=>c[0]==="rpc"));assert.doesNotMatch(f.profileMetadata(p,"/teams/fixture").description,/0 reviews|Average rating/);
});
