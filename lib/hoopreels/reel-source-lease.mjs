// Pure validation of the existing approved permanent Feed Reel claim.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash=/^[0-9a-f]{64}$/;
const MAX=50*1024*1024;
const types={mp4:"video/mp4",mov:"video/quicktime",webm:"video/webm"};
const fail=()=>Error("Reel worker unavailable or requires reconciliation");
export function validateReelLease(v,postId){
 if(!v||v.state!=="claimed"||v.post_id!==postId||![v.post_id,v.owner_id,v.fence,v.source_id].every(x=>typeof x==="string"&&uuid.test(x))||
 !Number.isSafeInteger(v.source_bytes)||v.source_bytes<1||v.source_bytes>MAX||typeof v.approved_sha256!=="string"||!hash.test(v.approved_sha256)||
 typeof v.source_reference!=="string"||!new RegExp("^hoopfeed-private-videos/"+v.owner_id+"/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](mp4|mov|webm)$").test(v.source_reference))throw fail();
 return {...v,content_type:types[v.source_reference.split(".").at(-1)]};
}
