const id=process.env.MUX_TOKEN_ID, secret=process.env.MUX_TOKEN_SECRET;
if(!id||!secret) throw Error("Missing test credentials");
const auth="Basic "+Buffer.from(id+":"+secret).toString("base64");
async function req(path,method="GET",body,expected=200){
 const res=await fetch("https://api.mux.com/"+path,{method,headers:{Authorization:auth,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(10000)});
 if(res.status!==expected)throw Error("Unexpected Mux status "+res.status);
 return (await res.json()).data;
}
const who=await req("system/v1/whoami");
if(who.organization_name!=="HoopCheck"||who.environment_name!=="HoopCheck Test"||who.environment_type!=="development")throw Error("Refusing non-test Mux credentials");
const upload=await req("video/v1/uploads","POST",{timeout:120,test:true,new_asset_settings:{test:true,video_quality:"basic",playback_policies:["signed"]}},201);
if(!upload||upload.test!==true||upload.status!=="waiting"||typeof upload.id!=="string"||!/^[A-Za-z0-9_-]{8,120}$/.test(upload.id))throw Error("Test reservation unconfirmed; no transfer attempted");
let verifiedHost;
try {
 const url=new URL(upload.url);
 if(url.protocol!=="https:"||url.port||url.username||url.password||url.hash||
  !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+mux\.com$/.test(url.hostname)||
  ["api.mux.com","stream.mux.com","image.mux.com","www.mux.com","dashboard.mux.com"].includes(url.hostname))
  throw Error("No acceptable Mux upload hostname obtained");
 verifiedHost=url.hostname;
}finally{
 const result=await req("video/v1/uploads/"+upload.id+"/cancel","PUT");
 if(result?.id!==upload.id||result.status!=="cancelled")throw Error("Test reservation cancellation unconfirmed; no transfer attempted");
 console.log("Cancelled the empty test reservation; no clip or moderation submitted.");
}
console.log("Verified Mux upload hostname: "+verifiedHost);
