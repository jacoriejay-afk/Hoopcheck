import "server-only";
import { timingSafeEqual } from "node:crypto";
import { parseAuthenticatedPlayNotification } from "./rtdn";

const hex=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const reply=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
export type ProductionPlayJob={
 id:number;lease:string;fingerprint:string;owner:string;accountId:string;
 productId:string;basePlanId:string;credentialVersion:1;credentialEnvelope:string;
};
export type ProductionPlayObservation={
 productId:string;basePlanId:string;state:"entitled"|"inactive";periodEnd:string;autoRenew:boolean|null;
};
export function playWorkerAuthorized(value:string|null,key:string):boolean {
 return /^[a-f0-9]{64}$/.test(key)&&!!value&&/^Bearer [a-f0-9]{64}$/.test(value)
   &&timingSafeEqual(Buffer.from(value.slice(7)),Buffer.from(key));
}
async function boundedJson(request:Request):Promise<unknown>{
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??"")||Number(request.headers.get("content-length"))>65536||!request.body)throw Error();
 const reader=request.body.getReader();let size=0;const chunks:Uint8Array[]=[];
 try{for(;;){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>65536){await reader.cancel();throw Error();}chunks.push(v.value);}}finally{reader.releaseLock();}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}
export function createProductionPlayNotifications(p:{
 enabled():boolean; authenticate(authorization:unknown):Promise<void>;
 subscription:string;workerKey:string;fingerprint(token:string):string;now():number;
 enqueue(subscription:string,messageId:string,fingerprint:string):Promise<boolean>;
 lease():Promise<ProductionPlayJob|null>;open(job:ProductionPlayJob):string;
 accountId(owner:string):string;
 observe(owner:string,token:string):Promise<ProductionPlayObservation|null>;
 finish(job:ProductionPlayJob,result:ProductionPlayObservation|null):Promise<boolean>;
}){
 return {
  async push(request:Request){
   if(!p.enabled())return reply(503);
   if(request.method!=="POST")return reply(405);
   try{await p.authenticate(request.headers.get("authorization"));}catch{return reply(401);}
   if(!p.enabled())return reply(503);
   let event:ReturnType<typeof parseAuthenticatedPlayNotification>;
   try{event=parseAuthenticatedPlayNotification(await boundedJson(request),p.subscription,p.now());}catch{return reply(400);}
   if(event.kind!=="refresh")return reply(204);
   try{
    const fingerprint=event.token?p.fingerprint(event.token):"";
    if(!hex.test(fingerprint)||!p.enabled())return reply(503);
    return reply(await p.enqueue(p.subscription,event.messageId,fingerprint)?204:503);
   }catch{return reply(503);}
  },
  async work(request:Request){
   if(!p.enabled())return reply(503);
   if(request.method!=="POST")return reply(405);
   if(!playWorkerAuthorized(request.headers.get("authorization"),p.workerKey))return reply(401);
   let job:ProductionPlayJob|null=null;
   try{
    job=await p.lease();
    if(!job)return reply(204);
    if(!Number.isSafeInteger(job.id)||job.id<=0||!uuid.test(job.lease)||!uuid.test(job.owner)||!hex.test(job.fingerprint)||job.credentialVersion!==1||job.accountId!==p.accountId(job.owner)||!p.enabled())throw Error();
    const token=p.open(job);
    if(p.fingerprint(token)!==job.fingerprint||!p.enabled())throw Error();
    const result=await p.observe(job.owner,token);
    if(!p.enabled()||!result||job.productId!==result.productId||job.basePlanId!==result.basePlanId)throw Error();
    return reply(await p.finish(job,result)?204:503);
   }catch{
    if(job&&p.enabled())try{await p.finish(job,null);}catch{}
    return reply(503);
   }
  }
 };
}
