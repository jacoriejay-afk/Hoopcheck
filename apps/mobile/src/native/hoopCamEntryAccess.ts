import {readStableMfaSession} from "../../../../lib/auth/mfa-core.ts";
import {readWithDeadline} from "./readDeadline.ts";

type SessionClient=Parameters<typeof readStableMfaSession>[0];
const entryDeadlineMs=8000;

/** Reuse the app's verified-session protocol, including ordinary token renewal. */
export function verifyHoopCamEntry(client:SessionClient,owner:string,isCurrent:()=>boolean,deadlineMs=entryDeadlineMs):Promise<void> {
  let settled = false;
  return readWithDeadline(async()=>{
    const expiresAt=Date.now()+deadlineMs;
    const ensureCurrent=()=>{
      if(settled||!isCurrent()||Date.now()>=expiresAt)throw Error("Camera entry was interrupted");
    };
    const guarded=async<T>(read:()=>Promise<T>):Promise<T>=>{
      ensureCurrent();
      const result=await read();
      ensureCurrent();
      return result;
    };
    const stable=await readStableMfaSession({auth:{
      getSession:()=>guarded(()=>client.auth.getSession()),
      getUser:token=>guarded(()=>client.auth.getUser(token)),
      refreshSession:()=>guarded(()=>client.auth.refreshSession()),
    }},owner);
    ensureCurrent();
    if(stable.assurance.owner!==owner||stable.assurance.required)throw Error("Security verification is required");
  },deadlineMs).finally(()=>{settled=true;});
}
