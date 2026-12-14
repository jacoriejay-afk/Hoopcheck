import {createHash} from "node:crypto";
import {readBoundedOriginalResponse,singleMediaLimit} from "./account-export-media.ts";

export const privateGroupMediaId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const extensions={"image/jpeg":"jpg","audio/mp4":"m4a","application/pdf":"pdf"} as const;
type Mime=keyof typeof extensions;
type Receipt={id:string;path:string;bytes:number;mime:Mime;owner:string;object:string;sha256:string};
function receipt(value:unknown,id:string):Receipt {
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Media unavailable.");
 const r=value as Record<string,unknown>;
 if(r.id!==id||!privateGroupMediaId.test(id)||typeof r.owner!=="string"||!privateGroupMediaId.test(r.owner)||
  typeof r.object!=="string"||!privateGroupMediaId.test(r.object)||typeof r.sha256!=="string"||!/^[0-9a-f]{64}$/.test(r.sha256)||
  typeof r.bytes!=="number"||!Number.isSafeInteger(r.bytes)||r.bytes<1||r.bytes>singleMediaLimit||typeof r.mime!=="string"||!Object.hasOwn(extensions,r.mime))throw Error("Media unavailable.");
 const mime=r.mime as Mime;
 const path=r.owner+"/"+id+"."+extensions[mime];
 if(r.path!==path)throw Error("Media unavailable.");
 return {id,path,bytes:r.bytes,mime,owner:r.owner,object:r.object,sha256:r.sha256};
}
export async function readPrivateGroupMedia(id:string,signal:AbortSignal,
 resolve:()=>Promise<unknown>,read:(path:string,signal:AbortSignal)=>Promise<Response>,enabled:()=>boolean){
 if(signal.aborted||!enabled())throw Error("Media unavailable.");
 const first=receipt(await resolve(),id);
 if(signal.aborted||!enabled())throw Error("Media unavailable.");
 const response=await read(first.path,signal);
 const file=await readBoundedOriginalResponse(response,first.bytes,signal);
 const digest=createHash("sha256").update(new Uint8Array(await file.arrayBuffer())).digest("hex");
 if(digest!==first.sha256||signal.aborted||!enabled())throw Error("Media unavailable.");
 const latest=receipt(await resolve(),id);
 if(JSON.stringify(latest)!==JSON.stringify(first)||signal.aborted||!enabled())throw Error("Media unavailable.");
 return {file,name:"attachment."+extensions[first.mime],mime:first.mime};
}

// Format screening is not content moderation. It only rejects obvious
// MIME substitution before a file enters the non-public moderation queue.
export function validPrivateGroupMediaMagic(bytes:Uint8Array,mime:string){
 if(mime==="image/jpeg")return bytes.length>6&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;
 if(mime==="application/pdf")return bytes.length>5&&String.fromCharCode(...bytes.subarray(0,5))==="%PDF-";
 if(mime==="audio/mp4")return bytes.length>=16&&String.fromCharCode(...bytes.subarray(4,8))==="ftyp";
 return false;
}
