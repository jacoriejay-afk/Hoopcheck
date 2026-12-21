const ref="oibsppyngtbfaitlxlvl",origin="https://"+ref+".supabase.co", bucket="hoopreels-private-drafts";
const issued=new WeakSet();
const readKey=(env,name,re)=>{
 try{const raw=env(name);if(typeof raw!=="string"||raw.length>16384)return null;
 const v=JSON.parse(raw);
 return v&&Object.hasOwn(v,"default")&&typeof v.default==="string"&&re.test(v.default)?v.default:null;
 }catch{return null;}
};
export function managedIsolatedKeys(env){
 if(env("SUPABASE_URL")!==origin||!new RegExp("^"+ref+"_[0-9a-f-]{36}_[0-9]+$").test(env("DENO_DEPLOYMENT_ID")||""))return null;
 const secret=readKey(env,"SUPABASE_SECRET_KEYS",/^sb_secret_[A-Za-z0-9_-]{20,256}$/);
 const publishable=readKey(env,"SUPABASE_PUBLISHABLE_KEYS",/^sb_publishable_[A-Za-z0-9_-]{20,256}$/);
 if(!secret||!publishable)return null;
 const v=Object.freeze({secret,publishable});issued.add(v);return v;
}
export function isManagedIsolatedKeys(v){return Boolean(v&&issued.has(v));}
export async function provePrivateBucket(v,fetcher=fetch){
 if(!isManagedIsolatedKeys(v))return false;
 try{
 const read=k=>fetcher(origin+"/storage/v1/bucket/"+bucket,{method:"GET",headers:{apikey:k},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(4500)});
 const admin=await read(v.secret);if(admin.status!==200||!admin.body||admin.redirected)return false;
 const length=admin.headers.get("content-length");
 if(length!==null&&(!/^\d{1,6}$/.test(length)||Number(length)>8192)){await admin.body.cancel();return false;}
 const reader=admin.body.getReader(),chunks=[];let bytes=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192){await reader.cancel();return false;}chunks.push(value);}}finally{reader.releaseLock();}
 const metadata=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(chunks.flatMap(c=>[...c]))));
 if(metadata?.id!==bucket||metadata?.public!==false)return false;
 const pub=await read(v.publishable);await pub.body?.cancel();
 return [400,401,403,404].includes(pub.status)&&!pub.redirected;
 }catch{return false;}
}
