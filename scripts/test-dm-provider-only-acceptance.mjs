import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRunner,protectedHTTP,BUCKET,ORIGIN} from './dm-provider-only-acceptance.mjs';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const expected={permit_id:uuid(1),run_id:'123',revision:'a'.repeat(40)};
const now=100000;
const fixtures=[
 Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC','base64'),
 Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNgYPgPAAEDAQA2dBFAAAAAAElFTkSuQmCC','base64')
];
function mock(mode='ok'){
 const calls=[],phases=[];let variant=-1,deleted=false,phase='prepared';
 const scope={...expected,project_ref:'oibsppyngtbfaitlxlvl',bucket:BUCKET,owner_id:uuid(2),peer_id:uuid(3),owner_session_id:uuid(4),peer_session_id:uuid(5),path:uuid(2)+'/'+uuid(1)+'/tiny.png',issued_at:now-1000,expires_at:now+60000,private:true,versioning_status:'DISABLED',other_count:0};
 const obj=()=>({id:uuid(6),version:uuid(7+variant),owner_id:scope.owner_id,path:scope.path,size:69,mime:'image/png',etag:'"proof'+variant+'"',archived_at:null,is_delete_marker:false,is_versioned:false});
 function response(url,status,body=null,headers={}){
  const r=new Response(body,{status,headers});Object.defineProperty(r,'url',{value:url});return r;
 }
 const coordinate=async(p,s)=>{
  phases.push(p);assert.deepEqual(s,expected);phase=p;
  if(mode==='wrong-run'&&p==='upload_ready')return {...scope,run_id:'999',phase:p,object:null};
  const out={...scope,phase:p,object:variant<0||deleted?null:obj(),writers_fenced:true,all_versions_absent:deleted};
  if(mode==='wrong-owner'&&p==='a_observed')out.object.owner_id=uuid(9);
  if(mode==='no-fence'&&p==='delete_ready')out.writers_fenced=false;
  if(mode==='absence-lie'&&p==='absence_observed')out.all_versions_absent=false;
  if(mode==='expired'&&p==='replace_ready')out.expires_at=now;
  return out;
 };
 const transport=async(actor,url,o)=>{
  calls.push({actor,url,method:o.method});assert.equal(new URL(url).origin,ORIGIN);assert.equal(o.redirect,'error');
  const v=new URL(url).searchParams.get('versionId');
  if(o.method==='POST'){
   assert.equal(actor,'owner');
   if(variant<0){assert.equal(o.headers['x-upsert'],'false');variant=0}
   else {assert.equal(o.headers['x-upsert'],'true');variant=1}
   assert.deepEqual(o.body,fixtures[variant]);return response(url,200,'{}');
  }
  if(o.method==='DELETE'){assert.equal(actor,'owner');assert.equal(phase,'delete_ready');assert.equal(v,obj().version);deleted=true;return response(url,200,'{}')}
  const info=url.includes('/info/');
  if(actor!=='owner'||deleted||v!==obj().version){
   if(mode==='peer-401'&&actor==='peer')return response(url,401,'{}');
   if(mode==='old-version-fallback'&&variant===1&&!deleted&&actor==='owner'&&v===uuid(7))return response(url,200,'{}');
   return response(url,404,'{}');
  }
  const x=obj();
  if(info)return response(url,200,JSON.stringify({id:x.id,name:x.path,version:x.version,bucket_id:BUCKET,size:69,content_type:'image/png',etag:x.etag,archived_at:null,is_delete_marker:false,is_versioned:false,content_encoding:null}),{'Content-Type':'application/json'});
  return response(url,200,mode==='wrong-sha'?fixtures[1-variant]:fixtures[variant],{'Content-Type':'image/png','Content-Length':'69','ETag':x.etag});
 };
 return {calls,phases,run:createRunner({enabled:true,coordinate,transport,now:()=>now})};
}
test('import dark, CLI rejects no protected context',()=>{assert.equal(createRunner(),null);assert.throws(()=>protectedHTTP({env:{}}))});
test('two signed writes, exact old-version refusal, exact delete, independent absence',async()=>{
 const m=mock();const r=await m.run(expected);assert.equal(r.effects,3);assert.equal(r.receipts.length,2);assert.equal(m.calls.filter(c=>c.method==='POST').length,2);assert.equal(m.calls.filter(c=>c.method==='DELETE').length,1);assert.equal(m.phases.at(-1),'finished');await assert.rejects(m.run(expected));
});
for(const [mode,expectedMax] of [['wrong-run',0],['wrong-owner',1],['wrong-sha',1],['peer-401',1],['expired',1],['old-version-fallback',2],['no-fence',2],['absence-lie',3]]){
 test('fail held: '+mode,async()=>{const m=mock(mode);await assert.rejects(m.run(expected));assert.equal(m.calls.filter(c=>c.method!=='GET').length,expectedMax);assert.equal(m.phases.at(-1),'retired');await assert.rejects(m.run(expected))});
}
test('protected HTTP verifies both signed identities before first effect; invalid peer stops and exact transport is constrained',async()=>{
 const token=c=>'a.'+Buffer.from(JSON.stringify(c)).toString('base64url')+'.x';
 const issuer=ORIGIN+'/auth/v1',time=Date.now(),base={role:'authenticated',aud:'authenticated',aal:'aal2',is_anonymous:false,iss:issuer,exp:Math.floor(time/1000)+600};
 const baseEnv={HOOPCHECK_PROVIDER_PROOF_ENABLED:'true',HOOPCHECK_PROVIDER_PROOF_PROJECT:'oibsppyngtbfaitlxlvl',GITHUB_ACTIONS:'true',GITHUB_RUN_ATTEMPT:'1',GITHUB_RUN_ID:expected.run_id,GITHUB_SHA:expected.revision,PROVIDER_PROOF_PERMIT_ID:expected.permit_id,HOOPCHECK_PROVIDER_PROOF_ENVIRONMENT:'hoopcheck-dm-provider-isolated-once',PROVIDER_PROOF_OWNER_ACCESS_TOKEN:token({...base,sub:uuid(2),session_id:uuid(4)}),PROVIDER_PROOF_PEER_ACCESS_TOKEN:token({...base,sub:uuid(3),session_id:uuid(5)}),PROVIDER_PROOF_PUBLISHABLE_KEY:'sb_publishable_TEST'};
 const proof={...expected,project_ref:'oibsppyngtbfaitlxlvl',bucket:BUCKET,owner_id:uuid(2),peer_id:uuid(3),owner_session_id:uuid(4),peer_session_id:uuid(5),path:uuid(2)+'/'+uuid(1)+'/tiny.png',issued_at:time-1000,expires_at:time+60000,private:true,versioning_status:'DISABLED',other_count:0,phase:'upload_ready',object:null};
 const seen=[];
 const response=(url,status,body)=>{const r=new Response(JSON.stringify(body),{status});Object.defineProperty(r,'url',{value:url});return r};
 const user=id=>({id,role:'authenticated',aud:'authenticated',is_anonymous:false,confirmed_at:'yes'});
 const io=protectedHTTP({env:baseEnv,fetchImpl:async(url,o)=>{seen.push(url);if(url.includes('/rpc/'))return response(url,200,proof);return o.headers.Authorization.endsWith(baseEnv.PROVIDER_PROOF_OWNER_ACCESS_TOKEN)?response(url,200,user(uuid(2))):response(url,401,{})}});
 await assert.rejects(io.coordinate('upload_ready',expected));assert.equal(seen.length,3);assert.ok(seen.every(u=>u.includes('/auth/v1/user')||u.includes('/rest/v1/rpc/')));
 assert.throws(()=>protectedHTTP({env:{...baseEnv,GITHUB_RUN_ATTEMPT:'2'}}));
 assert.throws(()=>protectedHTTP({env:{...baseEnv,PROVIDER_PROOF_PUBLISHABLE_KEY:token({role:'service_role',ref:'oibsppyngtbfaitlxlvl'})}}));
 const io2=protectedHTTP({env:baseEnv,fetchImpl:async(url,o)=>{if(url.includes('/rpc/'))return response(url,200,proof);if(url.includes('/auth/v1/user'))return response(url,200,user(o.headers.Authorization.endsWith(baseEnv.PROVIDER_PROOF_OWNER_ACCESS_TOKEN)?uuid(2):uuid(3)));return response(url,200,{})}});
 await io2.coordinate('upload_ready',expected);
 const options={method:'POST',headers:{'x-upsert':'false','Content-Type':'image/png'},body:fixtures[0],redirect:'error',cache:'no-store'};
 await assert.rejects(io2.transport('owner',ORIGIN+'/storage/v1/object/hoop-dm-media/'+proof.path,options));
 await assert.rejects(io2.transport('owner',ORIGIN+'/storage/v1/object/'+BUCKET+'/'+proof.path,{...options,body:fixtures[1]}));
 await assert.rejects(io2.transport('peer',ORIGIN+'/storage/v1/object/'+BUCKET+'/'+proof.path,options));
 await io2.transport('owner',ORIGIN+'/storage/v1/object/'+BUCKET+'/'+proof.path,options);
 await assert.rejects(io2.transport('owner',ORIGIN+'/storage/v1/object/'+BUCKET+'/'+proof.path,options));
});
