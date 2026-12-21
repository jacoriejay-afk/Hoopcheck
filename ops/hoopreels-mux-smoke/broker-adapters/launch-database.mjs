// Review-only database socket wiring. Inject a maintained Postgres.js client;
// this module never reads or returns a credential. Origin and host are both
// checked before connecting; all role and statement strings are constants.
const origin="https://oibsppyngtbfaitlxlvl.supabase.co";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const muxId=/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/;
const role="hoopcheck_isolated_reel_broker";
export function makeIsolatedLaunchPermitDatabase({projectOrigin,connectionUrl,postgres}={}){
 if(projectOrigin!==origin||typeof connectionUrl!=="string"||typeof postgres!=="function")throw Error("Unavailable");
 const u=new URL(connectionUrl);
 // Fail closed on other projects, pooler-only URLs, and URL-provided overrides.
 // A deployment must prove the official exact isolated direct host is usable.
 if(!["postgresql:","postgres:"].includes(u.protocol)||u.hostname!=="db.oibsppyngtbfaitlxlvl.supabase.co"||
    (u.port&&u.port!=="5432")||decodeURIComponent(u.username)!=="postgres"||!u.password||
    u.pathname!=="/postgres"||u.hash)throw Error("Unavailable");
 // Ignore, rather than forward, every platform DSN query option. The actual
 // client receives only these pinned fields and mandatory validated TLS.
 const db=postgres({host:u.hostname,port:5432,database:"postgres",user:"postgres",
  password:decodeURIComponent(u.password),ssl:"verify-full",max:1,prepare:false,connect_timeout:5,idle_timeout:10});
 async function asBroker(operation){
  return db.begin(async tx=>{
   await tx.unsafe("SET LOCAL lock_timeout = '2s'");
   await tx.unsafe("SET LOCAL statement_timeout = '4s'");
   await tx.unsafe("SET LOCAL ROLE hoopcheck_isolated_reel_broker");
   const identity=await tx`SELECT current_user AS effective_role`;
   if(identity.length!==1||identity[0].effective_role!==role)throw Error("Unavailable");
   return operation(tx);
  });
 }
 async function reserve(reel,fence,providerEnvironment,verifiedContext){
  if(!uuid.test(reel??"")||!uuid.test(fence??"")||!muxId.test(providerEnvironment??"")||
    !verifiedContext||typeof verifiedContext!=="object"||Array.isArray(verifiedContext)||
    new TextEncoder().encode(JSON.stringify(verifiedContext)).length>4096)return null;
  try{
   return await asBroker(async tx=>{
    const out=await tx`SELECT hoopcheck_reel_submission_private.reserve_direct_mux_test_launch(
     ${reel}::uuid,${fence}::uuid,${providerEnvironment}::text,${JSON.stringify(verifiedContext)}::text::jsonb
    ) AS permit`;
    const permit=out.length===1?out[0]?.permit:null;
    if(permit!==null&&!uuid.test(permit??""))throw Error("Unavailable");
    return permit;
   });
  }catch{return null;}
 }
 async function readPendingPin(){
  try{return await asBroker(async tx=>{
   const out=await tx`SELECT hoopcheck_reel_submission_private.read_direct_mux_test_launch_pin() AS pin`;
   return out.length===1&&out[0].pin?.origin===origin?out[0].pin:null;
  });}catch{return null;}
 }
 return Object.assign(reserve,{readPendingPin});
}
