// Source-only exact origin pin; no I/O other than the injected protected GitHub reader.
// This is not an allow-by-denylist: both values must match independently approved
// immutable permit evidence from the exact protected GitHub environment.
const ENV_ID='32702899597', ENV_PATH='/environments/hoopcheck-app-review-isolated';
const SHA256=/^[a-f0-9]{64}$/;
const check=v=>{if(!v)throw Error('Exact isolated App Review API origin held');};
function canonicalOrigin(s){
 check(typeof s==='string'&&s.length<=253);
 const u=new URL(s);
 check(u.protocol==='https:'&&u.origin===s&&!u.username&&!u.password&&!u.port&&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(u.hostname)&&
  !/(^|\.)(hoopcheck\.online|supabase\.co|localhost|local|internal|test|invalid|example)$/.test(u.hostname)&&
  u.hostname!=='hoopcheck-nine.vercel.app');
 return s;
}
export async function readProtectedOriginPin(get,environmentPath,environmentId){
 check(typeof get==='function'&&environmentId===ENV_ID&&environmentPath===ENV_PATH);
 const names=['HC_APP_REVIEW_API_ORIGIN','HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256'];
 const resources=await Promise.all(names.map(name=>get(environmentPath+'/variables/'+name)));
 check(resources.every((r,i)=>r?.name===names[i]&&typeof r.value==='string'));
 const origin=canonicalOrigin(resources[0].value),approvalSha256=resources[1].value;
 check(SHA256.test(approvalSha256)&&approvalSha256!=='0'.repeat(64));
 return Object.freeze({environmentId,origin,approvalSha256});
}
export function requireExactApprovedOrigin(record,pin){
 check(record?.originReviewed===true&&pin?.environmentId===ENV_ID&&
  SHA256.test(record.originApprovalSha256)&&record.originApprovalSha256!=='0'.repeat(64)&&
  record.originApprovalSha256===pin.approvalSha256&&
  canonicalOrigin(record.apiOrigin)===canonicalOrigin(pin.origin));
 return pin.origin;
}
