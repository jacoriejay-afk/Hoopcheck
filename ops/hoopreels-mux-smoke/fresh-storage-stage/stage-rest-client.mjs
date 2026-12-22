const origin='https://oibsppyngtbfaitlxlvl.supabase.co',project='oibsppyngtbfaitlxlvl',digest='5996de502e514f3359cdf3c43f9c4e1a44b48bd2a62d9294ab6c59118e18889e',jwt=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const held=()=>Error('Exact Test stage REST operation unavailable');
export function createFreshStageClientFactory({pin,serviceKey,publishableKey,ownerToken,outsiderToken,request=fetch,now=()=>Math.floor(Date.now()/1000)}){
 const payload=t=>{if(typeof t!=='string'||!jwt.test(t))throw held();return JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString('utf8'))};
 const s=payload(serviceKey);if(s.role!=='service_role'||s.ref!==project||pin.project!==project||pin.mode!=='storage-only-stage'||pin.providerAuthority!==false||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey??''))throw held();
 for(const [t,id] of [[ownerToken,pin.owner],[outsiderToken,pin.outsider]]){const c=payload(t);if(c.sub!==id||c.iss!==origin+'/auth/v1'||c.role!=='authenticated'||c.exp<=now())throw held();}
 if(ownerToken===outsiderToken)throw held();
 const allowed=(lane,name,a)=>{
  const exact=(keys)=>Object.keys(a??{}).sort().join(',')===keys.sort().join(',');
  if(name==='my_direct_reel_draft'&&lane!=='service')return exact(['p_action','p_draft','p_bytes','p_ms','p_rights'])&&a.p_draft===pin.draft&&((a.p_action==='reserve'&&a.p_bytes===2504&&a.p_ms===1000&&a.p_rights===true)||(a.p_action==='confirm'&&a.p_bytes===null&&a.p_ms===null&&a.p_rights===false));
  if(name==='consent_my_direct_reel_processing'&&lane!=='service')return exact(['p_draft','p_rights','p_processing','p_version'])&&a.p_draft===pin.draft&&a.p_rights===true&&typeof a.p_processing==='boolean'&&a.p_version==='reel-direct-processing-v1';
  if(name==='withdraw_my_direct_reel_draft'&&lane==='owner')return exact(['p_draft'])&&a.p_draft===pin.draft;
  if(name==='record_inspected_direct_reel_subject'&&lane==='service')return exact(['p_owner','p_draft','p_storage','p_version','p_updated','p_bytes','p_sha','p_ms','p_width','p_height','p_audio'])&&a.p_owner===pin.owner&&a.p_draft===pin.draft&&a.p_bytes===2504&&a.p_sha===digest&&a.p_ms===1000&&a.p_width===320&&a.p_height===240&&a.p_audio===false&&typeof a.p_storage==='string'&&/^[a-f0-9-]{36}$/.test(a.p_storage)&&typeof a.p_version==='string'&&/^[a-f0-9-]{36}$/.test(a.p_version)&&typeof a.p_updated==='string';
  return false;
 };
 async function bounded(r,url){if(r.url!==url||r.redirected||!r.headers.get('content-type')?.startsWith('application/json')||!r.body)throw held();let n=0,buf=[];const rd=r.body.getReader();try{for(;;){const x=await rd.read();if(x.done)break;n+=x.value.byteLength;if(n>32768)throw held();buf.push(x.value)}return JSON.parse(Buffer.concat(buf).toString('utf8'));}finally{await rd.cancel().catch(()=>{});rd.releaseLock()}}
 return (url,key,options={})=>{
  if(url!==origin)throw held();const bearer=options?.global?.headers?.Authorization;
  const lane=key===serviceKey&&!bearer?'service':key===publishableKey&&bearer==='Bearer '+ownerToken?'owner':key===publishableKey&&bearer==='Bearer '+outsiderToken?'outsider':null;
  if(!lane)throw held();const token=lane==='service'?key:bearer.slice(7);
  const call=async(path,method,body)=>{const to=origin+path;const r=await request(to,{method,headers:{apikey:key,Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});const j=await bounded(r,to);if(!r.ok){if(r.status===403&&j?.code==='42501')return {data:null,error:{code:'42501'}};throw held();}return {data:j,error:null};};
  return Object.freeze({auth:Object.freeze({getUser:async t=>{if(lane==='service'||t!==token)throw held();const out=await call('/auth/v1/user','GET');return out.error?out:{data:{user:out.data},error:null}}}),rpc:async(name,args)=>{if(!allowed(lane,name,args))throw held();if(name!=='withdraw_my_direct_reel_draft'&&now()>=pin.expiresAt)throw held();return call('/rest/v1/rpc/'+name,'POST',args)}});
 }
}
