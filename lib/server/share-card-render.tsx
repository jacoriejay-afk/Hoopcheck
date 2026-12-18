import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {ImageResponse} from "next/og";
import QRCode from "qrcode";
import sharp from "sharp";
import {shareCardAccent,shareCardDimensions,shareCardLink,shareCardPath,type ShareCardFormat,type ShareCardSubject} from "../share-card";

const renderRevision="share-1-v1";
const MAX_PHOTO_BYTES=2*1024*1024;
const WHITE="#FFFFFF";
const ACCENT=shareCardAccent;
type Stat={label:string;value:string};
export type ShareCardModel={subject:ShareCardSubject;name:string;context:string;mediaUrl:string|null;stat:Stat|null};
const digest=(input:string|Buffer)=>createHash("sha256").update(input).digest("hex");
const dataPng=(bytes:Buffer)=>"data:image/png;base64,"+bytes.toString("base64");
const compact=(input:string,count:number)=>Array.from(input).slice(0,count).join("");
let brand:Promise<{logo:Buffer;regular:Buffer;bold:Buffer;fingerprint:string}>|null=null;
function brandAssets(){
 return brand??=Promise.all([
  readFile(join(process.cwd(),"public/hoopcheck-logo.svg")).then(svg=>sharp(svg).resize({width:440}).png().toBuffer()),
  readFile(join(process.cwd(),"apps/mobile/assets/type/Barlow-Regular.ttf")),
  readFile(join(process.cwd(),"apps/mobile/assets/type/Barlow-SemiBold.ttf")),
 ]).then(([logo,regular,bold])=>({logo,regular,bold,fingerprint:digest(Buffer.concat([logo,regular,bold]))})).catch(error=>{brand=null;throw error;});
}
export function approvedShareMedia(value:unknown,storageOrigin:string,subject:ShareCardSubject){
 if(typeof value!=="string"||value.length>1200)return null;
 try{
  const url=new URL(value),origin=new URL(storageOrigin);
  if(url.protocol!=="https:"||url.origin!==origin.origin||url.username||url.password||url.search||url.hash)return null;
  const prefix=subject.kind==="player"?"/storage/v1/object/public/profile-avatars/"+subject.id+"/":"/storage/v1/object/public/team-logos/";
  return url.pathname.startsWith(prefix)&&/^[a-z0-9][a-z0-9_./-]*\.(png|jpe?g|webp)$/i.test(url.pathname.slice(prefix.length))?url.href:null;
 }catch{return null;}
}
async function readPhoto(url:string|null,player:boolean){
 if(!url)return null;
 try{
  const response=await fetch(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(4200)});
  if(!response.ok||!response.body||!/^image\/(png|jpeg|webp)$/i.test(response.headers.get("content-type")?.split(";")[0]??"")||Number(response.headers.get("content-length")||0)>MAX_PHOTO_BYTES)return null;
  const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>MAX_PHOTO_BYTES){await reader.cancel();return null;}parts.push(Buffer.from(value));
  }
  return await sharp(Buffer.concat(parts),{limitInputPixels:10000000}).rotate().resize(520,520,{fit:player?"cover":"contain",background:"#151515"}).png().toBuffer();
 }catch{return null;}
}
export function shareCardVersion(model:ShareCardModel,format:ShareCardFormat,photoVersion:string|null,brandVersion:string){
 return digest(JSON.stringify([renderRevision,model.subject,model.name,model.context,model.stat,model.mediaUrl,format,photoVersion,brandVersion]));
}
const finished=new Map<string,Buffer>(),inFlight=new Map<string,Promise<Buffer>>();
let total=0;
function store(key:string,bytes:Buffer){
 const budget=16*1024*1024;
 if(bytes.length>budget)return;
 while(finished.size&&(total+bytes.length>budget||finished.size>=40)){const first=finished.keys().next().value!;total-=finished.get(first)!.length;finished.delete(first);}
 finished.set(key,bytes);total+=bytes.length;
}
export async function renderShareCard(model:ShareCardModel,format:ShareCardFormat){
 const [brand,photo]=await Promise.all([brandAssets(),readPhoto(model.mediaUrl,model.subject.kind==="player")]);
 const version=shareCardVersion(model,format,photo?digest(photo):null,brand.fingerprint);
 const hit=finished.get(version);
 if(hit){finished.delete(version);finished.set(version,hit);return {bytes:hit,version,cacheHit:true};}
 const pending=inFlight.get(version);if(pending)return {bytes:await pending,version,cacheHit:true};
 if(inFlight.size>=6)throw Error("Share card renderer busy");
 const work=(async()=>{
  const {width,height}=shareCardDimensions(format),portrait=format==="portrait",hero=portrait?510:380;
  const qr=await QRCode.toBuffer(shareCardLink(model.subject),{errorCorrectionLevel:"M",margin:4,width:238,color:{dark:"#000000FF",light:"#FFFFFFFF"}});
  const name=compact(model.name,96),initials=name.split(/\s+/).slice(0,2).map(word=>compact(word,1)).join("").toUpperCase();
  const out=new ImageResponse(
   <div style={{display:"flex",flexDirection:"column",width:"100%",height:"100%",backgroundColor:"#090909",color:WHITE,padding:"62px 72px 54px",fontFamily:"Barlow",position:"relative",overflow:"hidden"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",borderBottom:"2px solid #343434",paddingBottom:20,height:132}}>
     {/* ImageResponse rasterizes a repository-owned logo, with no wordmark reconstruction. */}
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img src={dataPng(brand.logo)} alt="HoopCheck" width={390} height={106}/>
     <div style={{fontSize:25,fontWeight:600,color:ACCENT}}>{model.subject.kind==="player"?"PLAYER PROFILE":"CLUB PROFILE"}</div>
    </div>
    <div style={{display:"flex",height:hero,alignItems:"center",justifyContent:"center",position:"relative",backgroundColor:"#151515",borderRadius:16,marginTop:28,overflow:"hidden"}}>
     <div style={{position:"absolute",display:"flex",width:660,height:660,border:"2px solid #282828",borderRadius:330,right:-205,top:-160}}/>
     <div style={{position:"absolute",display:"flex",width:810,height:810,border:"2px solid #252525",borderRadius:405,right:-280,top:-235}}/>
     {/* eslint-disable-next-line @next/next/no-img-element */}
     {photo?<img src={dataPng(photo)} alt="" width={hero-24} height={hero-24} style={{borderRadius:16}}/>:<div style={{width:hero-70,height:hero-70,display:"flex",alignItems:"center",justifyContent:"center",border:"3px solid #424242",borderRadius:16,fontSize:portrait?width/5:width/6,color:WHITE,fontWeight:600}}>{initials}</div>}
     <div style={{position:"absolute",bottom:16,left:16,width:62,height:5,display:"flex",background:ACCENT}}/>
    </div>
    <div style={{display:"flex",flexDirection:"column",marginTop:portrait?34:24,minHeight:portrait?214:175}}>
     <div style={{display:"flex",fontSize:name.length>54?48:name.length>28?62:83,fontWeight:600,lineHeight:1.04,overflow:"hidden",maxHeight:176,wordBreak:"break-word"}}>{name}</div>
     {model.context?<div style={{display:"flex",color:"#D5D5D5",fontSize:30,marginTop:14,overflow:"hidden",maxHeight:46}}>{compact(model.context,88)}</div>:null}
    </div>
    <div style={{display:"flex",flex:1,alignItems:"center",justifyContent:"space-between",borderTop:"2px solid #343434",paddingTop:22,gap:24}}>
     <div style={{display:"flex",flexDirection:"column",justifyContent:"center",height:"100%",gap:14,width:620}}>
      {model.stat?<div style={{display:"flex",alignItems:"center",gap:12,fontSize:25}}><span style={{color:ACCENT,fontSize:33,fontWeight:600}}>{model.stat.value}</span><span>{model.stat.label}</span></div>:null}
      <div style={{fontSize:30,fontWeight:600}}>The Global Basketball Platform</div>
      <div style={{fontSize:20,color:"#C5C5C5"}}>{"hoopcheck.online"+shareCardPath(model.subject)}</div>
      <div style={{fontSize:19,color:ACCENT,fontWeight:600}}>SCAN TO OPEN</div>
     </div>
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img src={dataPng(qr)} alt="Scan to open this profile" width={portrait?214:184} height={portrait?214:184} style={{borderRadius:16}}/>
    </div>
   </div>,
   {width,height,fonts:[{name:"Barlow",data:brand.regular,weight:400},{name:"Barlow",data:brand.bold,weight:600}]});
  const bytes=Buffer.from(await out.arrayBuffer());
  if(bytes.length>MAX_PHOTO_BYTES)throw Error("Share card output too large");
  store(version,bytes);
  return bytes;
 })();
 inFlight.set(version,work);
 try{return {bytes:await work,version,cacheHit:false};}finally{inFlight.delete(version);}
}
