import type {DeletionTickResult} from "./account-deletion-orchestrator.ts";

type Tick=(signal?:AbortSignal)=>Promise<DeletionTickResult>;
type Binding={url:string;key:string;policyVersion:string;stillEnabled:()=>boolean;databaseFetch:typeof fetch};
const outcome=(status:DeletionTickResult["status"]):DeletionTickResult=>({status,completed:0});
const switches = (env:NodeJS.ProcessEnv) =>
 env.ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED==="true" &&
 env.ACCOUNT_DELETION_WORKER_ENABLED==="true" &&
 env.ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED==="true";

// Private, invocation-only transport. The caller supplies reviewed code to
// register the actual scope; there is no dynamic adapter loading or HTTP entry.
export function createPrivateDeletionScheduler(
 policyVersion:string,
 register:(binding:Binding)=>Tick,
 readEnvironment:()=>NodeJS.ProcessEnv=()=>process.env,
 request:typeof fetch=fetch,
 options:Readonly<{ordinaryAppleAbsenceOnly?:boolean}>={},
):Tick {
 if(typeof policyVersion!=="string"||!/^[A-Za-z0-9_.:-]{1,100}$/.test(policyVersion))throw Error("Invalid deletion policy binding.");
 const ordinary=options.ordinaryAppleAbsenceOnly===true;
 const ordinaryBound=(env:NodeJS.ProcessEnv)=>{
  const ref=env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  const remote=env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED;
  const remoteEffects=env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED;
  return (ref==="ucbdceaieyenljcwlhnj"||ref==="oibsppyngtbfaitlxlvl")&&
   env.NEXT_PUBLIC_SUPABASE_URL==="https://"+ref+".supabase.co"&&
   policyVersion==="hoopcheck-deletion-v1-owner-approved"&&
   env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED==="true"&&
   env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED==="true"&&
   env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED==="true"&&
   env.ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED==="true"&&
   env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED!=="true"&&
   env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED!=="true"&&
   (remote===undefined||remote===""||remote==="false"||remote==="true")&&
   (remoteEffects===undefined||remoteEffects===""||remoteEffects==="false")&&
   (remote!=="true"||remoteEffects==="false");
 };
 let running=false;
 return async(signal?:AbortSignal)=>{
  if(signal?.aborted)return outcome("aborted");
  if(running)return outcome("busy");
  running=true;
  try{
   const env=readEnvironment();
   if(!switches(env))return outcome("disabled");
   const appleRemoteFlag=env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED;
   const appleRemoteFields=["ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED","ACCOUNT_DELETION_APPLE_REMOTE_WORKER_SHA","ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_SHA","ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID","ACCOUNT_DELETION_APPLE_REMOTE_SCHEDULE_POLICY","ACCOUNT_DELETION_APPLE_REMOTE_SCHEDULE_ACTOR_ID"] as const;
   const appleRemoteBinding=appleRemoteFlag==="true"?appleRemoteFields.map(name=>env[name]):null;
   const catalogFlag=env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED;
   // An explicitly bound ordinary invocation has no Apple transport at all.
   // A dormant remote configuration cannot turn into legacy or remote work.
   if(ordinary){if(!ordinaryBound(env))return outcome("error");}
   else {
    if(catalogFlag==="true")return outcome("error");
    if(appleRemoteBinding&&env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!=="true")return outcome("error");
   }
   const ref=env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
   const key=env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY;
   if(!ref||!/^[a-z0-9]{20}$/.test(ref)||!key||!/^\S{1,16384}$/.test(key)||
      env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION!==policyVersion)return outcome("error");
   const url="https://"+ref+".supabase.co";
   if(env.NEXT_PUBLIC_SUPABASE_URL!==url&&env.NEXT_PUBLIC_SUPABASE_URL!==url+"/")return outcome("error");
   const stillEnabled=()=>{
    const current=readEnvironment();
    return switches(current)&&current.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED===catalogFlag&&
      (!ordinary||ordinaryBound(current))&&current.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED===appleRemoteFlag&&(!appleRemoteBinding||appleRemoteFields.every((name,i)=>current[name]===appleRemoteBinding[i]))&&current.ACCOUNT_DELETION_EXPECTED_PROJECT_REF===ref&&
      current.ACCOUNT_DELETION_APPROVED_POLICY_VERSION===policyVersion&&
      current.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY===key&&
      (current.NEXT_PUBLIC_SUPABASE_URL===url||current.NEXT_PUBLIC_SUPABASE_URL===url+"/");
   };
   const databaseFetch:typeof fetch=(input,init)=>{
    if(!stillEnabled())throw Error("Deletion scheduler binding changed.");
    const target=new URL(typeof input==="string"||input instanceof URL ? input : input.url);
    if(target.origin!==url||target.username||target.password||target.hash)throw Error("Deletion scheduler target unavailable.");
    const deadline=AbortSignal.timeout(30_000);
    const signal=init?.signal??(typeof input==="string"||input instanceof URL?undefined:input.signal);
    return request(input,{...init,signal:signal?AbortSignal.any([signal,deadline]):deadline,
      redirect:"error",credentials:"omit",cache:"no-store"});
   };
   if(!stillEnabled()||signal?.aborted)return outcome(signal?.aborted?"aborted":"disabled");
   const tick=register(Object.freeze({url,key,policyVersion,stillEnabled,databaseFetch}));
   if(!stillEnabled()||signal?.aborted)return outcome(signal?.aborted?"aborted":"disabled");
   return await tick(signal);
  }catch{
   // Never forward exception text, an account identity, or a provider receipt.
   return outcome("error");
  }finally{running=false;}
 };
}
