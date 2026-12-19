// Browser Feed photos are explicitly fetched no-store before displaying a
// temporary object URL, rather than placing signed URLs in the image cache.
// Native uses expo-image cachePolicy=none. No derived CDN URLs are generated.
const maxBytes=12*1024*1024;
const imageTypes=new Set(["image/jpeg","image/png","image/webp","image/avif","image/gif","image/heic","image/heif"]);
type PhotoFetch = (uri: string, options: RequestInit) => Promise<Pick<Response, "ok" | "redirected" | "headers" | "body">>;
export async function readFeedPhotoInMemory(uri:string,signal:AbortSignal,request:PhotoFetch=fetch,limit=maxBytes):Promise<Blob>{
 const response=await request(uri,{signal,cache:"no-store",redirect:"error",credentials:"omit"});
 const type=response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()??"";
 const declared=response.headers.get("content-length");
 if(signal.aborted||!response.ok||response.redirected||!imageTypes.has(type)||!response.body||
  (declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit))){
  await response.body?.cancel();
  throw Error("Feed photo unavailable");
 }
 const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];
 let size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(signal.aborted||(value&&size+value.byteLength>limit)){await reader.cancel();throw Error("Feed photo unavailable");}
   if(done)break;
   if(value){size+=value.byteLength;chunks.push(new Uint8Array(value));}
  }
 }finally{reader.releaseLock();}
 if(size===0)throw Error("Feed photo unavailable");
 return new Blob(chunks,{type});
}
