import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const HOST='https://api.mux.com', REF='hc-reel-direct:54acd730-37b6-4cc8-8843-3a6c78204ef6';
const routes=['/video/v1/uploads','/video/v1/assets'];
const id=/^[A-Za-z0-9_-]{8,120}$/;
const fail=()=>Error('Test inventory held: incomplete or changed evidence');
const ordered=x=>JSON.stringify(x);
async function body(r){
 if(r.status!==200||r.redirected||!r.body||!/^application\/json\b/i.test(r.headers.get('content-type')??''))throw fail();
 const rd=r.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{for(;;){const {value,done}=await rd.read();if(done)break;n+=value.length;if(n>524288)throw fail();s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}
 finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
}
export async function verifyTestMuxInventory({tokenId,tokenSecret,request=fetch}={}){
 if(typeof tokenId!=='string'||typeof tokenSecret!=='string'||!tokenId||!tokenSecret||tokenId.length>512||tokenSecret.length>512||/[:\s]/.test(tokenId)||/\s/.test(tokenSecret))throw fail();
 const headers={Authorization:'Basic '+Buffer.from(tokenId+':'+tokenSecret).toString('base64'),Accept:'application/json'};
 const read=async path=>{if(path!=='/system/v1/whoami'&&!routes.some(p=>new RegExp('^'+p+'\\?limit=25&page=[1-5]$').test(path)))throw fail();
  const url=HOST+path;const r=await request(url,{method:'GET',headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});if(r.url&&r.url!==url)throw fail();return body(r);};
 async function identity(){const d=(await read('/system/v1/whoami')).data;
  if(d?.organization_name!=='HoopCheck'||d.environment_name!=='HoopCheck Test'||d.environment_type!=='development'||d.environment_id!=='imgi34')throw fail();}
 async function list(path){
  const items=new Map();
  for(let page=1;page<=5;page++){
   const result=await read(path+'?limit=25&page='+page);
   if(!Array.isArray(result.data)||result.data.length>25)throw fail();
   for(const x of result.data){
    if(!id.test(x?.id??'')||items.has(x.id)||typeof x.status!=='string'||x.status.length>64)throw fail();
    const settings=path===routes[0]?x.new_asset_settings:x;
    if(!settings||typeof settings!=='object'||Array.isArray(settings))throw fail();
    const p=settings.passthrough;
    if(p!=null&&(typeof p!=='string'||p.length>1024))throw fail();
    items.set(x.id,[x.id,p??null,x.status,x.asset_id??null]);
   }
   if(result.data.length<25){
    if(result.has_more===true||result.next_cursor!=null||result.next_page!=null)throw fail();
    return [...items.values()].sort((a,b)=>a[0].localeCompare(b[0]));
   }
  }
  throw fail();
 }
 async function snapshot(){
  await identity();const uploads=await list(routes[0]),assets=await list(routes[1]);await identity();
  return {uploads,assets};
 }
 const a=await snapshot(),b=await snapshot();
 if(ordered(a)!==ordered(b))throw fail();
 const matches=a.uploads.filter(x=>x[1]===REF).length,assets=a.assets.filter(x=>x[1]===REF).length;
 // Report only counts and a digest. This is an inventory observation, not
 // never-dispatched proof, a native broker witness, or any future authorization.
 return Object.freeze({state:matches||assets?'exact_reference_present_hold':'exact_reference_not_listed_hold',uploadCount:a.uploads.length,assetCount:a.assets.length,exactUploadMatches:matches,exactAssetMatches:assets,inventorySha256:createHash('sha256').update(ordered(a)).digest('hex')});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const e=process.env;
 try{
  if(e.GITHUB_ACTIONS!=='true'||e.RUNNER_ENVIRONMENT!=='github-hosted'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_ACTOR_ID!=='336123767'||e.GITHUB_REPOSITORY_ID!=='1398296057'||e.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||e.GITHUB_REPOSITORY!=='jacoriejay-afk/Hoopcheck'||e.GITHUB_REF!=='refs/heads/verify/mux-recovery-inventory-20261221'||e.GITHUB_RUN_ATTEMPT!=='1'||! /^[a-f0-9]{40}$/.test(e.GITHUB_SHA??'')||e.GITHUB_WORKFLOW_SHA!==e.GITHUB_SHA||e.GITHUB_WORKFLOW_REF!=='jacoriejay-afk/Hoopcheck/.github/workflows/reviewed-reel-isolated-worker.yml@'+e.GITHUB_REF)throw fail();
  const result=await verifyTestMuxInventory({tokenId:e.MUX_TOKEN_ID,tokenSecret:e.MUX_TOKEN_SECRET});
  console.log(JSON.stringify(result));
 }catch{console.error('Read-only inventory held; no authorization or mutation.');process.exitCode=1;}
}
