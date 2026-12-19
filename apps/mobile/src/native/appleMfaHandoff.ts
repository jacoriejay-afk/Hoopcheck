import {sameAuthSessionToken,type StableMfaSession} from "../../../../lib/auth/mfa-core.ts";

/** Wait for the platform's existing authenticator flow, without retaining Apple credentials. */
export function awaitAppleMfaHandoff(input:{
 token:string;
 owner:string;
 signal:AbortSignal;
 readVerified:()=>Promise<StableMfaSession>;
 subscribe:(notify:(token:string|null,owner:string|null)=>void)=>()=>void;
}):Promise<StableMfaSession|null>{
 return new Promise((resolve,reject)=>{
  const {signal,token,owner}=input;
  if(signal.aborted){resolve(null);return;}
  let closed=false,running=false,pending=false;
  const subscription:{unsubscribe?:()=>void}={};
  let scheduled:ReturnType<typeof setTimeout>|undefined;
  function finish(snapshot:StableMfaSession|null,error?:unknown){
   if(closed)return;
   closed=true;
   if(scheduled!==undefined)clearTimeout(scheduled);
   signal.removeEventListener("abort",cancel);
   subscription.unsubscribe?.();
   if(error!==undefined)reject(error);else resolve(snapshot);
  }
  function cancel(){finish(null);}
  function schedule(){
   if(closed)return;
   if(running){pending=true;return;}
   if(scheduled!==undefined)return;
   scheduled=setTimeout(()=>{
    scheduled=undefined;
    if(closed)return;
    running=true;
    void Promise.resolve().then(input.readVerified).then(snapshot=>{
     if(closed)return;
     if(snapshot.assurance.owner!==owner||!sameAuthSessionToken(token,snapshot.token)){cancel();return;}
     // A read begun on AAL1 can finish after the locally observed MFA event.
     // Recheck with the server rather than proceeding from an old snapshot.
     if(!pending&&!snapshot.assurance.required)finish(snapshot);
    },error=>{if(!pending)finish(null,error);}).finally(()=>{
     running=false;
     if(pending&&!closed){pending=false;schedule();}
    });
   },0);
  }
  signal.addEventListener("abort",cancel,{once:true});
  subscription.unsubscribe=input.subscribe((current,id)=>{
   if(!current||id!==owner||!sameAuthSessionToken(token,current)){cancel();return;}
   schedule();
  });
  if(closed)subscription.unsubscribe();
  else schedule();
 });
}
