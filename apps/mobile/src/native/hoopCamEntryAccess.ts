import {readStableMfaSession} from "../../../../lib/auth/mfa-core.ts";

type SessionClient=Parameters<typeof readStableMfaSession>[0];
const entryDeadlineMs=8000;

/** Reuse the verified-session protocol; cancel only the waiting entry, never grant access from a stale read. */
export function verifyHoopCamEntry(client:SessionClient,owner:string,isCurrent:()=>boolean,deadlineMs=entryDeadlineMs,signal?:AbortSignal):Promise<void> {
  return new Promise<void>((resolve,reject)=>{
    let settled=false;
    const expiresAt=Date.now()+deadlineMs;
    const timer=setTimeout(()=>finish(()=>reject(Error("Camera entry did not finish. Please try again."))),deadlineMs);
    function finish(complete:()=>void){
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      signal?.removeEventListener("abort",abort);
      complete();
    }
    function abort(){finish(()=>reject(Error("Camera entry was interrupted")));}
    if(signal?.aborted){abort();return;}
    signal?.addEventListener("abort",abort,{once:true});
    const ensureCurrent=()=>{
      if(settled||signal?.aborted||!isCurrent()||Date.now()>=expiresAt)throw Error("Camera entry was interrupted");
    };
    const guarded=async<T>(read:()=>Promise<T>):Promise<T>=>{
      ensureCurrent();
      const result=await read();
      ensureCurrent();
      return result;
    };
    void (async()=>{
      const stable=await readStableMfaSession({auth:{
        getSession:()=>guarded(()=>client.auth.getSession()),
        getUser:token=>guarded(()=>client.auth.getUser(token)),
        refreshSession:()=>guarded(()=>client.auth.refreshSession()),
      }},owner);
      ensureCurrent();
      if(stable.assurance.owner!==owner||stable.assurance.required)throw Error("Security verification is required");
    })().then(()=>finish(resolve),error=>finish(()=>reject(error)));
  });
}
