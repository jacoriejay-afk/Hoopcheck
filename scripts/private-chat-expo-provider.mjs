// Review-only transport. Explicit opt-in; no CLI, scheduler or production setup.
const tokenPattern=/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{16,256}\]$/;
const ticketPattern=/^[A-Za-z0-9_-]{1,128}$/;
const endpoint='https://exp.host/--/api/v2/push/';
const MAX=16384;
const uncertain=()=>({outcome:'uncertain'});
const generic=Object.freeze({title:'HoopCheck',body:'You have a new update.',data:Object.freeze({path:'/notifications'})});
async function boundedJSON(response){
 if(!response.body)throw Error('Missing provider response');
 const reader=response.body.getReader(); let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||value.byteLength>MAX-size)throw Error('Response too large');size+=value.byteLength;chunks.push(Buffer.from(value));}}
 catch(e){void reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function createExpoPrivateChatPushProvider({enabled=false,accessToken,fetcher=fetch,timeoutMs=10000}={}){
 if(enabled!==true||typeof accessToken!=='string'||accessToken.length<1||accessToken.length>4096||!/^[\x21-\x7e]+$/.test(accessToken)||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000||typeof fetcher!=='function')throw Error('Push provider unavailable');
 async function request(path,payload){
  // No secrets or provider response content in diagnostics; never redirect credentials.
  const signal=AbortSignal.timeout(timeoutMs);
  const response=await fetcher(endpoint+path,{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(payload),redirect:'error',cache:'no-store',signal});
  if(!response.ok||response.redirected||response.url&&response.url!==endpoint+path){void response.body?.cancel().catch(()=>{});throw Error('Provider response unavailable');}
  const json=await boundedJSON(response);
  if(!json||typeof json!=='object'||Array.isArray(json)||json.errors!==undefined&&(!Array.isArray(json.errors)||json.errors.length>0))throw Error('Invalid provider response');
  return json.data;
 }
 return {
  async send(input){
   if(!input||typeof input.token!=='string'||!tokenPattern.test(input.token)||!['ios','android'].includes(input.platform))throw Error('Invalid push recipient');
   // Reconstruct the payload, never forward the caller's arbitrary content or IDs.
   try{
    const data=await request('send',{to:input.token,...generic,ttl:300,...(input.platform==='android'?{channelId:'hoopchat'}:{})});
    const ticket=Array.isArray(data)?data.length===1?data[0]:null:data;
    if(!ticket||typeof ticket!=='object')return uncertain();
    if(ticket.status==='ok'&&typeof ticket.id==='string'&&ticketPattern.test(ticket.id)&&ticket.details===undefined)return {outcome:'accepted',ticketId:ticket.id};
    if(ticket.status==='error'&&ticket.id===undefined){
     if(ticket.details?.error==='DeviceNotRegistered')return {outcome:'invalid_token'};
     if(ticket.details?.error==='MessageRateExceeded')return {outcome:'not_accepted'};
    }
    return uncertain();
   }catch{return uncertain();}
  },
  async readReceipt(ticketId){
   if(typeof ticketId!=='string'||!ticketPattern.test(ticketId))throw Error('Invalid receipt identifier');
   try{
    const data=await request('getReceipts',{ids:[ticketId]});
    if(!data||typeof data!=='object'||Array.isArray(data))return 'uncertain';
    if(!Object.hasOwn(data,ticketId))return 'pending';
    const receipt=data[ticketId];
    if(receipt?.status==='ok')return 'handed_off';
    if(receipt?.status==='error'&&receipt.details?.error==='DeviceNotRegistered')return 'invalid_token';
    if(receipt?.status==='error')return 'failed';
    return 'uncertain';
   }catch{return 'uncertain';}
  }
 };
}
