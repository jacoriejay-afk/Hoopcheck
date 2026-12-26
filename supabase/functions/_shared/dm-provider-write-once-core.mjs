import {Buffer} from 'node:buffer';
// REVIEW ONLY, transport-independent. Trusted server calls this in memory after
// exact OIDC approval and only with a genuine synthetic owner AAL2 token.
// No network, credentials, deployment, or provider-specific implementation here.
import {createHash} from 'node:crypto';
export const FIXTURE_SHA='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20';
const A='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC';
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const OPAQUE=/^[a-f0-9]{64}\/tiny[.]png$/;
const VER=/^[A-Za-z0-9._:-]{1,256}$/;
const bad=()=>{throw Error('write-once fixture held; reconcile exact operation, do not replay')};
const sha=b=>createHash('sha256').update(b).digest('hex');
const objectOK=(o,p)=>o&&UUID.test(o.id??'')&&VER.test(o.version??'')&&o.owner_id===p.owner_id&&o.path===p.path&&o.size===69&&o.mime==='image/png'&&typeof o.etag==='string'&&o.etag.length>0&&o.etag.length<=256&&o.archived_at===null&&o.is_delete_marker===false&&o.is_versioned===false;
const same=(a,b)=>['id','version','owner_id','path','size','mime','etag','archived_at','is_delete_marker','is_versioned'].every(k=>a?.[k]===b?.[k]);
// Adapter contract: provider functions run inside trusted isolated host;
// scope is derived from DB, never caller URL/path. POST uses ordinary actor JWT,
// no upsert; all cleanup functions use existing trusted server credential only.
// No caller receives media, service key, or read permit.
export function createWriteOnce({enabled=false,ledger,provider,now=Date.now}={}){
 if(enabled!==true||!ledger||!provider)return null;
 let used=false;
 return async pin=>{
  if(used||!UUID.test(pin?.permit_id??'')||!/^[1-9][0-9]{0,19}$/.test(pin.run_id??'')||!/^[a-f0-9]{40}$/.test(pin.revision??''))bad();
  used=true;const a=Buffer.from(A,'base64');let scope,completed=false,body,began=false;
  const checked=(s,state)=>{
   if(!s||s.state!==state||s.permit_id!==pin.permit_id||s.run_id!==pin.run_id||s.revision!==pin.revision||!OPAQUE.test(s.path??'')||!UUID.test(s.owner_id??'')||!UUID.test(s.owner_session_id??'')||!UUID.test(s.peer_id??'')||!UUID.test(s.peer_session_id??'')||s.peer_session_id===s.owner_session_id||s.peer_id===s.owner_id||s.project_ref!=='oibsppyngtbfaitlxlvl'||s.bucket!=='hoopcheck-dm-version-proof'||s.private!==true||s.versioning_status!=='DISABLED'||s.other_count!==0||s.path_sha256!==sha(s.path)||!Number.isSafeInteger(s.deadline)||s.deadline<=now())bad();
   if(scope&&['owner_id','owner_session_id','peer_id','peer_session_id','path','path_sha256','deadline'].some(k=>s[k]!==scope[k]))bad();
   return s;
  };
  try{
   if(a.length!==69||sha(a)!==FIXTURE_SHA)bad();
   began=true;scope=checked(await ledger.begin(pin),'uploading');
   // One request only. Lost response or thrown error -> hold, not re-fetch,
   // re-upload, delete, or infer absence. A terminal success is required.
   const uploaded=await provider.upload(scope,a);
   if(!uploaded||uploaded.terminal!==true||uploaded.ok!==true||!UUID.test(uploaded.id??'')||now()>=scope.deadline)bad();
   const fence=checked(await ledger.fence(pin,uploaded.id),'fenced');
   if(!objectOK(fence.object,scope)||fence.object.id!==uploaded.id||(uploaded.version!==undefined&&fence.object.version!==uploaded.version)||fence.writers_fenced!==true)bad();
   const o=fence.object;
   const response=await provider.read(scope,o);
   if(!response||!objectOK(response.object,scope)||!same(response.object,o)||!(response.bytes instanceof Uint8Array))bad();
   body=response.bytes;
   if(body.length!==69||sha(body)!==FIXTURE_SHA||now()>=scope.deadline)bad();
   const verified=checked(await ledger.verify(pin,o,FIXTURE_SHA),'verified');
   if(!same(verified.object,o)||verified.digest!==FIXTURE_SHA||verified.writers_fenced!==true)bad();
   // Exact peer/anonymous negative GET/INFO after genuine peer authentication.
   // Mutating negative operations are verified in disconnected real-policy SQL;
   // the one-upload hosted fixture must not intentionally attempt more writes.
   const deny=await provider.negatives(scope,o);
   if(!deny||deny.peer_verified!==true||deny.peer_read_denied!==true||deny.anon_read_denied!==true||now()>=scope.deadline)bad();
   const ready=checked(await ledger.beginCleanup(pin,o),'deleting');
   if(!same(ready.object,o)||ready.writers_fenced!==true)bad();
   // Only trusted host, no ordinary owner DELETE. Exact current identity is
   // queried before the fixed-path call; no call on any ambiguity.
   const removed=await provider.remove(scope,o);
   if(!removed||removed.terminal!==true||removed.ok!==true||!same(removed.object,o)||now()>=scope.deadline)bad();
   // Independent provider GET/INFO absence AND fresh catalog absence. A 401,
   // generic denied client read, empty catalog alone, or timed out DELETE fails.
   const absent=await provider.absence(scope,o);
   if(!absent||absent.trusted_authenticated_absence!==true||absent.get_absent!==true||absent.info_absent!==true||absent.version_absent!==true)bad();
   const done=checked(await ledger.finish(pin,o),'finished');
   if(done.object!==null||done.writers_fenced!==true||done.catalog_absent!==true||done.digest!==FIXTURE_SHA)bad();
   completed=true;return {status:'passed-write-once-synthetic',permit_id:pin.permit_id,run_id:pin.run_id,revision:pin.revision,digest:FIXTURE_SHA,id:o.id,version:o.version};
  }finally{
   a.fill(0);if(body)body.fill(0);
   if(!completed&&began){try{await ledger.hold(pin)}catch{/* ambiguous state remains held, do not retry */}}
  }
 };
}
