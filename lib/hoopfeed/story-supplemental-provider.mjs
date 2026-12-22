// Candidate only. No default fetch, environment key, scheduler, or production
// entry point. A trusted future broker must supply durable reservation,
// identity, approved privacy/cost policy, and exact private-input authorization.
import {createHash} from 'node:crypto';
const MODEL='omni-moderation-latest', URL='https://api.openai.com/v1/moderations';
const hex=/^[a-f0-9]{64}$/, sha=b=>createHash('sha256').update(b).digest('hex');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const limit=128*1024;
const unavailable=input_sha256=>Object.freeze({state:'uncertain',input_sha256});
function normalize(input){
 if(input?.model!==MODEL||!hex.test(input.input_sha256??''))return null;
 const v=input.input;
 let bytes,normalized;
 if(v?.type==='text'&&typeof v.text==='string'&&v.text.trim()&&v.text.length<=4000){
  bytes=Buffer.from(v.text,'utf8');normalized={type:'text',text:v.text};
 }else if(v?.type==='image_url'&&typeof v.image_url?.url==='string'&&v.image_url.url.length<=1000030){
  const prefix='data:image/jpeg;base64,',value=v.image_url.url;
  if(!value.startsWith(prefix))return null;
  const b64=value.slice(prefix.length);bytes=Buffer.from(b64,'base64');
  if(bytes.toString('base64')!==b64||bytes.length<4||bytes.length>750000||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)return null;
  normalized={type:'image_url',image_url:{url:prefix+b64}};
 }else return null;
 return sha(bytes)===input.input_sha256?normalized:null;
}
async function parse(response){
 if(response?.status!==200||response.redirected||response.url!==URL||response.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||!response.body)throw Error('Provider unavailable');
 const len=response.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>limit))throw Error('Provider response too large');
 const reader=response.body.getReader();let size=0;const decoder=new TextDecoder('utf-8',{fatal:true});let text='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Provider response too large');text+=decoder.decode(value,{stream:true});}
  const data=JSON.parse(text+decoder.decode()),r=data?.results?.[0];
  if(!Array.isArray(data?.results)||data.results.length!==1||typeof r?.flagged!=='boolean')throw Error('Invalid response');
  return r.flagged?'review':'no_signal';
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createStorySupplementalReviewer({claim,approval,apiKey,request,reserve,settle,assertCurrent,now=Date.now}={}){
 if(!UUID.test(claim?.scan_id??'')||!UUID.test(claim?.job_id??'')||!hex.test(claim?.video_sha256??'')||
 approval?.scope!=='story-supplemental-review'||approval?.scan_id!==claim.scan_id||approval?.job_id!==claim.job_id||approval?.video_sha256!==claim.video_sha256||
 !UUID.test(approval?.permit_id??'')||!Number.isSafeInteger(approval.max_requests)||approval.max_requests<1||approval.max_requests>481||
 !Number.isFinite(Date.parse(approval.expires_at))||!Number.isFinite(Date.parse(claim.expires_at))||Date.parse(approval.expires_at)>Date.parse(claim.expires_at)||
 typeof apiKey!=='string'||!apiKey||apiKey.length>512||/\s/.test(apiKey)||![request,reserve,settle,assertCurrent,now].every(x=>typeof x==='function'))throw Error('Unapproved supplemental reviewer');
 const c=Object.freeze({...claim}),a=Object.freeze({...approval});let sequence=0,stopped=false,busy=false;
 const current=async()=>!stopped&&now()<Date.parse(a.expires_at)&&await assertCurrent(c,a)===true&&!stopped&&now()<Date.parse(a.expires_at);
 return async function review(input){
  const digest=input?.input_sha256;
  if(busy){stopped=true;return unavailable(digest);}
  busy=true;let response;
  try{
   const normalized=normalize(input);
   if(!normalized||!await current()||sequence>=a.max_requests)throw Error('Review held');
   const step=++sequence;
   const reservation=Object.freeze({permit_id:a.permit_id,job_id:c.job_id,scan_id:c.scan_id,video_sha256:c.video_sha256,sequence:step,input_sha256:digest,input_type:normalized.type});
   if(await reserve(reservation)!==true||!await current())throw Error('Reservation held');
   response=await request(URL,{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({model:MODEL,input:[normalized]}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
   const state=await parse(response);
   if(!await current())throw Error('Review stale');
   const receipt_sha256=sha(Buffer.from(JSON.stringify({...reservation,state})));
   if(await settle(Object.freeze({...reservation,state,receipt_sha256}))!==true||!await current())throw Error('Settlement unconfirmed');
   if(state==='review')stopped=true;
   return Object.freeze({state,input_sha256:digest});
  }catch{stopped=true;return unavailable(digest);}
  finally{busy=false;await response?.body?.cancel().catch(()=>{});}
 };
}

// Native DB bridge. Query must be provided by the approved broker using the
// dedicated NOLOGIN executor role, not service-role HTTP or a general client.
export function createStorySupplementalReservation(query){
 if(typeof query!=='function')throw Error('Missing reservation connection');
 const valid=x=>UUID.test(x?.permit_id??'')&&UUID.test(x?.scan_id??'')&&UUID.test(x?.job_id??'')&&hex.test(x?.video_sha256??'')&&Number.isSafeInteger(x.sequence)&&x.sequence>=1&&x.sequence<=481&&hex.test(x?.input_sha256??'')&&['image_url','text'].includes(x.input_type);
 const params=x=>[x.permit_id,x.job_id,x.scan_id,x.video_sha256,x.sequence,x.input_sha256,x.input_type];
 const confirmed=r=>Array.isArray(r?.rows)&&r.rows.length===1&&r.rows[0]?.accepted===true;
 return Object.freeze({
  reserve:async x=>valid(x)&&confirmed(await query('select hoopcheck_story_inspection.reserve_supplemental_request($1::uuid,$2::uuid,$3::uuid,$4::text,$5::integer,$6::text,$7::text) as accepted',params(x))),
  settle:async x=>valid(x)&&['no_signal','review'].includes(x.state)&&hex.test(x.receipt_sha256??'')&&confirmed(await query('select hoopcheck_story_inspection.settle_supplemental_request($1::uuid,$2::uuid,$3::uuid,$4::text,$5::integer,$6::text,$7::text,$8::text,$9::text) as accepted',[...params(x),x.state,x.receipt_sha256]))
 });
}
