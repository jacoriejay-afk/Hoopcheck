// Default-dark provider-delivered receipt verifier. No fetch, DB access or email send.
// The raw body and recipient are never returned or logged.
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const email=/^[^\s@<>(),;:\x00-\x1f\x7f]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/;
export const completionSender='privacy@hoopcheck.online';
export const completionSubject='An update on your HoopCheck account deletion';
export const completionTag='hoopcheck_deletion_delivery';
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
function key(raw) {
 if(typeof raw!=='string'||!raw.startsWith('whsec_'))return null;
 const b64=raw.slice(6);
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))return null;
 const b=Buffer.from(b64,'base64');
 return b.length>=16&&b.length<=64&&b.toString('base64')===b64?b:null;
}
function signature(s){
 if(typeof s!=='string'||s.length>512||!/^(?:v1,[A-Za-z0-9+/]{43}=)(?: v1,[A-Za-z0-9+/]{43}=){0,3}$/.test(s))return [];
 return s.split(' ').map(x=>x.slice(3)).filter(x=>Buffer.from(x,'base64').toString('base64')===x).map(x=>Buffer.from(x,'base64'));
}
const iso=x=>typeof x==='string'&&x.length<=40&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
export function verifyCompletionDelivered({enabled,secret,raw,headers,now=Date.now()}) {
 if(enabled!==true)return {state:'disabled'};
 try{
  const k=key(secret);if(!k||!Buffer.isBuffer(raw)||raw.length===0||raw.length>8192||!(headers instanceof Headers)||!Number.isSafeInteger(now))return {state:'reject'};
  const id=headers.get('svix-id'),ts=headers.get('svix-timestamp'),sigs=signature(headers.get('svix-signature'));
  if(!id||!/^msg_[A-Za-z0-9]{10,128}$/.test(id)||!ts||!/^\d{1,12}$/.test(ts)||!sigs.length||Math.abs(now-Number(ts)*1000)>300000)return {state:'reject'};
  const expected=createHmac('sha256',k).update(id+'.'+ts+'.','utf8').update(raw).digest();
  if(!sigs.some(x=>timingSafeEqual(expected,x)))return {state:'reject'};
  // Reject lossy UTF-8 transformation; only parse after authenticating exact bytes.
  const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||payload.type!=='email.delivered')return {state:'ignore'};
  const d=payload.data;
  if(!d||typeof d!=='object'||Array.isArray(d)||!d.tags||typeof d.tags!=='object'||Array.isArray(d.tags)||!Object.hasOwn(d.tags,completionTag))return {state:'ignore'};
  const tag=d.tags[completionTag],at=iso(payload.created_at),sent=iso(d.created_at);
  if(!uuid.test(tag)||!uuid.test(d.email_id)||d.from!==completionSender||d.subject!==completionSubject||!Array.isArray(d.to)||d.to.length!==1||typeof d.to[0]!=='string'||d.to[0].length>254||!email.test(d.to[0])||!at||!sent||Date.parse(sent)>Date.parse(at)||Date.parse(at)>now+300000)return {state:'reject'};
  return {state:'verified',claims:Object.freeze({tag:tag.toLowerCase(),provider_id:d.email_id.toLowerCase(),recipient_sha256:hash(d.to[0]),sender:completionSender,subject_sha256:hash(completionSubject),event_sha256:hash(id),event_at:at,provider_created_at:sent})};
 }catch{return {state:'reject'};}
}

// Distinct route→DB key: never injected into the sending worker.
// Canonical claims contain no address, subject text, raw event or provider body.
export function attestCompletionDelivered(claims,{key:rawKey,projectRef,now=Date.now()}) {
 if(!claims||typeof rawKey!=='string'||! /^[a-z0-9]{20}$/.test(projectRef)||!Number.isSafeInteger(now))return null;
 const k=Buffer.from(rawKey,'base64');
 if(k.length!==32||k.toString('base64')!==rawKey)return null;
 const c=claims,observed=Math.floor(now/1000);
 const fields=['hoopcheck-d5-resend-delivered-v1',projectRef,c.tag,c.provider_id,c.recipient_sha256,c.sender,c.subject_sha256,c.event_sha256,c.event_at,c.provider_created_at,String(observed)];
 if(fields.some(v=>typeof v!=='string'||v.includes('\n')))return null;
 return {p_project_ref:projectRef,p_tag:c.tag,p_provider:c.provider_id,p_recipient_sha256:c.recipient_sha256,p_sender:c.sender,p_subject_sha256:c.subject_sha256,p_event_sha256:c.event_sha256,p_event_at:c.event_at,p_provider_created_at:c.provider_created_at,p_observed:observed,p_mac:createHmac('sha256',k).update(fields.join('\n'),'utf8').digest('hex')};
}

const response=status=>new Response(null,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
async function boundedBody(request){
 const reader=request.body?.getReader();if(!reader)return null;
 const chunks=[];let length=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>8192){await reader.cancel();return null;}chunks.push(value);}return Buffer.concat(chunks,length);}catch{return null;}finally{reader.releaseLock();}
}

const productionRef='ucbdceaieyenljcwlhnj';
const fixtureRef='oibsppyngtbfaitlxlvl';
const fixtureEndpoint='https://'+fixtureRef+'.supabase.co/functions/v1/deletion-delivery-fixture';
const fixtureRecipient=/^delivered\+[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@resend\.dev$/;

// An exact simulated recipient can use the separate Test recorder for at most
// four hours. Production events continue to use the original recorder below.
async function forwardFixture(claims,env,ref,now,send){
 const recipient=env.HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_RECIPIENT;
 if(ref!==productionRef||env.HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ENABLED!=='true'||
    typeof recipient!=='string'||!fixtureRecipient.test(recipient)||
    claims.recipient_sha256!==hash(recipient))return null;

 const expires=env.HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_EXPIRES_AT;
 const deadline=Date.parse(expires??'');
 const fixtureKey=env.HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ATTESTATION_KEY;
 if(!Number.isFinite(deadline)||new Date(deadline).toISOString()!==expires||
    deadline<=now||deadline-now>4*60*60*1000||
    !fixtureKey||fixtureKey===env.ACCOUNT_DELETION_RESEND_ATTESTATION_KEY||
    fixtureKey===env.ACCOUNT_DELETION_RESEND_WEBHOOK_SECRET?.slice(6))return response(503);

 const args=attestCompletionDelivered(claims,{key:fixtureKey,projectRef:fixtureRef,now});
 if(!args)return response(503);
 try{
  const result=await send(fixtureEndpoint,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args),
   redirect:'error',signal:AbortSignal.timeout(4000),
  });
  return response(result.status===204?204:503);
 }catch{return response(503);}
}

export async function handleCompletionDelivered(request,env,record,now=Date.now(),send=fetch){
 if(env.HOOPCHECK_D5_SIGNED_DELIVERY_WEBHOOK_ENABLED!=="true")return response(404);
 if(request.method!=="POST"||request.headers.has("authorization")||request.headers.has("cookie")||request.headers.has("x-hoopcheck-dm-oidc")||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")??""))return response(400);
 const ref=env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF??"",url="https://"+ref+".supabase.co";
 if(!/^[a-z0-9]{20}$/.test(ref)||env.NEXT_PUBLIC_SUPABASE_URL!==url||env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION!=="hoopcheck-deletion-v1-owner-approved")return response(503);
 const raw=await boundedBody(request);if(!raw)return response(400);
 const proof=verifyCompletionDelivered({enabled:true,secret:env.ACCOUNT_DELETION_RESEND_WEBHOOK_SECRET??"",raw,headers:request.headers,now});
 if(proof.state==="ignore")return response(204);
 if(proof.state!=="verified")return response(401);
 const fixture=await forwardFixture(proof.claims,env,ref,now,send);
 if(fixture)return fixture;
 const args=attestCompletionDelivered(proof.claims,{key:env.ACCOUNT_DELETION_RESEND_ATTESTATION_KEY??"",projectRef:ref,now});
 if(!args||!env.SUPABASE_SERVICE_ROLE_KEY)return response(503);
 try{
  const result=await record(url,env.SUPABASE_SERVICE_ROLE_KEY,args);
  if(result==="recorded"||result==="already"||result==="ignore")return response(204);
  if(result==="pending")return response(503);
  return response(409);
 }catch{return response(503);}
}
