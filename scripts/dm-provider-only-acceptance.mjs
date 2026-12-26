// REVIEW ONLY. Import is network-dark. CLI requires explicit protected-run entry;
// the actual hosted operator/coordinator gate must already be installed/reviewed.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export const ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co';
export const BUCKET='hoopcheck-dm-version-proof';
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const VERSION=/^[A-Za-z0-9._:-]{1,256}$/;
const HEX=/^[a-f0-9]{64}$/;
const FIXTURES=[
 ['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC','2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'],
 ['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNgYPgPAAEDAQA2dBFAAAAAAElFTkSuQmCC','4621bdc6785587a1a242c7ea60fcc348ab29dca54ca73ea0cf34ee44093ca488']
];
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=()=>{throw Error('Provider-only acceptance held; reconcile exact permit and physical outcome; never replay')};
const same=(a,b)=>['id','version','owner_id','path','size','mime','etag'].every(k=>a[k]===b[k]);
function pathFor(s){return s.owner_id+'/'+s.permit_id+'/tiny.png'}
function validScope(s,expected,now){
 return s&&s.permit_id===expected.permit_id&&s.run_id===expected.run_id&&s.revision===expected.revision&&
 s.project_ref==='oibsppyngtbfaitlxlvl'&&s.bucket===BUCKET&&UUID.test(s.owner_id??'')&&UUID.test(s.peer_id??'')&&
 UUID.test(s.owner_session_id??'')&&UUID.test(s.peer_session_id??'')&&s.owner_id!==s.peer_id&&s.path===pathFor(s)&&
 Number.isSafeInteger(s.issued_at)&&s.issued_at<=now&&Number.isSafeInteger(s.expires_at)&&s.expires_at>now&&s.expires_at<=s.issued_at+300000&&s.private===true&&s.versioning_status==='DISABLED'&&s.other_count===0;
}
function validObject(o,s){return o&&UUID.test(o.id??'')&&VERSION.test(o.version??'')&&o.owner_id===s.owner_id&&o.path===s.path&&o.size===69&&o.mime==='image/png'&&typeof o.etag==='string'&&o.etag.length>0&&o.etag.length<=256&&o.archived_at===null&&o.is_delete_marker===false&&o.is_versioned===false}
function expectPhase(p,s,phase,now){if(!p||!validScope(p,s,now)||p.phase!==phase||p.expires_at!==s.expires_at||p.issued_at!==s.issued_at||p.owner_id!==s.owner_id||p.peer_id!==s.peer_id||p.owner_session_id!==s.owner_session_id||p.peer_session_id!==s.peer_session_id)fail();return p}
function pathURL(s,kind,version){
 const base=kind==='info'?'/storage/v1/object/info/authenticated/':kind==='get'?'/storage/v1/object/authenticated/':'/storage/v1/object/';
 const url=new URL(base+BUCKET+'/'+s.path,ORIGIN);
 if(version!==undefined){if(!VERSION.test(version))fail();url.searchParams.set('versionId',version)}
 return url.href;
}
async function bounded(r,max){
 if(!r.body?.getReader)fail();const rd=r.body.getReader(),parts=[];let n=0;
 try{while(true){const x=await rd.read();if(x.done)break;if(x.value.length>max-n)fail();parts.push(Buffer.from(x.value));n+=x.value.length}return Buffer.concat(parts)}
 finally{for(const p of parts)p.fill(0);try{await rd.cancel()}catch{}rd.releaseLock()}
}
async function bodyJSON(r){const b=await bounded(r,16384);try{return JSON.parse(b.toString('utf8'))}finally{b.fill(0)}}
function denied(r){return [400,401,403,404].includes(r.status)}
async function cancel(r){try{await r.body?.cancel()}catch{}}
export function createRunner({enabled=false,coordinate,transport,now=Date.now}={}){
 if(enabled!==true||typeof coordinate!=='function'||typeof transport!=='function')return null;
 let attempted=false;
 return async function run(expected){
  if(attempted||!UUID.test(expected?.permit_id??'')||!/^[1-9][0-9]{0,19}$/.test(expected?.run_id??'')||!/^[a-f0-9]{40}$/.test(expected?.revision??''))fail();
  attempted=true;let scope,finished=false;const bytes=FIXTURES.map(([b,h])=>{const x=Buffer.from(b,'base64');if(x.length!==69||sha(x)!==h)fail();return x});
  let effects=0,negativeReads=0;const receipts=[];
  const phase=async (name)=>expectPhase(await coordinate(name,expected),scope,name,now());
  async function req(kind,actor='owner',version,body){
   if(now()>=scope.expires_at)fail();
   const url=pathURL(scope,kind,version),method=kind==='upload-a'||kind==='upload-b'?'POST':kind==='delete'?'DELETE':'GET';
   const headers={'Accept-Encoding':'identity'};
   if(body){headers['Content-Type']='image/png';headers['x-upsert']=kind==='upload-b'?'true':'false'}
   const response=await transport(actor,url,{method,headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(Math.min(15000,scope.expires_at-now()))});
   if(!response||response.url!==url||response.redirected===true)fail();
   return response;
  }
  async function readExact(o,variant,actor='owner'){
   const r=await req('info',actor,o.version);
   if(r.status!==200||r.headers.get('content-type')?.split(';')[0]!=='application/json')fail();
   const m=await bodyJSON(r);
   if(m.id!==o.id||m.name!==o.path||m.version!==o.version||m.bucket_id!==BUCKET||m.size!==69||m.content_type!=='image/png'||m.etag!==o.etag||m.archived_at!==null||m.is_delete_marker!==false||m.is_versioned!==false||![null,'identity'].includes(m.content_encoding))fail();
   const g=await req('get',actor,o.version);
   if(g.status!==200||g.headers.get('content-type')!=='image/png'||g.headers.get('content-length')!=='69'||g.headers.get('etag')!==o.etag||![null,'identity'].includes(g.headers.get('content-encoding')))fail();
   const b=await bounded(g,69);try{if(b.length!==69||sha(b)!==FIXTURES[variant][1])fail()}finally{b.fill(0)}
  }
  async function denyRead(version,actor='owner'){
   for(const kind of ['info','get']){const r=await req(kind,actor,version);if(!(actor==='peer'?[403,404].includes(r.status):denied(r))){await cancel(r);fail()}negativeReads++;await cancel(r)}
  }
  try{
   scope=await coordinate('upload_ready',expected);
   if(!validScope(scope,expected,now())||scope.phase!=='upload_ready'||scope.object!==null)fail();
   const wrong='00000000-0000-4000-8000-000000000000';
   const a=await req('upload-a','owner',undefined,bytes[0]);effects++;if(![200,201].includes(a.status))fail();await cancel(a);
   const pa=await phase('a_observed'),oa=pa.object;if(!validObject(oa,scope)||oa.version===wrong)fail();
   await readExact(oa,0);await denyRead(wrong);await denyRead(oa.version,'peer');await denyRead(oa.version,'anon');
   receipts.push({variant:'A',id:oa.id,version:oa.version,sha256:FIXTURES[0][1]});
   const ready=await phase('replace_ready');if(!validObject(ready.object,scope)||!same(ready.object,oa))fail();
   const b=await req('upload-b','owner',undefined,bytes[1]);effects++;if(![200,201].includes(b.status))fail();await cancel(b);
   const pb=await phase('b_observed'),ob=pb.object;if(!validObject(ob,scope)||ob.version===oa.version||ob.version===wrong)fail();
   await denyRead(oa.version);await readExact(ob,1);await denyRead(ob.version,'peer');await denyRead(ob.version,'anon');
   receipts.push({variant:'B',id:ob.id,version:ob.version,sha256:FIXTURES[1][1]});
   const fence=await phase('delete_ready');if(!validObject(fence.object,scope)||!same(fence.object,ob)||fence.writers_fenced!==true)fail();
   const d=await req('delete','owner',ob.version);effects++;if(![200,204].includes(d.status))fail();await cancel(d);
   const absent=await phase('absence_observed');if(absent.object!==null||absent.all_versions_absent!==true||absent.writers_fenced!==true)fail();
   await denyRead(ob.version);await denyRead(oa.version);
   const final=await phase('finished');if(final.object!==null||final.all_versions_absent!==true||final.writers_fenced!==true)fail();
   finished=true;return {status:'passed-provider-only',project_ref:scope.project_ref,permit_id:scope.permit_id,run_id:scope.run_id,revision:scope.revision,effects,negativeReads,writers_fenced:true,independent_all_versions_absent:true,receipts};
  }finally{
   bytes.forEach(x=>x.fill(0));if(!finished){try{await coordinate('retired',expected)}catch{/* unknown: explicitly held, never replay */}}
  }
 };
}
export function protectedHTTP({env,fetchImpl=fetch}){
 if(env.HOOPCHECK_PROVIDER_PROOF_ENABLED!=='true'||env.HOOPCHECK_PROVIDER_PROOF_PROJECT!=='oibsppyngtbfaitlxlvl'||env.GITHUB_ACTIONS!=='true'||env.GITHUB_RUN_ATTEMPT!=='1'||env.HOOPCHECK_PROVIDER_PROOF_ENVIRONMENT!=='hoopcheck-dm-provider-isolated-once')fail();
 const pin={permit_id:env.PROVIDER_PROOF_PERMIT_ID,run_id:env.GITHUB_RUN_ID,revision:env.GITHUB_SHA};
 if(!UUID.test(pin.permit_id??'')||!/^[1-9][0-9]{0,19}$/.test(pin.run_id??'')||!/^[a-f0-9]{40}$/.test(pin.revision??''))fail();
 const owner=env.PROVIDER_PROOF_OWNER_ACCESS_TOKEN,peer=env.PROVIDER_PROOF_PEER_ACCESS_TOKEN,key=env.PROVIDER_PROOF_PUBLISHABLE_KEY;
 if(!owner||!peer||owner===peer||!key||(!key.startsWith('sb_publishable_')&&!key.startsWith('eyJ')))fail();
 // Legacy anon JWT is allowed only if its decoded role is anon. Never accept
 // service_role/admin key. Provider itself validates user signatures/sessions.
 if(key.startsWith('eyJ')){let c;try{c=JSON.parse(Buffer.from(key.split('.')[1],'base64url'))}catch{fail()}if(c.role!=='anon'||c.ref!=='oibsppyngtbfaitlxlvl')fail()}
 const identities=[];
 for(const token of [owner,peer]){let c;try{c=JSON.parse(Buffer.from(token.split('.')[1],'base64url'))}catch{fail()}if(c.role!=='authenticated'||c.aud!=='authenticated'||c.aal!=='aal2'||c.is_anonymous!==false||c.iss!==ORIGIN+'/auth/v1'||!UUID.test(c.sub??'')||!UUID.test(c.session_id??'')||!Number.isSafeInteger(c.exp)||c.exp*1000<=Date.now())fail();identities.push(c)}
 const headers=actor=>({'apikey':key,...(actor==='anon'?{}:{Authorization:'Bearer '+(actor==='peer'?peer:owner)})});
 let active=null,handshake=false;const seenVersions=new Set();const writeAttempts=new Set();
 const wrongVersion='00000000-0000-4000-8000-000000000000';
 async function verifyActor(actor){
  const idx=actor==='owner'?0:1,identity=identities[idx];
  if(!active||identity.exp*1000<active.expires_at||Date.now()>=active.expires_at)fail();
  const u=ORIGIN+'/auth/v1/user';
  const a=await fetchImpl(u,{method:'GET',headers:headers(actor),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(a.status!==200||a.url!==u||a.redirected)fail();
  const profile=await bodyJSON(a);if(profile.id!==identity.sub||profile.role!=='authenticated'||profile.aud!=='authenticated'||profile.is_anonymous!==false||!profile.confirmed_at)fail();
 }
 const transport=async(actor,url,options)=>{
  if(!active||!handshake||Date.now()>=active.expires_at||!['owner','peer','anon'].includes(actor)||options.redirect!=='error'||options.cache!=='no-store')fail();
  const u=new URL(url),v=u.searchParams.get('versionId'),method=options.method;
  if(u.origin!==ORIGIN||u.username||u.password||u.hash)fail();
  if(method==='GET'){
   if(!['a_observed','b_observed','absence_observed'].includes(active.phase)||options.body!==undefined||!v||(!seenVersions.has(v)&&v!==wrongVersion)||![pathURL(active,'info',v),pathURL(active,'get',v)].includes(url))fail();
   if(actor==='peer')await verifyActor('peer');
  }else if(method==='POST'){
   const variant=active.phase==='upload_ready'?0:active.phase==='replace_ready'?1:-1;
   if(actor!=='owner'||variant<0||writeAttempts.has(active.phase)||url!==pathURL(active,'upload-a')||!(options.body instanceof Uint8Array)||options.body.length!==69||sha(options.body)!==FIXTURES[variant][1]||options.headers['x-upsert']!==(variant===0?'false':'true')||options.headers['Content-Type']!=='image/png')fail();
   writeAttempts.add(active.phase);await verifyActor('owner');
  }else if(method==='DELETE'){
   if(actor!=='owner'||active.phase!=='delete_ready'||writeAttempts.has(active.phase)||active.writers_fenced!==true||!validObject(active.object,active)||v!==active.object.version||url!==pathURL(active,'delete',v)||options.body!==undefined)fail();
   writeAttempts.add(active.phase);await verifyActor('owner');
  }else fail();
  if(!active||!handshake||Date.now()>=active.expires_at)fail();
  const allowedHeaders={'Accept-Encoding':'identity'};
  if(method==='POST'){allowedHeaders['Content-Type']='image/png';allowedHeaders['x-upsert']=options.headers['x-upsert']}
  return fetchImpl(url,{method,headers:{...allowedHeaders,...headers(actor)},body:options.body,redirect:'error',cache:'no-store',signal:options.signal});
 };
 const coordinate=async (phase,s)=>{
  const url=ORIGIN+'/rest/v1/rpc/dm_provider_fixture_advance';
  if(s.permit_id!==pin.permit_id||s.run_id!==pin.run_id||s.revision!==pin.revision||!['upload_ready','a_observed','replace_ready','b_observed','delete_ready','absence_observed','finished','retired'].includes(phase)||!/^[1-9][0-9]{0,19}$/.test(s.run_id??'')||!UUID.test(s.permit_id??'')||!/^[a-f0-9]{40}$/.test(s.revision??''))fail();
  const r=await fetchImpl(url,{method:'POST',headers:{...headers('owner'),'Content-Type':'application/json'},body:JSON.stringify({p_permit:s.permit_id,p_run:s.run_id,p_revision:s.revision,p_phase:phase}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(r.status!==200||r.url!==url||r.redirected)fail();const proof=await bodyJSON(r);
  if(phase==='retired'){active=null;handshake=false;return proof}
  if(!validScope(proof,s,Date.now())||proof.phase!==phase||proof.owner_id!==identities[0].sub||proof.peer_id!==identities[1].sub||proof.owner_session_id!==identities[0].session_id||proof.peer_session_id!==identities[1].session_id||identities.some(i=>i.exp*1000<proof.expires_at))fail();
  if(phase!=='upload_ready'&&(!active||proof.permit_id!==active.permit_id||proof.issued_at!==active.issued_at||proof.expires_at!==active.expires_at))fail();
  active=Object.freeze({...proof});if(active.object&&validObject(active.object,active))seenVersions.add(active.object.version);
  if(phase==='upload_ready'){handshake=false;try{await verifyActor('owner');await verifyActor('peer');handshake=true}catch(e){active=null;throw e}}
  return proof;
 };
 return {coordinate,transport};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const io=protectedHTTP({env:process.env});const run=createRunner({enabled:true,...io});
 const result=await run({permit_id:process.env.PROVIDER_PROOF_PERMIT_ID,run_id:process.env.GITHUB_RUN_ID,revision:process.env.GITHUB_SHA});
 console.log(JSON.stringify(result))}
 catch{console.error('Provider-only acceptance held. Reconcile exact synthetic permit and physical outcome; never replay.');process.exitCode=1}
}
