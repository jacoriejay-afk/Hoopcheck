import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const src = await readFile(new URL("../lib/hoopfeed/private-story-reply.ts",import.meta.url),"utf8");
const code = stripTypeScriptTypes(src);
const load = (unique) => import("data:text/javascript;charset=utf-8,"+encodeURIComponent(code+"\n//"+unique));
const [owner,author,story,request,message,third] = Array.from({length:6},(_,n)=>"00000000-0000-4000-8000-"+String(n+1).padStart(12,"0"));
const scope={owner,author,story,expiresAt:new Date(Date.now()+120000).toISOString()};
const thread={id:request,requester_id:owner,player_id:author,status:"accepted"};
const signal=new AbortController().signal;
function fixture({rows=[thread],receipt=message,error=null,switchOnSend=false,identity=owner}={}) {
  const calls=[];
  let member=owner;
  function q(kind){
    const b={select(...a){calls.push(["select",...a]);return b;},eq(...a){calls.push(["eq",...a]);return b;},
      or(...a){calls.push(["or",...a]);return b;},limit(...a){calls.push(["limit",...a]);return b;},
      setHeader(...a){calls.push(["header",...a]);return b;},
      abortSignal(s){assert.equal(s.aborted,false);calls.push(["signal",kind]);return b;},
      then(resolve,reject){
        if(kind==="write"&&switchOnSend)member=third;
        return Promise.resolve(kind==="read"?{data:rows,error:null}:{data:receipt,error}).then(resolve,reject);
      },
    };
    return b;
  }
  return {calls, client:{
    auth:{getSession:async()=>({data:{session:{user:{id:member},access_token:member===owner?"test-signed":"other-signed"}},error:null}),
      getUser:async token=>{calls.push(["validate",token]);return {data:{user:{id:identity}},error:null};}},
    from:(name)=>{calls.push(["from",name]);assert.equal(name,"player_contact_requests");return q("read");},
    rpc:(name,args)=>{calls.push(["rpc",name,args]);assert.equal(name,"reply_to_story_via_accepted_hoopchat");return q("write");},
  }};
}
delete process.env.EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED;
delete process.env.NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED;
{
 const {privateStoryReplyClient}=await load("off"),f=fixture();
 assert.equal(await privateStoryReplyClient(f.client,"native").accepted(scope,signal),null);
 await assert.rejects(privateStoryReplyClient(f.client,"web").send({...scope,request},{id:message,body:"Good game"},signal));
 assert.deepEqual(f.calls,[]);
}
process.env.EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED="true";
process.env.NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED="true";
const {privateStoryReplyClient}=await load("on");
for(const platform of ["native","web"]){
 const f=fixture(),client=privateStoryReplyClient(f.client,platform);
 const result=await client.accepted(scope,signal);
 assert.deepEqual(result,{...scope,request});
 assert.equal(await client.send(result,{id:message,body:" Good game "},signal),message);
 assert.deepEqual(f.calls.filter(c=>c[0]==="rpc"),[["rpc","reply_to_story_via_accepted_hoopchat",{p_story_id:story,p_request_id:request,p_message_id:message,p_body:"Good game"}]]);
 assert.equal(f.calls.filter(c=>c[0]==="header" && c[1]==="Authorization"&& c[2]==="Bearer test-signed").length,2);
}
for(const rows of [[],[thread,{...thread,id:third}]])assert.equal(await privateStoryReplyClient(fixture({rows}).client,"native").accepted(scope,signal),null);
for(const reason of [{"rows":[{...thread,status:"pending"}]},{"rows":[{...thread,player_id:third}]},{"identity":third}]){
 const f=fixture(reason);
 await assert.rejects(privateStoryReplyClient(f.client,"native").accepted(scope,signal));
 assert.ok(!f.calls.some(c=>c[0]==="rpc"));
}
for(const opts of [{receipt:null},{receipt:third},{error:{code:"42501"}},{switchOnSend:true}]){
 const f=fixture(opts);
 await assert.rejects(privateStoryReplyClient(f.client,"native").send({...scope,request},{id:message,body:"Good game"},signal));
 assert.equal(f.calls.filter(c=>c[0]==="rpc").length,1);
}
const abort=new AbortController();abort.abort();
for(const [badDraft,badScope,badSignal] of [
 [{id:message,body:" ".repeat(2001)},scope,signal],
 [{id:message,body:"Good game"},{...scope,expiresAt:new Date(0).toISOString()},signal],
 [{id:message,body:"Good game"},scope,abort.signal],
]){
 const f=fixture();
 await assert.rejects(privateStoryReplyClient(f.client,"web").send({...badScope,request},badDraft,badSignal));
 assert.deepEqual(f.calls,[]);
}
console.log("PASS disabled, signed accepted-pair, exact RPC, mismatched/expired/switched/aborted private Story reply paths");
