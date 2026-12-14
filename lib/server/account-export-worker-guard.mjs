// Service-role credentials must never be sent to a mistyped project or host.
export function exportWorkerOrigin(url, expectedRef){
 if(typeof expectedRef!=="string"||!/^[a-z0-9]{20}$/.test(expectedRef)||typeof url!=="string")return null;
 const canonical="https://"+expectedRef+".supabase.co";
 return url===canonical||url===canonical+"/"?canonical:null;
}
export function validExportInventoryResult(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).sort().join(",")!=="discovered_count,status")return false;
 if(!Number.isSafeInteger(value.discovered_count)||value.discovered_count<0||value.discovered_count>10000)return false;
 return value.status==="prepared"||(["disabled","idle","review_required"].includes(value.status)&&value.discovered_count===0);
}
