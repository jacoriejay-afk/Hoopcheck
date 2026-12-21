// Disposable local Supabase only. Exercises real Auth + Storage transport,
// not the hosted project, Story publication, moderation, or a live worker.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createClient} from '@supabase/supabase-js';
import {transcodeVideo,verifyStoryOutput} from './run-story-video-transcode.mjs';
const origin='http://127.0.0.1:54321';
const digest=b=>createHash('sha256').update(b).digest('hex');
const good=(r,msg)=>{assert.ok(!r.error,msg);return r.data;};
const config={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
async function main(){
 if(process.env.HC_DISPOSABLE_STORY_STORAGE!=='true')throw Error('Explicit disposable local fixture required');
 const status=JSON.parse(await readFile(process.argv[2],'utf8'));
 const url=new URL(status.API_URL);
 assert.equal(url.origin,origin);assert.equal(url.pathname,'/');assert.equal(url.username,'');assert.equal(url.password,'');assert.equal(url.search,'');
 const key=status.SERVICE_ROLE_KEY, anonKey=status.ANON_KEY;
 assert.ok(typeof key==='string'&&key.length>30&&typeof anonKey==='string'&&anonKey.length>30&&key!==anonKey,'Local CLI credentials required');
 const admin=createClient(origin,key,config),anon=createClient(origin,anonKey,config);
 const bucket='hoopfeed-private-videos', storage=admin.storage.from(bucket);
 const dir=await mkdtemp(join(tmpdir(),'hc-story-storage-'));const paths=[];
 try{
  good(await admin.storage.createBucket(bucket,{public:false,fileSizeLimit:52428800,allowedMimeTypes:['video/mp4','image/jpeg']}),'Create disposable bucket');
  assert.equal(good(await admin.storage.getBucket(bucket),'Read bucket').public,false);
  const password='Fixture-'+randomUUID()+'-a9!';
  const email='story-fixture-'+randomUUID()+'@example.test';
  const created=good(await admin.auth.admin.createUser({email,password,email_confirm:true}),'Create disposable account');
  const signed=createClient(origin,anonKey,config);
  const user=good(await signed.auth.signInWithPassword({email,password}),'Real local sign-in');
  assert.equal(user.user.id,created.user.id);assert.ok(user.session.access_token);
  const owner=user.user.id,id=randomUUID(),fence=randomUUID(),path='story-quarantine/'+owner+'/'+id+'.mp4',prefix='story-processed/'+owner+'/'+id+'/'+fence+'/';
  const src=join(dir,'source.mp4');
  execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=blue:s=160x90:r=10','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','1','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac',src],{timeout:15000});
  const bytes=await readFile(src);
  const token=good(await storage.createSignedUploadUrl(path,{upsert:false}),'Create signed upload ticket');
  assert.ok(token.token&&token.path===path);
  const uploaded=good(await signed.storage.from(bucket).uploadToSignedUrl(path,token.token,bytes,{contentType:'video/mp4',upsert:false}),'Signed upload');
  assert.equal(uploaded.path,path);paths.push(path);
  const downloaded=good(await storage.download(path),'Read exact quarantine source');
  assert.equal(digest(Buffer.from(await downloaded.arrayBuffer())),digest(bytes));
  const lease={state:'leased',id,owner_id:owner,fence,object_id:randomUUID(),version:'local-fixture',object_path:path,content_type:'video/mp4',size_bytes:bytes.length,declared_duration_ms:1000,duration_ms:1000,audio:true,source_digest:digest(bytes),video_path:prefix+'video.mp4',thumbnail_path:prefix+'thumbnail.jpg'};
  const {encoded,thumbnail}=await transcodeVideo(bytes,lease);
  for(const [p,b,type] of [[lease.video_path,encoded,'video/mp4'],[lease.thumbnail_path,thumbnail,'image/jpeg']]){
   const uploaded=good(await storage.upload(p,b,{contentType:type,upsert:false,cacheControl:'0'}),'Store exact processed bytes');
   assert.equal(uploaded.path,p);paths.push(p);
   await verifyStoryOutput(origin,key,p,b,type);
   await assert.rejects(verifyStoryOutput(origin,key,p,Buffer.alloc(b.length),type),/mismatch/);
   for(const c of [anon,signed])assert.ok((await c.storage.from(bucket).download(p)).error,'Direct client read must be denied');
   assert.ok((await signed.storage.from(bucket).upload(p,b,{contentType:type,upsert:true})).error,'Direct client overwrite must be denied');
  }
  for(const c of [anon,signed])assert.ok((await c.storage.from(bucket).download(path)).error,'Direct quarantine read must be denied');
  // The service signer is intentionally used only on this disposable fixture.
  const playback=good(await storage.createSignedUrl(lease.video_path,30),'Exact signed playback');
  assert.equal(new URL(playback.signedUrl).origin,origin);
  const res=await fetch(playback.signedUrl,{redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.ok(res.ok);assert.equal(digest(Buffer.from(await res.arrayBuffer())),digest(encoded));
  assert.equal(paths.length,3);
  good(await storage.remove(paths),'Remove only this fixture paths');
  for(const p of paths)assert.ok((await storage.download(p)).error,'Exact fixture absent after cleanup');
  console.log('local_story_storage: signed upload, exact transcode bytes, access denial, signed playback and removal passed');
 }finally{await rm(dir,{recursive:true,force:true});}
}
main().catch(()=>{console.error('local_story_storage: failed; disposable stack must be destroyed');process.exitCode=1;});
