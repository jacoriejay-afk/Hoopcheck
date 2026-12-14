export const FEED_DISCLOSURES=[{id:"generated",tag:"#AIGenerated",label:"AI-generated"},{id:"edited",tag:"#AIEdited",label:"AI-edited"},{id:"uncertain",tag:"#AISourceUncertain",label:"AI source uncertain"}] as const;
export type FeedDisclosure=typeof FEED_DISCLOSURES[number]["id"];
export function readFeedDisclosure(body:string):FeedDisclosure|null{
 const matches=FEED_DISCLOSURES.filter(item=>new RegExp("(?:^|\\s)"+item.tag+"(?=\\s|$)","i").test(body));
 return matches.length===1?matches[0].id:null;
}
export function setFeedDisclosure(body:string,id:FeedDisclosure|null):string{
 const clean=body.replace(/(?:^|\s)#(?:AIGenerated|AIEdited|AISourceUncertain)(?=\s|$)/gi,"").trimEnd();
 const tag=FEED_DISCLOSURES.find(item=>item.id===id)?.tag;
 const next=tag?clean+(clean?"\n":"")+tag:clean;
 if(next.length>2000)throw Error("Shorten the caption before adding a disclosure.");
 return next;
}
export function feedCaptionSignals(body:string){
 const mentions=[...new Set((body.match(/(?:^|\s)@[a-z0-9_]{2,20}(?![a-z0-9_])/gi)??[]).map(v=>v.trim().toLowerCase()))];
 const hashtags=[...new Set((body.match(/(?:^|\s)#[\p{L}\p{N}_]{1,40}(?![\p{L}\p{N}_])/gu)??[]).map(v=>v.trim()))];
 return {mentions,hashtags,links:(body.match(/https?:\/\/[^\s]+/gi)??[]).length,disclosure:readFeedDisclosure(body)};
}
const dst=/(?:https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/)(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)(?=["'<\s\0]|$)/;
function xmpHint(bytes:Uint8Array):"generated"|"edited"|null{
 if(bytes.length>1024*1024)return null;
 let xml="";for(let i=0;i<bytes.length;i+=8192)xml+=String.fromCharCode(...bytes.subarray(i,i+8192));
 if(!/DigitalSourceType/.test(xml))return null;
 const match=xml.match(dst);
 return match?.[1]==="trainedAlgorithmicMedia"?"generated":match?.[1]==="compositeWithTrainedAlgorithmicMedia"?"edited":null;
}
/** Inspect only bounded metadata containers, not pixel data. Unsigned metadata is
 * an unverified source hint; absence is never evidence of human authorship. */
export function detectDeclaredImageAI(bytes:Uint8Array,mime:string):"generated"|"edited"|null{
 if(bytes.length<12||bytes.length>8*1024*1024)return null;
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const ascii=(start:number,length:number)=>String.fromCharCode(...bytes.subarray(start,start+length));
 if(mime==="image/jpeg"&&bytes[0]===255&&bytes[1]===216){
  let i=2;
  while(i+4<=bytes.length&&i<1024*1024){
   if(bytes[i]!==255)break;
   const marker=bytes[i+1];if(marker===0xda||marker===0xd9)break;
   const n=d.getUint16(i+2);if(n<2||i+2+n>bytes.length)break;
   if(marker===0xe1){const value=xmpHint(bytes.subarray(i+4,i+2+n));if(value)return value;}
   i+=2+n;
  }
 }else if(mime==="image/png"&&bytes[0]===137&&ascii(1,3)==="PNG"){
  let i=8;while(i+12<=bytes.length){
   const n=d.getUint32(i);if(n>bytes.length-i-12)break;
   const type=ascii(i+4,4);
   if(type==="iTXt"||type==="tEXt"){const value=xmpHint(bytes.subarray(i+8,i+8+n));if(value)return value;}
   if(type==="IEND")break;i+=n+12;
  }
 }else if(mime==="image/webp"&&ascii(0,4)==="RIFF"&&ascii(8,4)==="WEBP"){
  let i=12;while(i+8<=bytes.length){
   const n=d.getUint32(i+4,true);if(n>bytes.length-i-8)break;
   if(ascii(i,4)==="XMP "){const value=xmpHint(bytes.subarray(i+8,i+8+n));if(value)return value;}
   i+=8+n+(n%2);
  }
 }
 return null;
}

export function hasSourceReviewDisclosure(body:string){return /(?:^|\s)#SourceReviewed(?=\s|$)/i.test(body);}
export function setSourceReviewDisclosure(body:string,enabled:boolean){const clean=body.replace(/(?:^|\s)#SourceReviewed(?=\s|$)/gi,"").trimEnd();const next=enabled?clean+(clean?"\n":"")+"#SourceReviewed":clean;if(next.length>2000)throw Error("Shorten the caption before adding a source review.");return next;}
