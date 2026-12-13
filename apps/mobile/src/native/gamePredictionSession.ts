import {awaitAbortable} from "./awaitAbortable.ts";
import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";

type AuthResult={data:{session:{user:{id:string};access_token:string}|null};error?:unknown};
type ReadSession=()=>PromiseLike<AuthResult>;
const changed=()=>Error("Game session changed. Refresh predictions.");

/** Bind each request and its receipt to one exact session, with cancellation.
 * A caller must additionally invalidate its screen generation on auth change. */
export async function withGamePredictionSession<T>(readSession:ReadSession,owner:string,signal:AbortSignal,operation:(token:string,verify:()=>Promise<void>)=>Promise<T>):Promise<T>{
 const get=async()=>{
  const {data,error}=await awaitAbortable(readSession,signal,"Predictions could not load.");
  const token=data.session?.access_token;
  if(signal.aborted||error||data.session?.user.id!==owner||!token||token.length>16384||/\s/.test(token))throw changed();
  return token;
 };
 const token=await get();
 const verify=async()=>{if(await get()!==token)throw changed();};
 if(signal.aborted)throw changed();
 const result=await awaitAbortable(()=>operation(token,verify),signal,"Prediction request interrupted. Refresh before retrying.");
 await verify();
 return result;
}

/** Do not parse a response from any other endpoint, including a missing URL. */
export function gamePredictionTransport(fetcher:NativeJsonFetch,signal?:AbortSignal):NativeJsonFetch{
 return async(url,init)=>{
  const result=await fetcher(url,{...init,signal:signal??init.signal,redirect:"error",cache:"no-store"});
  if(result.redirected||result.url!==url||signal?.aborted||init.signal?.aborted)throw Error("Prediction response could not be confirmed. Refresh before retrying.");
  return result;
 };
}
