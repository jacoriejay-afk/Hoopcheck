import {createHash} from 'node:crypto';

// Review-only adapter core. The event reader must return only events already
// verified with the Mux SDK and persisted by the independent Test verifier.
// No SDK credentials, provider writes, new permits, file transfers, or URLs.
const provider='fake-mux-test', project='synthetic_recovery_project';
const kind='mux-upload-created-plus-exact-get-v1';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const safeId=/^[A-Za-z0-9_-]{8,120}$/;
const time=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
const is=(v,re)=>typeof v==='string'&&re.test(v);
const states=new Set(['waiting','asset_created','errored','cancelled','timed_out']);
const held=Object.freeze({state:'held_provider_outcome_unknown'});
const exact=(a,b,ks)=>a&&b&&ks.every(k=>a[k]===b[k]);
const keys=['project','provider','requestId','fence','reservedAtMs','sendBeforeMs','reconcileUntilMs'];
function valid(p, now) {
  return p?.project===project&&p.provider===provider&&is(p.requestId,uuid)&&is(p.fence,uuid)&&
    [now,p.reservedAtMs,p.sendBeforeMs,p.reconcileUntilMs].every(Number.isSafeInteger)&&
    p.reservedAtMs<=now&&p.sendBeforeMs>p.reservedAtMs&&p.reconcileUntilMs>p.sendBeforeMs&&now<p.reconcileUntilMs;
}
const isEnv=x=>x?.environmentId===provider&&x?.environmentType==='development'&&x?.environmentName==='Synthetic Mux Test';
function providerEvent(e,p,now) {
  if(e?.verified!==true||e.projectionVersion!==1||e.provider!==provider||e.project!==project||e.requestId!==p.requestId||
     e.type!=='video.upload.created'||!is(e.eventId,safeId)||!is(e.uploadId,safeId)||!is(e.createdAt,time)) return null;
  const ms=Date.parse(e.createdAt);
  // Allow one second only for truncation of a timestamp reported in seconds.
  if(!Number.isSafeInteger(ms)||ms<Math.floor(p.reservedAtMs/1000)*1000||ms>p.sendBeforeMs||ms>now) return null;
  return Object.freeze({eventId:e.eventId,uploadId:e.uploadId,createdAt:e.createdAt});
}
function exactUpload(x,p,e) {
  const a=x?.new_asset_settings;
  return x?.id===e.uploadId&&states.has(x.status)&&(x.test===undefined||x.test===true)&&
    a?.passthrough===p.requestId&&a.test===true&&a.video_quality==='basic'&&
    Array.isArray(a.playback_policies)&&a.playback_policies.length===1&&a.playback_policies[0]==='signed'&&
    (x.status==='asset_created'?is(x.asset_id,safeId):x.asset_id==null);
}
export function makeExactMuxUploadWitness({readBurn,readTestIdentity,readVerifiedEvents,getDirectUpload,now}={}) {
  if(![readBurn,readTestIdentity,readVerifiedEvents,getDirectUpload,now].every(f=>typeof f==='function')) throw Error('Missing fixed read adapters');
  return async function readWitness() {
    if(arguments.length) return held;
    try {
      const a=await readBurn();
      if(!valid(a,now())) return held;
      const p=Object.freeze(Object.fromEntries(keys.map(k=>[k,a[k]])));
      if(!isEnv(await readTestIdentity())) return held;
      const events=await readVerifiedEvents(p);
      if(!Array.isArray(events)||events.length===0||events.length>8) return held;
      const unique=new Map();
      for(const row of events){
        const event=providerEvent(row,p,now());
        if(!event) return held;
        const duplicate=unique.get(event.eventId);
        if(duplicate&&!exact(event,duplicate,['eventId','uploadId','createdAt'])) return held;
        unique.set(event.eventId,event);
      }
      if(unique.size!==1) return held;
      const [e]=unique.values();
      const x=await getDirectUpload(e.uploadId);
      if(!exactUpload(x,p,e)) return held;
      const b=await readBurn(), t=now();
      if(!valid(b,t)||!exact(p,b,keys)||!exact(e,providerEvent(events[0],p,t),['eventId','uploadId','createdAt'])) return held;
      const assetId=x.asset_id??null;
      const proofDigest=createHash('sha256').update(JSON.stringify([kind,project,provider,p.requestId,p.fence,e.eventId,e.uploadId,e.createdAt,x.status,assetId])).digest('hex');
      return Object.freeze({state:'verified_exact_upload',kind,project,provider,requestId:p.requestId,fence:p.fence,
        eventId:e.eventId,uploadId:e.uploadId,createdAt:e.createdAt,observedAtMs:t,status:x.status,assetId,proofDigest});
    } catch { return held; }
  };
}
