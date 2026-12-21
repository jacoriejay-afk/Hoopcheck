const origin="https://oibsppyngtbfaitlxlvl.supabase.co",host="db.oibsppyngtbfaitlxlvl.supabase.co";
const role="hoopcheck_isolated_reel_broker";
export function fixedProtectedCleanupTransaction({projectOrigin,connectionUrl,postgres}={}){
 if(projectOrigin!==origin||typeof connectionUrl!=="string"||typeof postgres!=="function")throw Error("Held");
 const u=new URL(connectionUrl);
 if(!["postgres:","postgresql:"].includes(u.protocol)||u.hostname!==host||(u.port&&u.port!=="5432")||
  decodeURIComponent(u.username)!=="postgres"||!u.password||u.pathname!=="/postgres"||u.hash)throw Error("Held");
 const db=postgres({host,port:5432,database:"postgres",user:"postgres",password:decodeURIComponent(u.password),
   ssl:"verify-full",max:1,prepare:false,connect_timeout:5,idle_timeout:10});
 const scoped=async query=>db.begin(async tx=>{
   await tx.unsafe("SET LOCAL lock_timeout = '2s'");
   await tx.unsafe("SET LOCAL statement_timeout = '4s'");
   await tx.unsafe("SET LOCAL ROLE hoopcheck_isolated_reel_broker");
   const id=await tx`SELECT current_user AS effective_role`;
   if(id.length!==1||id[0].effective_role!==role)throw Error("Held");
   const r=await query(tx);
   return r.length===1?r[0].value??null:null;
 });
 return scoped;
}

