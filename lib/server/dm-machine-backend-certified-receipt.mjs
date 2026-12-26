// Separate optional fallback verifier. Never use a digest supplied by the
// worker as the exact-provider-byte reference. Original held reader route is
// left unchanged. Trusted SQL returns the independently consumed read proof.
import {verifyDmMachineReceipt} from "./dm-machine-capability.mjs";
const HEX=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
// Deliberately tiny synthetic photo source only. No secondary rendition,
// arbitrary object, video/audio, provider token or claim supplied by worker.
export function verifyBackendCertifiedDmReceipt(config,ctx,cap,scan,signed,now=Date.now()){
 if(config?.backendCertified!==true||
    !exact(ctx,["permit_id","attachment_id","scan_id","fence","kind","policy_sha256","model_sha256","key_sha256","challenge","expires","objects"])||
    ctx.kind!=="photo"||!Array.isArray(ctx.objects)||ctx.objects.length!==1)return null;
 const o=ctx.objects[0];
 if(!exact(o,["slot","id","version","mime","size","sha256","read_epoch","read_receipt_id"])||
    o.slot!=="source"||o.sha256!=="2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20"||!(/^(0|[1-9][0-9]{0,18})$/).test(o.read_epoch??"")||!UUID.test(o.read_receipt_id??"")||
    !Number.isSafeInteger(o.size)||o.size!==69||
    o.mime!=="image/png")return null;
 const actual=signed?.receipt?.objects;
 if(!Array.isArray(actual)||actual.length!==1||actual[0]?.sha256!==o.sha256)return null;
 // Reuse exact reviewed signature and classification logic; the additional
 // database-certified byte digest must match BEFORE original verifier runs.
 const narrowed={...ctx,objects:[{slot:o.slot,id:o.id,version:o.version,mime:o.mime,size:o.size}]};
 return verifyDmMachineReceipt(config,narrowed,cap,scan,signed,now);
}
