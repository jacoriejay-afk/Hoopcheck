import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {once} from "node:events";

// All credentials, receipts and provider responses in this fixture are synthetic.
// This starts two loopback servers. It must never use a real Supabase URL.
const uid="11111111-1111-4111-8111-111111111111";
const sid="22222222-2222-4222-8222-222222222222";
const id="33333333-3333-4333-8333-333333333333";
const now=Math.floor(Date.now()/1000);
const enc=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
const token=`${enc({alg:"HS256",typ:"JWT"})}.${enc({sub:uid,role:"authenticated",session_id:sid,exp:now+3600,amr:[{method:"password",timestamp:now}],aal:"aal1"})}.synthetic`;
const user={id:uid,email_confirmed_at:new Date().toISOString(),is_anonymous:false,factors:[]};
let outcome="valid",writes=0;
const provider=createServer(async(req,res)=>{
 try {
  assert.equal(req.headers.authorization,"Bearer "+token);
  res.setHeader("Content-Type","application/json");
  if(req.url==="/auth/v1/user"){res.end(JSON.stringify(user));return;}
  assert.equal(req.url,"/rest/v1/rpc/record_verified_account_deletion_request");
  let input="";for await(const part of req)input+=part;
  assert.deepEqual(JSON.parse(input),{p_confirm:"DELETE",p_mode:"as_soon_as_possible"});
  writes++;
  const stamp=new Date().toISOString();
  res.end(JSON.stringify([{request_id:id,request_status:"pending",requested_at:stamp,scheduled_for:outcome==="valid"?stamp:"invalid fixture receipt"}]));
 }catch(error){res.statusCode=500;res.end(JSON.stringify({message:String(error)}));}
});
provider.listen(0,"127.0.0.1");await once(provider,"listening");
const portProbe=createServer();
portProbe.listen(0,"127.0.0.1");await once(portProbe,"listening");const port=portProbe.address().port;
portProbe.close();await once(portProbe,"close");
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",String(port)],{
 env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${provider.address().port}`,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"synthetic",NEXT_TELEMETRY_DISABLED:"1",ACCOUNT_DELETION_WORKFLOW_ENABLED:"true"},
 stdio:["ignore","pipe","pipe"],
});
let logs="";
for(const stream of [child.stdout,child.stderr])stream.on("data",data=>{logs=(logs+String(data)).slice(-6000);});
try{
 const url=`http://127.0.0.1:${port}/api/account/deletion-request`;
 const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 const send=(body,provided=headers,target=url)=>fetch(target,{method:"POST",headers:provided,body:JSON.stringify(body),signal:AbortSignal.timeout(35_000)});
 for(let attempt=0;!logs.includes("Ready in")&&attempt<100;attempt++)await new Promise(r=>setTimeout(r,150));
 const confirm={confirm:"DELETE",mode:"as_soon_as_possible"};
 assert.equal((await send(confirm,{})).status,401);
 assert.equal((await send(confirm,{...headers,"Content-Type":"text/plain"})).status,400);
 assert.equal((await send({...confirm,extra:"A".repeat(700)})).status,400);
 assert.equal((await send(confirm,headers,url+"?unexpected=1")).status,400);
 assert.equal(writes,0,"invalid requests must not dispatch to the ledger");
 const good=await send(confirm);
 assert.equal(good.status,202);assert.equal((await good.json()).requestId,id);
 assert.match(good.headers.get("cache-control")||"",/no-store/);
 outcome="malformed";
 const uncertain=await send(confirm);
 assert.equal(uncertain.status,503);assert.match((await uncertain.json()).error,/could not be confirmed/);
 assert.equal(writes,2);
 console.log("PASS local account deletion HTTP: private owner receipt, malformed input blocked, ambiguous ledger response not claimed as success");
} catch(error){console.error(logs);throw error;}
finally{child.kill();provider.close();}
