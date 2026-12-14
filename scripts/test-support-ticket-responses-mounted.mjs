import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {createRequire} from "node:module";
import {test} from "node:test";
const root=fileURLToPath(new URL("../",import.meta.url));
const require=createRequire(root+"/package.json");
const fixtureRoot=process.env.HOOPCHECK_REACT_FIXTURE_ROOT;
if(!fixtureRoot?.startsWith("/"))throw Error("Supply an isolated React + react-test-renderer dependency root; this fixture never uses a hosted service.");
const fixtureRequire=createRequire(resolve(fixtureRoot,"package.json"));
const React=fixtureRequire("react"),{create,act}=fixtureRequire("react-test-renderer"),ts=require("typescript");
const transpile=path=>ts.transpileModule(readFileSync(root+"/"+path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const helper={};
new Function("exports",transpile("apps/mobile/src/native/supportTicketMessages.ts"))(helper);
const uuid=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const staff=uuid(1),owner=uuid(2),ticketId=uuid(3),foreign=uuid(4);
let actor=staff;const rows=[],writes=[];
const session=()=>({data:{session:{user:{id:actor},access_token:"fixture-"+actor}},error:null});
const supabase={
 auth:{getSession:async()=>session()},
 rpc(name){
  assert.equal(name,"is_current_user_admin_or_moderator");
  const q={setHeader(k,v){assert.equal(v,"Bearer fixture-"+actor);return q;},abortSignal(){return q;},then(r){return Promise.resolve({data:actor===staff,error:null}).then(r);}};
  return q;
 },
 from(table){
  assert.equal(table,"support_ticket_messages");
  let inserted=null;const criteria={};
  const q={select(){return q;},setHeader(k,v){assert.equal(v,"Bearer fixture-"+actor);return q;},eq(k,v){criteria[k]=v;return q;},
   order(){return q;},limit(n){assert.equal(n,31);return q;},abortSignal(){return q;},insert(row){inserted=row;return q;},
   async single(){
    assert.equal(actor,staff);assert.equal(inserted.author_id,staff);assert.equal(inserted.ticket_id,ticketId);
    writes.push(inserted);rows.push({...inserted,created_at:new Date().toISOString()});
    return {data:null,error:"fixture lost insert acknowledgment"};
   },
   async maybeSingle(){
    assert.equal(criteria.author_id,staff);
    const row=rows.find(x=>x.id===criteria.id&&x.ticket_id===criteria.ticket_id&&x.author_id===criteria.author_id);
    return {data:row??null,error:null};
   },
   then(resolve,reject){
    assert.ok(criteria.ticket_id===ticketId||criteria.ticket_id===foreign);
    return Promise.resolve({data:rows.filter(row=>row.ticket_id===criteria.ticket_id),error:null}).then(resolve,reject);
   },
  };return q;
 },
};
const mod={};
new Function("require","exports",transpile("components/SupportTicketThread.tsx"))(name=>{
 if(name==="react")return React;
 if(name==="react/jsx-runtime")return fixtureRequire(name);
 if(name.endsWith("/support-ticket-messages"))return helper;
 if(name.endsWith("/supabase"))return {supabase};
 if(name.endsWith("/readDeadline"))return {readWithDeadline:fn=>fn()};
 throw Error(name);
},mod);
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test("mounted actual staff and requester widgets share saved response but never cross ticket",async()=>{
 let view;const C=mod.default;
 const mount=async (subject,role)=>{
  actor=role?staff:owner;
  const scope={active:true,matches:id=>id===actor};
  await act(async()=>{view=create(React.createElement(C,{ticketId:subject,requesterId:owner,staff:role,scope}));});
 };
 const button=text=>view.root.findAllByType("button").find(el=>el.props.children===text);
 const contains=text=>view.root.findAllByType("p").some(el=>el.props.children===text);
 const close=async()=>{await act(async()=>view.unmount());};
 await mount(ticketId,true);
 await act(async()=>view.root.findByType("textarea").props.onChange({target:{value:"We have scheduled your review."}}));
 await act(async()=>button("Send private response").props.onClick());
 assert.equal(writes.length,1);
 assert.ok(contains("Response saved on this ticket."));
 assert.ok(contains("We have scheduled your review."));
 await close();
 await mount(ticketId,false);
 assert.equal(view.root.findAllByType("textarea").length,0);
 assert.ok(contains("We have scheduled your review."));await close();
 await mount(foreign,false);
 assert.ok(!contains("We have scheduled your review."));
 assert.ok(contains("No responses on this ticket."));await close();
});
