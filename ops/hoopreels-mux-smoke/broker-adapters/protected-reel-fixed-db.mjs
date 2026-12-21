const origin="https://oibsppyngtbfaitlxlvl.supabase.co",host="db.oibsppyngtbfaitlxlvl.supabase.co";
const role="hoopcheck_isolated_reel_broker";
export function fixedProtectedReelDatabase({projectOrigin,connectionUrl,postgres}={}){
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
 return Object.freeze({
  readSetupPin:()=>scoped(tx=>tx`SELECT hoopcheck_reel_submission_private.read_direct_mux_setup_pin() AS value`),
  readSpentPin:(reel,fence)=>scoped(tx=>tx`SELECT hoopcheck_reel_submission_private.read_protected_test_mux_state_pin(${reel}::uuid,${fence}::uuid) AS value`),
  claimBind:(reel,run,actor,workflow)=>scoped(tx=>tx`SELECT hoopcheck_reel_submission_private.claim_and_bind_protected_test_reel(${reel}::uuid,${run}::text,${actor}::text,${workflow}::text) AS value`),
  advanceExact:(reel,fence,run,actor,workflow,expected,expectedAt,next,value,extra)=>scoped(tx=>tx`SELECT hoopcheck_reel_submission_private.advance_protected_test_mux_state(${reel}::uuid,${fence}::uuid,${run}::text,${actor}::text,${workflow}::text,${expected}::text,${expectedAt}::text::timestamptz,${next}::text,${value}::text,${extra}::text) AS value`),
  verifyPlaybackExact:(reel,fence,at,upload,asset,playback,moderation)=>scoped(tx=>tx`SELECT hoopcheck_reel_submission_private.verify_protected_test_reel_playback(${reel}::uuid,${fence}::uuid,${at}::text::timestamptz,${upload}::text,${asset}::text,${playback}::text,${moderation}::text) AS value`),
  readPendingPin:()=>scoped(tx=>tx`SELECT hoopcheck_reel_submission_private.read_direct_mux_test_launch_pin() AS value`),
  readWitness:(reel,fence)=>scoped(tx=>tx`SELECT hoopcheck_reel_submission_private.read_exact_attested_mux_fixture(${reel}::uuid,${fence}::uuid) AS value`)
 });
}
