import {Buffer} from "node:buffer";
// Server-only Expo transport. Do not activate until the durable ticket schema,
// provider credentials and signed-device delivery have been independently accepted.
const sendUrl="https://exp.host/--/api/v2/push/send";
const receiptUrl="https://exp.host/--/api/v2/push/getReceipts";
export const ticketIdPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const tokenPattern=/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{16,256}\]$/;
const MAX=16384;
async function readSmall(response){
 const declared=response.headers.get("content-length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX)){await response.body?.cancel();throw Error("Provider response unavailable");}
 if(!response.body)throw Error("Provider response unavailable");
 const reader=response.body.getReader();let size=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||value.length>MAX-size){await reader.cancel();throw Error("Provider response unavailable");}size+=value.length;parts.push(value);}}
 finally{reader.releaseLock();}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));
}
export function createExpoPushProvider({accessToken,fetcher=fetch}={}){
 if(typeof accessToken!=="string"||!accessToken||accessToken.length>4096||/\s/.test(accessToken))throw Error("Expo provider not configured");
 async function request(url,body){
  const response=await fetcher(url,{method:"POST",headers:{Authorization:"Bearer "+accessToken,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(!response.ok||response.redirected){await response.body?.cancel();throw Error("Provider request unconfirmed");}
  return readSmall(response);
 }
 return {
  async send({token,platform,message}){
   if(!tokenPattern.test(token)||!["ios","android"].includes(platform)||message?.title!=="HoopCheck"||message?.body!=="You have a new update."||message?.data?.path!=="/notifications")throw Error("Invalid push input");
   // Construct the outgoing payload, rather than forwarding caller-owned data.
   const payload=await request(sendUrl,{to:token,title:"HoopCheck",body:"You have a new update.",data:{path:"/notifications"},ttl:300,...(platform==="android"?{channelId:"hoopchat"}:{})});
   if(!payload||payload.errors?.length)return "uncertain";
   const t=Array.isArray(payload.data)?payload.data.length===1?payload.data[0]:null:payload.data;
   if(t?.status==="ok"&&typeof t.id==="string"&&ticketIdPattern.test(t.id))return {status:"accepted",ticketId:t.id};
   if(t?.status==="error"&&!t.id&&t.details?.error==="DeviceNotRegistered")return "invalid_token";
   if(t?.status==="error"&&!t.id&&t.details?.error==="MessageRateExceeded")return "not_accepted";
   return "uncertain";
  },
  async receipt(ticket){
   if(typeof ticket!=="string"||!ticketIdPattern.test(ticket))throw Error("Invalid ticket");
   const payload=await request(receiptUrl,{ids:[ticket]});
   if(!payload||payload.errors?.length||!payload.data||Array.isArray(payload.data)||typeof payload.data!=="object")return "pending";
   const keys=Object.keys(payload.data);if(keys.some(k=>k!==ticket))return "pending";
   const r=payload.data[ticket];if(!r)return "pending";
   if(r.status==="ok")return "provider_received";
   if(r.status==="error"&&r.details?.error==="DeviceNotRegistered")return "invalid_token";
   if(r.status==="error")return "provider_error";
   return "pending";
  }
 };
}
