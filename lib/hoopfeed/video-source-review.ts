const uuid="[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const id=new RegExp("^"+uuid+"$","i");
const extensions:Record<string,string>={"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"};
const PREFIX="hoopfeed-private-videos/",HEADER=65536,MAX=100*1024*1024;
export function feedVideoObjectPath(owner:string,reference:string,type:string):string|null{
 if(!id.test(owner)||!Object.hasOwn(extensions,type)||!reference.startsWith(PREFIX+owner+"/"))return null;
 const path=reference.slice(PREFIX.length);
 return new RegExp("^"+uuid+"/"+uuid+"[.]"+extensions[type]+"$","i").test(path)?path:null;
}
export function plausibleVideoHeader(bytes:Uint8Array,type:string):boolean{
 if(bytes.length<16)return false;
 if(type==="video/webm")return bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
 if(type!=="video/mp4"&&type!=="video/quicktime")return false;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=view.getUint32(0);
 const box=String.fromCharCode(...bytes.subarray(4,8));
 if(box==="ftyp"&&n>=16&&n<=bytes.length){
  const brand=String.fromCharCode(...bytes.subarray(8,12));
  return type==="video/quicktime"?brand==="qt  ":brand!=="qt  ";
 }
 // Some legacy MOV files put a movie or media box first. A header is not a decode.
 return type==="video/quicktime"&&["moov","mdat","wide","free"].includes(box)&&(n===0||n===1||n>=8);
}
export function videoOriginHint(bytes:Uint8Array):boolean{
 // This is an unverified declaration, not a cryptographic provenance result.
 // Limit inspection to explicit top-level XMP UUID or XML boxes; never scan pixels.
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let i=0;i+8<=bytes.length;){
  const n=view.getUint32(i),box=String.fromCharCode(...bytes.subarray(i+4,i+8));if(n<8||n>bytes.length-i)break;
  const xmpUuid=[0xbe,0x7a,0xcf,0xcb,0x97,0xa9,0x42,0xe8,0x9c,0x71,0x99,0x94,0x91,0xe3,0xaf,0xac];
  const isXmp=box==="uuid"&&n>=24&&xmpUuid.every((v,j)=>bytes[i+8+j]===v);
  if(isXmp||box==="xml "){let xml="";for(let j=i+(isXmp?24:8);j<i+n;j+=8192)xml+=String.fromCharCode(...bytes.subarray(j,Math.min(j+8192,i+n)));
   if(/DigitalSourceType/.test(xml)&&/https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/(?:trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)(?=["'<\s\0]|$)/.test(xml))return true;
  }
  i+=n;
 }
 return false;
}
type Result={state:"valid_header";originHint:boolean;size:number}|{state:"unavailable"}|{state:"invalid"};
export async function inspectFeedVideoHeader(input:{origin:string;key:string;owner:string;reference:string;type:string},request:typeof fetch=fetch):Promise<Result>{
 const path=feedVideoObjectPath(input.owner,input.reference,input.type);if(!path)return {state:"invalid"};
 let url:URL;try{url=new URL(input.origin);}catch{return {state:"unavailable"};}
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||!input.key||/\s/.test(input.key))return {state:"unavailable"};
 url.pathname="/storage/v1/object/authenticated/"+PREFIX+path;
 let response:Response|undefined;
 try{
  response=await request(url,{headers:{Authorization:"Bearer "+input.key,apikey:input.key,Range:"bytes=0-"+(HEADER-1),"Accept-Encoding":"identity"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  if(response.status===404)return {state:"invalid"};
  if(response.status!==206||response.redirected||!response.body||response.headers.get("content-encoding")&&response.headers.get("content-encoding")!=="identity")return {state:"unavailable"};
  const range=response.headers.get("content-range")?.match(/^bytes 0-(\d+)\/(\d+)$/);
  if(!range)return {state:"unavailable"};
  const length=Number(range[1])+1,size=Number(range[2]);
  if(!Number.isSafeInteger(size)||size<16||size>MAX)return {state:"invalid"};
  if(length!==Math.min(size,HEADER)||response.headers.get("content-type")?.split(";")[0]!==input.type)return {state:"invalid"};
  const reader=response.body.getReader(),bytes=new Uint8Array(length);let offset=0;
  try{while(true){const part=await reader.read();if(part.done)break;if(offset+part.value.length>length){await reader.cancel();return {state:"unavailable"};}bytes.set(part.value,offset);offset+=part.value.length;}}
  finally{reader.releaseLock();}
  if(offset!==length)return {state:"unavailable"};
  if(!plausibleVideoHeader(bytes,input.type))return {state:"invalid"};
  return {state:"valid_header",size,originHint:input.type!=="video/webm"&&videoOriginHint(bytes)};
 }catch{return {state:"unavailable"};}finally{try{await response?.body?.cancel();}catch{/* Already consumed. */}}
}
