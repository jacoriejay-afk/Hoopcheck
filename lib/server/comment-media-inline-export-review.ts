import {createHash} from "node:crypto";

const maxBytes=2*1024*1024;
const maxEncoded=2835000;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const types=new Set(["image/jpeg","image/png","image/gif"]);
const fail=()=>new Error("Comment attachment export unavailable.");
type Pinned={ownerId:string;jobId:string;itemId:string};
function validateReceipt(value:unknown, expected:Readonly<Pinned>){
 if(!value||typeof value!=="object"||Array.isArray(value))throw fail();
 const v=value as Record<string,unknown>;
 for(const field of ["owner_id","job_id","item_id","attachment_id","post_id","comment_id"] as const){
  if(typeof v[field]!=="string"||!uuid.test(v[field]))throw fail();
 }
 if(v.owner_id!==expected.ownerId||v.job_id!==expected.jobId||v.item_id!==expected.itemId
 ||typeof v.media_type!=="string"||!types.has(v.media_type)
 ||typeof v.canonical_sha!=="string"||!sha.test(v.canonical_sha)
 ||typeof v.bytes!=="number"||!Number.isSafeInteger(v.bytes)||v.bytes<1||v.bytes>maxBytes
 ||typeof v.expires_at!=="string"||!Number.isFinite(Date.parse(v.expires_at))||Date.parse(v.expires_at)<=Date.now()
 ||typeof v.media_base64!=="string"||v.media_base64.length<4||v.media_base64.length>maxEncoded)throw fail();
 const raw=v.media_base64;
 // PostgreSQL encode(bytea,'base64') may fold at 76 columns. Reject all
 // whitespace except those exact folds; never allow Buffer's liberal parser.
 const lines=raw.split("\n");
 if(lines.some((line,i)=>i<lines.length-1&&(line.length!==76||!/^[A-Za-z0-9+/]+$/.test(line))))throw fail();
 const encoded=lines.join("");
 if(encoded.length!==4*Math.ceil(v.bytes/3)||!/^([A-Za-z0-9+/]+={0,2})$/.test(encoded))throw fail();
 const bytes=Buffer.from(encoded,"base64");
 if(bytes.length!==v.bytes||bytes.toString("base64")!==encoded||createHash("sha256").update(bytes).digest("hex")!==v.canonical_sha)throw fail();
 return {bytes,mediaType:v.media_type,expiresAt:v.expires_at,
  fingerprint:JSON.stringify([v.owner_id,v.job_id,v.item_id,v.attachment_id,v.post_id,v.comment_id,v.media_type,v.canonical_sha,v.bytes,v.expires_at])};
}

/** Unwired private transport boundary. A future reviewed route supplies
 * verified job ownership, a live scoped receipt call, and no client locator. */
export async function readInlineCommentExportReview(
 expected:Readonly<Pinned>,resolve:()=>Promise<unknown>,verify:()=>Promise<boolean>,signal:AbortSignal,
){
 if(![expected.ownerId,expected.jobId,expected.itemId].every(v=>typeof v==="string"&&uuid.test(v)))throw fail();
 const pinned={...expected};
 async function boundary(){if(signal.aborted||await verify()!==true||signal.aborted)throw fail();}
 await boundary();
 const first=validateReceipt(await resolve(),pinned);
 await boundary();
 const last=validateReceipt(await resolve(),pinned);
 if(last.fingerprint!==first.fingerprint)throw fail();
 await boundary();
 if(Date.parse(last.expiresAt)<=Date.now())throw fail();
 return {bytes:first.bytes,mediaType:first.mediaType};
}
