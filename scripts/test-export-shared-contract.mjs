import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const code=ts.transpileModule(read("apps/mobile/src/native/accountExport.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {validateExportResponse,requestDurableExport}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const id="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const now=Date.now(),expiry=new Date(now+60000).toISOString();
const base={id,scope:"owned-records-v1",complete:false,row_count:1,expires_at:expiry};
const page={...base,rows:[{ordinal:1,section:"profile",data:{name:"fixture"},internal:"ignore"}],next_after:null,unexpected:"ignore"};
test("shared parser projects allowed envelope and rows without claiming complete fulfillment",()=>{
 const result=validateExportResponse(page,"download",id,0,now);
 assert.deepEqual(result,{kind:"page",value:{...base,rows:[{ordinal:1,section:"profile",data:{name:"fixture"}}],next_after:null}});
});
test("invalid context, scope, IDs, cursor, expiry, rows, completeness and state reject",()=>{
 for(const [value,action,job,after,clock] of [[page,"download",id,-1,now],[page,"download",id,0.5,now],[page,"download","bad",0,now],[page,"download",id,0,NaN],[{...page,id:other},"download",id,0,now],[{...page,complete:true},"download",id,0,now],[{...page,scope:"all"},"download",id,0,now],[{...page,expires_at:"bad"},"download",id,0,now],[{...page,expires_at:new Date(now).toISOString()},"download",id,0,now],[{...page,next_after:1},"download",id,0,now],[{...page,rows:[{...page.rows[0],ordinal:2}]},"download",id,0,now],[{...base,state:"unknown"},"status",id,0,now],[{...base,state:"ready"},"status",id,1,now]])assert.throws(()=>validateExportResponse(value,action,job,after,clock));
});
test("request may resume a server-selected existing job but status cannot change job",()=>{
 assert.equal(validateExportResponse({...base,id:other,state:"ready"},"request",id,0,now).value.id,other);
 assert.throws(()=>validateExportResponse({...base,id:other,state:"ready"},"status",id,0,now));
});
test("cancelled, malformed and redirected responses fail before delivery",async()=>{
 const c=new AbortController();
 await assert.rejects(requestDurableExport("https://fixture.invalid","fixture","download",id,0,c.signal,async()=>{c.abort();return Response.json(page);}));
 await assert.rejects(requestDurableExport("https://fixture.invalid","fixture","download",id,0,new AbortController().signal,async()=>Response.json({...page,complete:true})));
 await assert.rejects(requestDurableExport("https://fixture.invalid","fixture","download",id,0,new AbortController().signal,async()=>({ok:true,url:"https://other.invalid/api/account/export-job",json:async()=>page})));
});
test("web and native use shared contract and verified session before releasing data",()=>{
 const web=read("components/AccountExportJobs.tsx"),native=read("apps/mobile/components/AccountExportJobs.tsx");
 assert.ok(web.includes("await requestDurableExport(window.location.origin,token,kind,id,cursor,c.signal)"));
 assert.ok(native.includes("await requestDurableExport(origin,token,kind,id,cursor,c.signal,firstPartyJsonFetch)"));
 assert.ok(web.indexOf("await verify();")<web.indexOf("await requestDurableExport("));
 assert.ok(web.indexOf("await verify();",web.indexOf("await requestDurableExport("))<web.indexOf("URL.createObjectURL"));
 assert.ok(web.includes("Date.parse(value.expires_at)<=Date.now()"));
 assert.ok(web.includes("latest.data.session.access_token!==token"));
 assert.ok(web.includes("This is not a complete legal data export."));
});
test("worker remains disabled and manual export intake is not represented as fulfillment",()=>{
 const env=read(".env.example");
 for(const k of ["ACCOUNT_EXPORT_FULFILLMENT_ENABLED","ACCOUNT_EXPORT_WORKER_ENABLED","NEXT_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED","EXPO_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED","PRIVACY_HISTORY_EXPORT_ENABLED"])assert.ok(env.split("\n").includes(k+"=false"));
 assert.ok(read("app/privacy-center/page.tsx").includes("A submitted request is not a completed export."));
 assert.ok(read("apps/mobile/app/account/privacy-center.tsx").includes("A submitted export request is not a completed export."));
});
