import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source=readFileSync(new URL("../lib/profile/web-premium-badges.ts",import.meta.url),"utf8");
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}});
const badge=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
const a="11111111-1111-4111-8111-111111111111", b="22222222-2222-4222-8222-222222222222";
const catalog=[{id:"court-general",label:"Court General",description:"A coach collection badge."}];
const available={eligible:true,catalog,collected:[],selected:null};

test("collection and profile display are separate changes, with explicit hide",()=>{
 const state=badge.parseBadgeCase(available);
 assert.equal(badge.canChangeBadge(state,{action:"collect",badgeId:catalog[0].id}),true);
 assert.equal(badge.canChangeBadge(state,{action:"select",badgeId:catalog[0].id}),false);
 const collected=badge.parseBadgeCase({...available,collected:[catalog[0].id]});
 assert.equal(badge.canChangeBadge(collected,{action:"collect",badgeId:catalog[0].id}),false);
 assert.equal(badge.canChangeBadge(collected,{action:"select",badgeId:catalog[0].id}),true);
 const selected=badge.parseBadgeCase({...collected,selected:catalog[0].id});
 assert.equal(badge.canChangeBadge(selected,{action:"select",badgeId:null}),true);
 assert.equal(badge.canChangeBadge({...selected,eligible:false},{action:"select",badgeId:null}),false);
});
test("uncollected/malformed or inactive supplied selection is never displayed",()=>{
 assert.equal(badge.parseBadgeCase({...available,selected:catalog[0].id}).selected,null);
 assert.equal(badge.parseBadgeCase({...available,eligible:false,collected:[catalog[0].id],selected:catalog[0].id}).selected,null);
 assert.equal(badge.parseBadgeCase({...available,catalog:[...catalog,...catalog]}),null);
 assert.equal(badge.parseShownBadge({selected:{id:"<invalid>",label:"Imposter",description:""}}),null);
 assert.deepEqual(badge.parseShownBadge({selected:catalog[0]}),catalog[0]);
});
test("owner and public requests recheck the active session and never follow redirects",async()=>{
 const signal=new AbortController().signal;
 let requestCalls=0;
 const request=async (path,options)=>{
  requestCalls++;
  assert.equal(path,"/api/profile/badges?profileId="+b);
  assert.equal(options.headers.Authorization,"Bearer viewer");
  assert.equal(options.redirect,"error");
  assert.equal(options.cache,"no-store");
  return Response.json({selected:catalog[0]});
 };
 let reads=0;
 await assert.rejects(()=>badge.fetchBadgeData({target:b,signal,request,getSession:async()=>({owner:reads++===0?a:b,token:"viewer"})}),/session changed/);
 await assert.rejects(()=>badge.fetchBadgeData({owner:b,signal,request,getSession:async()=>({owner:a,token:"viewer"})}),/session unavailable/);
 assert.equal(requestCalls,1);
 const result=await badge.fetchBadgeData({target:b,signal,request,getSession:async()=>({owner:a,token:"viewer"})});
 assert.deepEqual(result,{selected:catalog[0]});
});
test("UI stays behind its activation flag and public profile placement checks the exact record",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 assert.match(read("../components/PremiumBadgeCase.tsx"),/NEXT_PUBLIC_HOOPCHECK_PROFILE_BADGES_ENABLED==="true"/);
 assert.match(read("../app/account/page.tsx"),/<PremiumBadgeCase key=\{userId\} owner=\{userId\} \/>/);
 for(const [route,scope] of [["players","player.id===params.id"],["fans","fan.id===params.id"]]){
  const page=read("../app/"+route+"/[id]/page.tsx");
  assert.ok(page.includes(scope));
  assert.match(page,/<PublicPremiumBadge profileId=/);
 }
});
