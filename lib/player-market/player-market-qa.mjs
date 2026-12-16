// Test-only origin pairing. Do not add production hosts or share deployment
// protection credentials. Client flags alone never authorize a market request.
const qaSupabase = "https://vcprqpjkyubzzcjatdpx.supabase.co";
const qaHost = /^hoopcheck-stripe-sandbox-[a-z0-9]{8,16}-hoopcheck\.vercel\.app$/;

export function playerMarketQaOrigin({enabled,supabaseUrl,apiOrigin}) {
 if(enabled!==true||![qaSupabase,qaSupabase+"/"].includes(supabaseUrl)||typeof apiOrigin!=="string")return null;
 try {
  const u=new URL(apiOrigin);
  return u.protocol==="https:"&&qaHost.test(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname==="/"&&
    (apiOrigin===u.origin||apiOrigin===u.origin+"/")?u.origin:null;
 }catch{return null;}
}

export function playerMarketQaDeployment({enabled,supabaseUrl,deployment,requestUrl}) {
 if(typeof deployment!=="string"||typeof requestUrl!=="string")return false;
 const origin=playerMarketQaOrigin({enabled,supabaseUrl,apiOrigin:"https://"+deployment});
 try {return Boolean(origin&&new URL(requestUrl).origin===origin);}
 catch{return false;}
}

export function playerMarketQaToken(token,owner) {
 if(typeof token!=="string"||token.length>8192||typeof owner!=="string")return false;
 try {
  const parts=token.split(".");
  if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))return false;
  const normalized=parts[1].replace(/-/g,"+").replace(/_/g,"/");
  const claims=JSON.parse(atob(normalized));
  // Routing hint only: Supabase verifies the signature and request
  // authorization server-side. Never treat decoded claims as access.
  return claims.iss===qaSupabase+"/auth/v1"&&claims.sub===owner&&claims.role==="authenticated";
 }catch{return false;}
}
