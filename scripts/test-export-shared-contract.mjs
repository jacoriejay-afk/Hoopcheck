import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const loadCopy=p=>{
 const exports={};
 const output=ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("exports",output)(exports);
 return exports;
};
const {privacySettingsText}=loadCopy("lib/mobile-copy/privacy-settings-copy.ts");
const {nativeLanguageCopy}=loadCopy("apps/mobile/src/native/languageCopy.ts");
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
test("approved v4 attachment-metadata scope is readable but remains a partial export",async()=>{
 const scope="owned-records-v4-chat-attachments";
 const job={...base,scope,state:"ready"};
 const receipt={owned_dm_count:1,owned_group_count:0,original_media_included:false,account_wide_complete:false};
 const rows=[
  {ordinal:1,section:"chat_attachment_scope_receipt",data:receipt},
  {ordinal:2,section:"sent_dm_attachment_metadata",data:{message_id:other,kind:"file",mime:"application/pdf",bytes:120,state:"approved",message_created_at:"2026-12-14T00:00:00Z"}},
 ];
 const snapshot={...page,scope,row_count:rows.length,rows};
 assert.deepEqual(validateExportResponse(job,"status",id,0,now),{kind:"job",value:job});
 assert.equal(validateExportResponse(job,"request",id,0,now).value.scope,scope);
 const result=await requestDurableExport("https://fixture.invalid","fixture","download",id,0,new AbortController().signal,async()=>Response.json(snapshot));
 assert.deepEqual(result,{kind:"page",value:{...base,scope,row_count:rows.length,rows,next_after:null}});
 assert.throws(()=>validateExportResponse({...snapshot,complete:true},"download",id,0,now));
 assert.throws(()=>validateExportResponse({...snapshot,id:other},"download",id,0,now));
 assert.throws(()=>validateExportResponse({...snapshot,scope:"owned-records-v5"},"download",id,0,now));
});
test("canonical v6 app and web export keeps its scope, badge rows and existing ownership boundaries",async()=>{
 const scope="owned-records-v6-premium-badges";
 const rows=[
  {ordinal:1,section:"comment_checks",data:{comment_id:other}},
  {ordinal:2,section:"premium_profile_badges",data:{badge_id:"player-paint-artist",selected:true}},
 ];
 const job={...base,scope,state:"ready",row_count:rows.length};
 const snapshot={...base,scope,row_count:rows.length,rows,next_after:null};
 for (const action of ["request","status","cancel"]) {
  const value=action==="cancel"?{...job,state:"cancelled"}:job;
  assert.deepEqual(validateExportResponse(value,action,id,0,now),{kind:"job",value});
 }
 const result=await requestDurableExport("https://fixture.invalid","fixture","download",id,0,new AbortController().signal,async()=>Response.json(snapshot));
 assert.deepEqual(result,{kind:"page",value:snapshot});
 assert.equal(JSON.parse(JSON.stringify(result.value)).scope,scope);
 assert.throws(()=>validateExportResponse(snapshot,"download",other,0,now));
 assert.throws(()=>validateExportResponse({...snapshot,complete:true},"download",id,0,now));
 assert.throws(()=>validateExportResponse({...snapshot,expires_at:new Date(now).toISOString()},"download",id,0,now));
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
 assert.ok(web.includes('await requestDurableExport(window.location.origin,token,kind,id,cursor,c.signal,undefined,requestedMode==="standard"&&commentMediaV9,requestedMode==="private-chat")'));
 assert.ok(native.includes('await requestDurableExport(origin,token,kind,id,cursor,c.signal,firstPartyJsonFetch,requestedMode==="standard"&&commentMediaV9,requestedMode==="private-chat")'));
 for(const client of [web,native]){
  assert.ok(client.includes('selectedModeRef.current!==null&&selectedModeRef.current!==requestedMode'));
  assert.ok(client.includes('privateChatV10&&selectedMode!=="standard"'));
  assert.ok(client.includes('result.value.id!==job.id||result.value.scope!==job.scope'));
  assert.ok(client.includes('job.scope!==PRIVATE_CHAT_EXPORT_SCOPE'));
  assert.ok(client.includes('job.scope===COMMENT_MEDIA_EXPORT_SCOPE'));
  assert.ok(client.includes('Existing legacy export; private-chat records are not included.'));
 }
 assert.ok(web.indexOf("await verify();")<web.indexOf("await requestDurableExport("));
 assert.ok(web.indexOf("await verify();",web.indexOf("await requestDurableExport("))<web.indexOf("URL.createObjectURL"));
 assert.ok(web.includes("Date.parse(value.expires_at)<=Date.now()"));
 assert.ok(web.includes("latest.data.session.access_token!==token"));
 assert.ok(web.includes("This is not a complete legal data export."));
});
test("worker remains disabled and manual export intake is not represented as fulfillment",()=>{
 const env=read(".env.example");
 for(const k of ["ACCOUNT_EXPORT_FULFILLMENT_ENABLED","ACCOUNT_EXPORT_WORKER_ENABLED","NEXT_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED","EXPO_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED","ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED","NEXT_PUBLIC_ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED","EXPO_PUBLIC_ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED","PRIVACY_HISTORY_EXPORT_ENABLED"])assert.ok(env.split("\n").includes(k+"=false"));
 assert.ok(read("app/privacy-center/page.tsx").includes("A submitted request is not a completed export."));
 const manual=read("apps/mobile/app/account/privacy-center.tsx");
 assert.match(manual,/type==="export"\?<Text[^>]*>\{copy\("exportReview"\)\}<\/Text>:null/);
 assert.match(manual,/\{durableExportEnabled\?<AccountExportJobs\b/);
 assert.match(manual,/supabase\.from\("privacy_requests"\)\.insert\(payload\)\.setHeader\("Authorization", "Bearer "\+token\)/);
});
test("native manual intake clearly distinguishes a request from fulfillment in all supported locales",()=>{
 const expected={
  en:["does not complete your export","only selected records"],
  es:["no completa la exportación","solo incluyen algunos registros"],
  fr:["ne termine pas l’exportation","qu’une partie des données"],
  de:["nicht abgeschlossen","nur ausgewählte Datensätze"],
  tr:["dışa aktarmayı tamamlamaz","yalnızca seçili kayıtları"],
  pt:["não conclui a exportação","apenas alguns registos"],
  it:["non completa l’esportazione","solo alcuni dati"],
  el:["δεν ολοκληρώνει την εξαγωγή","μόνο επιλεγμένα αρχεία"],
  ar:["لا يُكمل التصدير","سجلات محددة فقط"],
  ru:["не завершает экспорт","только отдельные записи"],
  az:["ixracı tamamlamır","yalnız seçilmiş qeydlər"],
  pl:["nie kończy eksportu","tylko wybrane dane"],
  zh:["不代表已完成导出","仅包含部分记录"],
  ja:["エクスポートは完了しません","一部の記録のみ"],
  sr:["не завршава извоз","само одабране записе"],
  fi:["ei viimeistele tietojen vientiä","vain osan tiedoista"],
  he:["לא משלימה את הייצוא","רשומות נבחרות בלבד"],
  lt:["eksportas neužbaigiamas","tik pasirinkti įrašai"],
  uk:["не завершує експорт","лише вибрані записи"],
 };
 assert.deepEqual(Object.keys(expected).sort(),Object.keys(nativeLanguageCopy).sort());
 for(const [locale,[incomplete,selected]] of Object.entries(expected)){
  const warning=privacySettingsText(locale,"exportReview");
  assert.ok(warning.includes(incomplete),locale+" must explain incomplete fulfillment");
  assert.ok(warning.includes(selected),locale+" must explain selected-record coverage");
  if(locale!=="en")assert.notEqual(warning,privacySettingsText("en","exportReview"));
 }
});

test("v7 readers validate authored-only DM payloads across the shared web and native contract",async()=>{
 const scope="owned-records-v7-basic-dm",section="basic_dm_sent_messages";
 const data={id:other,body:"Own sent message 🏀",created_at:"2026-12-14T00:00:00.123456+00:00"};
 const job={...base,scope,state:"ready"};
 const snapshot={...base,scope,rows:[{ordinal:1,section,data}],next_after:null};
 assert.deepEqual(validateExportResponse(job,"status",id,0,now),{kind:"job",value:job});
 assert.deepEqual(validateExportResponse(snapshot,"download",id,0,now),{kind:"page",value:snapshot});
 assert.deepEqual(await requestDurableExport("https://fixture.invalid","fixture","download",id,0,new AbortController().signal,async()=>Response.json(snapshot)),{kind:"page",value:snapshot});
 for(const bad of [
  {...data,conversation_id:id},{...data,recipient_id:id},{...data,read_at:expiry},
  {...data,id:"none"},{...data,body:" "},{...data,body:"🏀".repeat(2001)},
  {...data,created_at:"2026-12-14"},{...data,created_at:"BAD"}
 ])assert.throws(()=>validateExportResponse({...snapshot,rows:[{ordinal:1,section,data:bad}]},"download",id,0,now));
 assert.throws(()=>validateExportResponse({...snapshot,rows:[{ordinal:1,section:"basic_dm_received_messages",data}]},"download",id,0,now));
 for(const otherScope of ["owned-records-v1","owned-records-v6-premium-badges","owned-records-v9-comment-media"]){
  assert.throws(()=>validateExportResponse({...snapshot,scope:otherScope},"download",id,0,now,true));
 }
 assert.throws(()=>validateExportResponse({...snapshot,complete:true},"download",id,0,now));
 assert.ok(read("app/api/account/export-job/route.ts").includes("const parsed=validateExportResponse(result.data"));
});

test("private chat export requires explicit scope support and excludes storage locators",async()=>{
 const scope="owned-records-v10-private-chat";
 const rows=[
  {ordinal:1,section:"basic_dm_sent_messages",data:{id:other,body:"",created_at:expiry}},
  {ordinal:2,section:"basic_dm_attachment_metadata",data:{message_id:other,kind:"photo",bytes:42,duration_seconds:null,created_at:expiry}},
 ];
 const snapshot={...base,scope,row_count:2,rows,next_after:null};
 assert.throws(()=>validateExportResponse(snapshot,"download",id,0,now));
 assert.deepEqual(validateExportResponse(snapshot,"download",id,0,now,false,true),{kind:"page",value:snapshot});
 const expanded=structuredClone(snapshot);
 Object.assign(expanded.rows[1].data,{width:640,height:480});
 expanded.rows.push({ordinal:3,section:"account_scope_v10_receipt",data:{scope,account_wide_complete:true}},{ordinal:4,section:"volume01_rewards",data:{days:[]}});expanded.row_count=4;
 assert.deepEqual(validateExportResponse(expanded,"download",id,0,now,false,true),{kind:"page",value:expanded});
 const badDimensions=structuredClone(expanded);badDimensions.rows[1].data.width=0;assert.throws(()=>validateExportResponse(badDimensions,"download",id,0,now,false,true));
 const missingDimension=structuredClone(expanded);delete missingDimension.rows[1].data.height;assert.throws(()=>validateExportResponse(missingDimension,"download",id,0,now,false,true));
 const nonV10Receipt={...base,row_count:1,next_after:null,rows:[{ordinal:1,section:"account_scope_v10_receipt",data:{scope}}]};assert.throws(()=>validateExportResponse(nonV10Receipt,"download",id,0,now));
 const invalid=structuredClone(snapshot);invalid.rows[1].data.storage_path="private";
 assert.throws(()=>validateExportResponse(invalid,"download",id,0,now,false,true));
 let header;
 await requestDurableExport("https://fixture.invalid","fixture","download",id,0,new AbortController().signal,
  async(_url,init)=>{header=init.headers["x-hoopcheck-export-scope"];return Response.json(snapshot);},false,true);
 assert.equal(header,scope);
});


// Exercise the real route with a local authenticated client stub. No network or jobs.
const routeNative={};
new Function("exports",ts.transpileModule(read("apps/mobile/src/native/accountExport.ts"),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText)(routeNative);
function exportRouteFixture(flags={},replyScope="owned-records-v5-comment-checks",afterRpc=()=>{}){
 const env={ACCOUNT_EXPORT_FULFILLMENT_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture",...flags};
 const calls=[];
 const client={
  auth:{
   getUser:async()=>({data:{user:{id,email_confirmed_at:expiry,is_anonymous:false}},error:null}),
   getClaims:async()=>({data:{claims:{sub:id,role:"authenticated"}},error:null})
  },
  rpc:(name,args)=>({abortSignal:async()=>{
   if(name==="confirm_active_account_session")return {data:true,error:null};
   calls.push([name,args]);afterRpc(env);
   return {data:{id,scope:replyScope,complete:false,state:"ready",row_count:1,expires_at:expiry},error:null};
  }})
 };
 const deps={
  "next/server":{NextResponse:{json:(body,options)=>Response.json(body,options)}},
  "@supabase/supabase-js":{createClient:()=>client},
  "../../../../apps/mobile/src/native/accountExport":routeNative,
  "../../../../lib/server/account-export-input":{readBoundedExportJson:request=>request.json()},
  "../../../../lib/auth/mfa-core":{assuranceForVerifiedUser:()=>({required:false})}
 };
 const code=ts.transpileModule(read("app/api/account/export-job/route.ts"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
 }).outputText;
 const mod={};new Function("require","exports","process",code)(name=>{
  if(!Object.hasOwn(deps,name))throw Error("Unexpected route dependency: "+name);
  return deps[name];
 },mod,{env});
 return {calls,post:scope=>mod.POST(new Request("https://fixture.invalid/api/account/export-job",{
  method:"POST",headers:{"content-type":"application/json",authorization:"Bearer fixture",
   ...(scope?{"x-hoopcheck-export-scope":scope}:{})},
  body:JSON.stringify({action:"status",job:id,after:0})
 }))};
}
test("V10 admission never falls back to a legacy export",async()=>{
 const v10="owned-records-v10-private-chat";
 const held=exportRouteFixture();
 assert.equal((await held.post(v10)).status,503);
 assert.deepEqual(held.calls,[]);
 const live=exportRouteFixture({ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED:"true"},v10);
 assert.equal((await live.post(v10)).status,200);
 assert.equal(live.calls[0][0],"account_export_job_v10");
 assert.equal(live.calls[0][1].p_supported_scope,v10);
 const draining=exportRouteFixture({ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED:"true"});
 assert.equal((await draining.post(v10)).status,200);
 assert.equal(draining.calls[0][0],"account_export_job_v10");
 const wrong=exportRouteFixture({ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED:"true"},"owned-records-v1");
 assert.equal((await wrong.post(v10)).status,503);
 const revoked=exportRouteFixture({ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED:"true"},v10,env=>{
  env.ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED="false";
 });
 assert.equal((await revoked.post(v10)).status,403);
});
test("legacy and V9 requests retain their separate export routes",async()=>{
 const legacy=exportRouteFixture({ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED:"true"});
 assert.equal((await legacy.post(null)).status,200);
 assert.equal(legacy.calls[0][0],"account_export_job");
 const v9=exportRouteFixture({ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED:"true"},"owned-records-v9-comment-media");
 assert.equal((await v9.post("owned-records-v9-comment-media")).status,200);
 assert.equal(v9.calls[0][0],"account_export_job_v9");
 const denied=exportRouteFixture({ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED:"true"},"owned-records-v10-private-chat");
 assert.equal((await denied.post(null)).status,503);
});
