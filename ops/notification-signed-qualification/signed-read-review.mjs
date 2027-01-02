// Review-only signed client proof component. No CLI, provisioning, token logging,
// service-role use, provider delivery, or automatic hosted execution.
import assert from 'node:assert/strict';
const origin='https://oibsppyngtbfaitlxlvl.supabase.co';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tokenShape=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const safeId=v=>{if(typeof v!=='string'||!uuid.test(v))throw Error('fixture identity invalid');return v;};
const getJson=async r=>{try{return await r.json();}catch{throw Error('signed response invalid');}};
const claims=t=>{try{if(!tokenShape.test(t))throw Error();return JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString('utf8'));}catch{throw Error('signed token shape invalid');}};
function validateActor(actor,now){
 safeId(actor.owner);safeId(actor.session);const c=claims(actor.accessToken);
 if(c.sub!==actor.owner||c.session_id!==actor.session||c.role!=='authenticated'||c.aal!=='aal2'||c.iss!==origin+'/auth/v1'||!Number.isFinite(c.exp)||c.exp*1000<=now())throw Error('signed session binding invalid');
}
export async function qualifySignedRead({project,anonKey,actors,notice,fetchImpl,now=Date.now}){
 if(project!=='oibsppyngtbfaitlxlvl'||typeof fetchImpl!=='function'||typeof anonKey!=='string')throw Error('isolated transport required');
 // The approved legacy public key contract is exact; never send service credentials.
 const k=claims(anonKey);if(k.role!=='anon'||k.ref!==project)throw Error('public key binding invalid');
 if(!Array.isArray(actors)||actors.length!==3||new Set(actors.map(a=>a.slot)).size!==3||new Set(actors.map(a=>a.owner)).size!==3||new Set(actors.map(a=>a.session)).size!==3)throw Error('fixture actors invalid');
 const A=actors.find(a=>a.slot==='A'),B=actors.find(a=>a.slot==='B'),C=actors.find(a=>a.slot==='C');if(!A||!B||!C)throw Error('fixture roles invalid');
 safeId(notice.id);safeId(notice.target);
 const typeMap={dm2_message:'dm2_conversation',dm2_request:'dm2_conversation',new_follower:'follow_event',feed_post_check:'feed_post',feed_post_comment:'feed_post',feed_post_reply:'feed_post'};
 // The exact Feed receipt broker pins A->B comment, then B->A reply.
 // Do not relabel trusted actor slots or accept a caller-chosen recipient.
 const recipient=notice.type==='feed_post_reply'?A:B;
 const foreignActors=recipient===A?[B,C]:[A,C];
 if(notice.owner!==recipient.owner||!Object.hasOwn(typeMap,notice.type)||notice.targetType!==typeMap[notice.type])throw Error('fixture notice scope invalid');
 const request=async(actor,path,method='GET',body,extra={})=>{
   validateActor(actor,now);const url=new URL(path,origin);
   if(url.origin!==origin||!(url.pathname==='/auth/v1/user'||url.pathname==='/rest/v1/notifications'))throw Error('signed route invalid');
   const signal=AbortSignal.timeout(10000);let response;
   try{response=await fetchImpl(url,{method,redirect:'error',headers:{apikey:anonKey,Authorization:'Bearer '+actor.accessToken,...extra,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal});}catch{throw Error('signed transport failed');}
   if(!response.ok)throw Error('signed endpoint rejected');return response;
 };
 for(const actor of [A,B,C]){const r=await request(actor,'/auth/v1/user');const u=await getJson(r);if(u.id!==actor.owner)throw Error('Auth user binding mismatch');}
 const selection='id,target_type,target_id,notification_type,title,body,read_at,created_at';
 const path='/rest/v1/notifications?'+new URLSearchParams({select:selection,id:'eq.'+notice.id,user_id:'eq.'+recipient.owner});
 const visible=await getJson(await request(recipient,path));
 assert.ok(Array.isArray(visible)&&visible.length===1,'recipient visibility failed');
 const row=visible[0];
 if(row.id!==notice.id||row.target_id!==notice.target||row.notification_type!==notice.type||row.target_type!==notice.targetType||row.read_at!==null)throw Error('recipient source parity failed');
 for(const actor of foreignActors){const rows=await getJson(await request(actor,path));if(!Array.isArray(rows)||rows.length!==0)throw Error('foreign notification visible');}
 const count=async()=>{
   const p='/rest/v1/notifications?'+new URLSearchParams({select:'id',user_id:'eq.'+recipient.owner,read_at:'is.null'});
   const r=await request(recipient,p,'HEAD',undefined,{Prefer:'count=exact'});
   const h=r.headers.get('content-range');if(!h||!/^.*\/\d+$/.test(h))throw Error('unread count unavailable');const n=Number(h.split('/').at(-1));if(!Number.isSafeInteger(n)||n<0)throw Error('unread count invalid');return n;
 };
 const before=await count();if(before<1)throw Error('unread baseline missing');
 const patch='/rest/v1/notifications?'+new URLSearchParams({select:'id',user_id:'eq.'+recipient.owner,id:'eq.'+notice.id,read_at:'is.null'});
 // Only the recipient can mark this exact synthetic unread row. Never retry unknown writes.
 const updated=await getJson(await request(recipient,patch,'PATCH',{read_at:new Date(now()).toISOString()},{Prefer:'return=representation'}));
 if(!Array.isArray(updated)||updated.length!==1||updated[0].id!==notice.id)throw Error('mark-read parity failed');
 if(await count()!==before-1)throw Error('unread decrement mismatch');
 const reread=await getJson(await request(recipient,path));if(!Array.isArray(reread)||reread.length!==1||reread[0].read_at===null)throw Error('readback failed');
 return Object.freeze({recipient:true,foreignDenied:2,unreadDecrement:true,markRead:true});
}
