const id=process.env.MUX_TOKEN_ID,secret=process.env.MUX_TOKEN_SECRET;
if(!id||!secret)throw Error("Missing test credentials");
const target="hc-reel:79821e55-2483-42b4-8b9d-b879ca27b382";
const auth="Basic "+Buffer.from(id+":"+secret).toString("base64");
async function get(path){
 const r=await fetch("https://api.mux.com/"+path,{headers:{Authorization:auth,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("Read-only Mux lookup failed (HTTP "+r.status+").");
 return (await r.json()).data;
}
const me=await get("system/v1/whoami");
if(me.organization_name!=="HoopCheck"||me.environment_name!=="HoopCheck Test"||me.environment_type!=="development")throw Error("Refusing non-test credentials");
const rows=await get("video/v1/uploads?limit=25");
if(!Array.isArray(rows)||rows.length>25)throw Error("Unrecognized upload list.");
const matches=rows.filter(x=>x?.new_asset_settings?.passthrough===target);
if(matches.length!==1)throw Error("Expected exactly one existing reservation; no writes.");
const candidate=matches[0];
if(typeof candidate.id!=="string"||!/^[A-Za-z0-9_-]{8,120}$/.test(candidate.id))throw Error("Missing exact reservation receipt.");
const receipt=await get("video/v1/uploads/"+candidate.id);
if(receipt.id!==candidate.id||receipt.new_asset_settings?.passthrough!==target||
 receipt.test===true||receipt.new_asset_settings?.test===true||
 !Array.isArray(receipt.new_asset_settings?.playback_policies)||receipt.new_asset_settings.playback_policies.join(",")!=="signed"||
 receipt.timeout!==600)throw Error("Could not bind receipt to the isolated clip.");
const st=["waiting","asset_created","cancelled","errored","timed_out"].includes(receipt.status)?receipt.status:"unrecognized";
if(!["cancelled","timed_out"].includes(st)||receipt.asset_id){
 console.log("Original exact Mux reservation is not safely closed: "+st+"; asset associated="+Boolean(receipt.asset_id)+". No writes.");
 process.exitCode=1;
}else{
 console.log("Original exact Mux reservation safely closed: "+st+"; no asset associated. No writes.");
}
