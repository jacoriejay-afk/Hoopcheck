import {approvedMuxRecoveryRunner,ghIssuer,ghAudience,isolatedOrigin} from "./claims.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const dec=/^[1-9][0-9]{0,19}$/;
const sha=/^[a-f0-9]{40}$/;
const fixture="2ca0d10b0af81b327e449c3df448573396cf65eb";
const json=(data,status)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export function createProtectedStopRelay({origin,verifyOidc,review,readStopPin,haltExact,now}={}){
 if(origin!==isolatedOrigin||![verifyOidc,review,readStopPin,haltExact,now].every(x=>typeof x==="function"))throw Error("Held");
 return async req=>{
  if(req.method!=="POST")return json({state:"held"},405);
  const auth=req.headers.get("authorization");
  if(!auth||auth.length>10000||!/^Bearer [-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(auth))return json({state:"held"},401);
  try{
   if(req.headers.get("content-type")!=="application/json"||!req.body)throw Error();
   const r=req.body.getReader(),utf=new TextDecoder("utf-8",{fatal:true});let n=0,s="";
   try{
    for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;if(n>256)throw Error();s+=utf.decode(value,{stream:true});}
   }finally{await r.cancel().catch(()=>{});r.releaseLock();}
   const x=JSON.parse(s+utf.decode());
   if(!x||Object.keys(x).length!==1||!uuid.test(x.reel??""))throw Error();
   const jwt=await verifyOidc(auth.slice(7),{issuer:ghIssuer,audience:ghAudience,algorithms:["RS256"]});
   if(jwt.actor_id!=="336123767"||!dec.test(jwt.run_id??"")||!sha.test(jwt.workflow_sha??""))throw Error();
   const pin=await readStopPin(x.reel,jwt.run_id,jwt.actor_id,jwt.workflow_sha);
   const eligible=()=>pin?.origin===origin&&pin.reel===x.reel&&pin.fixtureId===x.reel&&pin.project==="imgi34"&&pin.fixtureSourceSha===fixture&&
     approvedMuxRecoveryRunner(jwt,pin,now());
   if(!eligible())throw Error();
   const checked=await review(pin);
   if(!eligible()||checked?.approvedEnvironment!==true||checked.adminBypass!==false||checked.runId!==pin.runId||
      checked.workflowSha!==pin.workflowSha||checked.review?.environment_id!=="30875582125"||checked.review?.approved!==true)throw Error();
   const v=await haltExact(pin.reel,pin.runId,pin.actorId,pin.workflowSha);
   if(v?.reel!==pin.reel||v.originatingRun!==pin.runId||v.project!=="oibsppyngtbfaitlxlvl"||
     v.processingOff!==true||v.publicationOff!==true||v.newWorkOff!==true||!eligible())throw Error();
   return json({reel:pin.reel,originatingRun:pin.runId,project:v.project,processingOff:true,publicationOff:true,newWorkOff:true},200);
  }catch{return json({state:"held"},403);}
 };
}
