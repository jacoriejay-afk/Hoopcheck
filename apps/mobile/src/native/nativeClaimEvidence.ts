import {inspectEvidenceFile,MAX_EVIDENCE_BYTES} from "../../../../lib/security/evidence-file.ts";
const personal=new Set(["gmail.com","yahoo.com","outlook.com","hotmail.com","icloud.com","aol.com","proton.me","protonmail.com","live.com"]);
export function officialClaimEmail(input:string){
 const email=input.trim().toLowerCase();
 return email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&!personal.has(email.split("@")[1])?email:null;
}
export async function nativeClaimEvidence(bytes:ArrayBuffer,declared:string){
 if(bytes.byteLength<12||bytes.byteLength>MAX_EVIDENCE_BYTES)throw Error("Choose a PDF, JPG, PNG or WebP document up to 10 MB.");
 const signature=await inspectEvidenceFile({size:bytes.byteLength,type:declared,slice:(start,end)=>({arrayBuffer:async()=>bytes.slice(start,end)}) as Blob});
 if(!signature)throw Error("Document type could not be verified.");
 return {...signature,bytes};
}
export function claimCacheCopy(uri:string,cache:string){
 const root=cache.endsWith("/")?cache:cache+"/";
 return root.startsWith("file:")&&uri.startsWith(root+"DocumentPicker/")&&!uri.includes("..")&&!/%2e|%2f|%5c/i.test(uri);
}
