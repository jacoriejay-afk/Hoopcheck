// Review-only internal helper. No route, storage, signing capability,
// provider setup or publication. A future reviewed worker signs the receipt
// after inspecting the exact immutable bytes, never caller-submitted claims.
import {createHash,createHmac,timingSafeEqual} from "node:crypto";
const objects=["reservationId","requestId","actorId","spaceId","channelId","postId","objectId"];
const shared=[...objects,"objectVersion","mime","byteCount","sha256","policyVersion"];
const keys=[...shared,"purpose","verdict","reviewedAt","mac"];
const heldMime=new Set(["image/jpeg","image/png","image/webp"]);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash=/^[0-9a-f]{64}$/;
const version=/^[A-Za-z0-9_-]{1,80}$/;
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const failure=()=>Error("Photo evidence unavailable");
const exact=(value,fields)=>value!==null&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===fields.length&&fields.every(key=>Object.hasOwn(value,key));
const timestamp=s=>{
 if(typeof s!=="string"||!iso.test(s))return NaN;
 const t=Date.parse(s),normalized=s.includes(".")?s:s.replace(/Z$/,".000Z");
 return Number.isFinite(t)&&new Date(t).toISOString()===normalized?t:NaN;
};

export function checkPhotoReceipt({reservation,receipt,bytes,workerKey,now=Date.now()}={}){
 if(!exact(reservation,[...shared,"reservedAt","expiresAt"])||!exact(receipt,keys)||
   !objects.every(key=>typeof reservation[key]==="string"&&uuid.test(reservation[key]))||
   !["objectVersion","policyVersion"].every(key=>typeof reservation[key]==="string"&&version.test(reservation[key]))||
   !shared.every(key=>reservation[key]===receipt[key])||
   typeof receipt.sha256!=="string"||!hash.test(receipt.sha256)||
   typeof receipt.mac!=="string"||!hash.test(receipt.mac)||
   receipt.purpose!=="hoopgroups-photo-v1"||receipt.verdict!=="approved"||
   !heldMime.has(reservation.mime)||!Number.isInteger(reservation.byteCount)||
   reservation.byteCount<12||reservation.byteCount>4194304||
   !Buffer.isBuffer(bytes)||bytes.length!==reservation.byteCount||
   !Buffer.isBuffer(workerKey)||workerKey.length<32||!Number.isFinite(now))throw failure();
 const start=timestamp(reservation.reservedAt),end=timestamp(reservation.expiresAt),review=timestamp(receipt.reviewedAt);
 if(![start,end,review].every(Number.isFinite)||start>end||end-start>15*60_000||review<start||review>now||now>=end||review>=end)throw failure();
 // Domain-separate and include claims that a future immutable-object worker
 // is responsible for measuring, binding and independently approving.
 const canonical=JSON.stringify([receipt.purpose,...shared.map(key=>receipt[key]),receipt.verdict,receipt.reviewedAt]);
 const expected=createHmac("sha256",workerKey).update(canonical).digest();
 if(!timingSafeEqual(expected,Buffer.from(receipt.mac,"hex")))throw failure();
 if(createHash("sha256").update(bytes).digest("hex")!==reservation.sha256)throw failure();
 return {state:"bound_for_review",reservationId:reservation.reservationId};
}
