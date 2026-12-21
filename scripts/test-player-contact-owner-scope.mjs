import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const {default:ts}=await import(process.env.CONTACT_SCOPE_TYPESCRIPT||"typescript");
const source=readFileSync(new URL("../components/PlayerContactButton.tsx",import.meta.url),"utf8");
const {outputText,diagnostics}=ts.transpileModule(source,{fileName:"PlayerContactButton.tsx",reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}});
assert.deepEqual(diagnostics.map(x=>x.messageText),[]);
const deferred=()=>{let finish;const promise=new Promise(resolve=>{finish=resolve;});return {promise,finish};};
const next=async()=>{for(let i=0;i<14;i++)await Promise.resolve();};
const owner="00000000-0000-4000-8000-000000000001";
const second="00000000-0000-4000-8000-000000000002";
const player="00000000-0000-4000-8000-000000000003";
const stranger="00000000-0000-4000-8000-000000000004";
const row=(requester=owner,target=player,status="pending")=>({id:"private-request-1",requester_id:requester,player_id:target,status,message:"previous private request",created_at:"2030-01-01T00:00:00Z"});
const receipt=(data)=>({data,error:null});
function fixture(){
 const app={session:null,initial:null,ownerRequestedRow:null,mutation:null,reads:[],authVerificationTokens:[],channels:[],deletedChannels:[],auth:[],timers:new Map(),timerN:0};
 let state=[],refs=[],effects=[],cursor=[0,0,0],pending=null,display=null,props={playerId:player};
 const depsEqual=(a,b)=>a?.length===b?.length&&a?.every((v,i)=>Object.is(v,b[i]));
 const effect=(callback,deps)=>{
  const id=cursor[2]++,old=effects[id];
  if(!old||!depsEqual(old.deps,deps)){
   pending.push(()=>{old?.cleanup?.();effects[id]={deps,cleanup:callback()};});
  }
 };
 const react={useEffect:effect,useLayoutEffect:effect,
  useState(initial){const id=cursor[0]++;if(!(id in state))state[id]=initial;return [state[id],v=>{state[id]=typeof v==="function"?v(state[id]):v}];},
  useRef(initial){const id=cursor[1]++;if(!(id in refs))refs[id]={current:initial};return refs[id];},
 };
 const jsx=(type,props)=>({type,props:props??{}});
 const supabase={auth:{
  getSession:async()=>receipt({session:app.session}),
  getUser:async token=>{app.authVerificationTokens.push(token);return receipt({user:app.session?.access_token===token?app.session.user:null});},
  onAuthStateChange(callback){app.auth.push(callback);return {data:{subscription:{unsubscribe(){app.auth=app.auth.filter(c=>c!==callback);}}}};},
 },
 from(table){
  const info={table,verb:"select",bearer:null,payload:null};
  const API={
   select(){return this},eq(){return this},or(){return this},order(){return this},
   insert(payload){info.verb="insert";info.payload=payload;return this},
   update(payload){info.verb="update";info.payload=payload;return this},
   setHeader(key,value){assert.equal(key,"Authorization");info.bearer=value;return this},
   maybeSingle(){return action()},single(){return action()},then(a,b){return action().then(a,b)},
  };
  const action=()=>{
   app.reads.push({...info});
   if(info.verb!=="select"&&app.mutation)return app.mutation.promise;
   if(table==="profiles")return Promise.resolve(receipt({account_type:"player"}));
   if(table==="player_contact_requests")return Promise.resolve(receipt(app.ownerRequestedRow));
   if(table==="player_contact_messages")return Promise.resolve(receipt([]));
   throw Error("unexpected source table "+table);
  };
  return API;
 },
 channel(name){return {on(_event,_filter,callback){this.callback=callback;return this;},subscribe(){app.channels.push({name,callback:this.callback,channel:this});return this}};},
 removeChannel(channel){app.deletedChannels.push(channel);return Promise.resolve();}
 };
 const exports={};
 const require=id=>({
  react,"react/jsx-runtime":{jsx,jsxs:jsx},"next/link":"Link",
  "../lib/supabase":{supabase},
  "../lib/auth/mfa-core":{sessionIdOf:token=>token.split("/")[1]??null},
  "../lib/billing/client-membership":{getEffectiveMembership:async()=>receipt({tier:"pro"})},
  "../lib/membership-tier":{getHoopCheckEntitlements:()=>({canUseAskPlayer:true})},
 }[id]??(()=>{throw Error("unexpected module "+id)})());
 new Function("require","exports","setTimeout","clearTimeout",outputText)(require,exports,
  task=>{const n=++app.timerN;app.timers.set(n,task);return n;},id=>app.timers.delete(id));
 function render(p=props){
  props=p;cursor=[0,0,0];pending=[];display=exports.default(props);
  for(const commit of pending)commit();
  return display;
 }
 const walk=t=>!t||typeof t!=="object"?[]:[t,...[t.props?.children].flat(Infinity).flatMap(walk)];
 const text=t=>t==null?"":typeof t==="string"?t:typeof t==="object"?[t.props?.children].flat(Infinity).map(text).join(""):"";
 const button=label=>{const b=walk(render()).find(t=>t.type==="button"&&text(t).includes(label));assert.ok(b,"Expected "+label);return b;};
 function notify(session,event=session?"SIGNED_IN":"SIGNED_OUT"){
  app.session=session;for(const callback of [...app.auth])callback(event,session);
 }
 const session=(id,slug,token="first")=>({user:{id},access_token:id+"/"+slug+"/"+token});
 async function tick(){
  const jobs=[...app.timers.values()];app.timers.clear();
  for(const task of jobs)task();await next();render();
 }
 render();
 return {...app,state:app,render,button,notify,session,tick,text:()=>text(render()),walk:()=>walk(render()),m:()=>app.reads.filter(c=>c.verb!=="select")};
}
test("keeps a signed exact-scope pending receipt and uses the original Bearer",async()=>{
 const f=fixture();const s=f.session(owner,"stable");f.notify(s);await f.tick();
 const d=deferred();f.state.mutation=d;
 f.button("Send Player Request").props.onClick();await next();
 assert.equal(f.m().length,1);assert.equal(f.m()[0].bearer,"Bearer "+s.access_token);
 assert.deepEqual(f.authVerificationTokens,[s.access_token]);
 d.finish(receipt(row()));await next();
 assert.match(f.text(),/Player request pending/);
});
test("discard a prior owner's late pending receipt or raw error on sign-out",async()=>{
 for(const response of [receipt(row()),{data:null,error:{message:"previous private error"}}]){
  const f=fixture();f.notify(f.session(owner,"stable"));await f.tick();const d=deferred();f.state.mutation=d;
  f.button("Send Player Request").props.onClick();await next();assert.equal(f.m().length,1);
  f.notify(null);assert.equal(f.text(),"");
  d.finish(response);await next();assert.equal(f.text(),"");
 }
});
test("do not display a previous user's receipt when a new auth generation wins",async()=>{
 const f=fixture();f.notify(f.session(owner,"old"));await f.tick();const d=deferred();f.state.mutation=d;
 f.button("Send Player Request").props.onClick();await next();
 f.notify(f.session(second,"new"));await f.tick();
 d.finish(receipt(row()));await next();
 assert.match(f.text(),/Request player access/);
 assert.doesNotMatch(f.text(),/previous private request|Player request pending/);
 assert.equal(f.button("Send Player Request").props.disabled,false);
});
test("same-owner token refresh retains its draft while a different Auth session retires it",async()=>{
 const f=fixture();f.notify(f.session(owner,"stable"));await f.tick();
 f.walk().find(n=>n.type==="textarea").props.onChange({target:{value:"visible own draft"}});
 f.notify(f.session(owner,"stable","rotated"),"TOKEN_REFRESHED");await f.tick();
 assert.equal(f.walk().find(n=>n.type==="textarea").props.value,"visible own draft");
 f.notify(f.session(owner,"new-session"));await f.tick();
 assert.equal(f.walk().find(n=>n.type==="textarea").props.value,"");
});
test("target navigation and late realtime never reuse the prior accepted conversation",async()=>{
 const f=fixture();f.state.ownerRequestedRow=row(owner,player,"accepted");
 f.notify(f.session(owner,"stable"));await f.tick();assert.equal(f.channels.length,1);
 const cb=f.channels[0].callback;
 cb({new:{id:"message-1",request_id:"unrelated",sender_id:player,body:"private wrong request",created_at:"2030-01-01"}});
 assert.doesNotMatch(f.text(),/private wrong request/);
 f.render({playerId:stranger});f.state.ownerRequestedRow=null;
 cb({new:{id:"message-2",request_id:"private-request-1",sender_id:player,body:"old private history",created_at:"2030-01-01"}});
 assert.equal(f.deletedChannels.length,1);
 assert.doesNotMatch(f.text(),/old private history|Connected player/);
});
test("a recipient's late accepted response stays hidden after an account switch",async()=>{
 const f=fixture();f.render({playerId:owner});f.state.ownerRequestedRow=row(player,owner);
 f.notify(f.session(owner,"recipient"));await f.tick();const d=deferred();f.state.mutation=d;
 f.button("Accept").props.onClick();await next();
 assert.equal(f.m()[0].verb,"update");assert.equal(f.m()[0].bearer,"Bearer "+f.session(owner,"recipient").access_token);
 f.state.ownerRequestedRow=null;f.notify(f.session(second,"new"));await f.tick();
 d.finish(receipt(row(player,owner,"accepted")));await next();assert.doesNotMatch(f.text(),/Connected player|Request accepted/);
});
test("post-response signed session check catches a silent auth switch before the event",async()=>{
 const f=fixture();f.notify(f.session(owner,"old"));await f.tick();const d=deferred();f.state.mutation=d;
 f.button("Send Player Request").props.onClick();await next();
 f.state.session=f.session(second,"new");
 d.finish(receipt(row()));await next();
 assert.doesNotMatch(f.text(),/Player request pending|Contact request sent/);
});