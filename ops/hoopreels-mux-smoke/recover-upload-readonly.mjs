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
if(matches.length!==1){ console.log("Bounded read-only match count: "+matches.length+"; no writes."); }
else {
 const x=matches[0];
 const state=["waiting","asset_created","cancelled","errored","timed_out"].includes(x.status)?x.status:"unrecognized";
 console.log("Bounded read-only match: "+state+"; asset association: "+Boolean(x.asset_id)+"; test: "+(x.test===true)+".");
 if(typeof x.url==="string"){
  let u;
  try{u=new URL(x.url);}catch{throw Error("Invalid returned upload URL.");}
  if(u.protocol==="https:"&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+mux\.com$/.test(u.hostname)){
   console.log("Bounded read-only upload hostname: "+u.hostname);
   console.log("Provider upload path ends in exact receipt ID: "+(typeof x.id==="string"&&u.pathname.split("/").at(-1)===x.id)+".");
  }
 }
}
