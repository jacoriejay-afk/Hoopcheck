import {nativeFollowPrivacyEnabled} from "./followPrivacyClient";
import {Platform} from "react-native";
import {supabase} from "../lib/supabase";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import {canBrowsePlayers,readPlayerProfile,type PlayerViewer} from "./playerProfiles";
import {createDirectoryHandoff} from "./directoryPerfStore";
import {readWithDeadline} from "./readDeadline";
import {sameAuthSessionToken} from "../../../../lib/auth/mfa-core";

const liveReads=createDirectoryHandoff(Date.now,0);
let epoch=0;
export const resetPlayerProfilePrefetch=()=>{epoch++;liveReads.clear();};
export class BlockedPlayerProfile extends Error {}
async function scope(viewer:PlayerViewer,id:string){
  if(!uuid.test(id)||!canBrowsePlayers(viewer.accountType))throw Error("Invalid profile");
  const generation=epoch;
  const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());
  const token=data.session?.access_token;
  if(generation!==epoch||error||!token||data.session?.user.id!==viewer.id)throw Error("Verify access");
  const requireCurrent=async()=>{
    const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());
    if(generation!==epoch||error||data.session?.user.id!==viewer.id||!sameAuthSessionToken(token,data.session.access_token))throw Error("Profile session changed");
  };
  return {key:JSON.stringify([viewer.id,viewer.accountType,token,id]),requireCurrent,token};
}
async function authorizedDetails(viewer:PlayerViewer,id:string,token:string){
  if(id!==viewer.id){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const block=await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",viewer.id).eq("blocked_id",id)
        .setHeader("Authorization","Bearer "+token).abortSignal(controller.signal).maybeSingle();
      if(block.error||controller.signal.aborted)throw Error("Block status unavailable");
      if(block.data)throw new BlockedPlayerProfile();
    }finally{clearTimeout(timer);}
  }
  // This RPC can include players-only data. Only an in-flight authorized read
  // may be joined; never persist or reuse a completed response.
  return readPlayerProfile(supabase,viewer,id);
}
export async function readAuthorizedPlayer(viewer:PlayerViewer,id:string){
  const caller=await scope(viewer,id);
  const data=await liveReads.read(caller.key,()=>authorizedDetails(viewer,id,caller.token));
  await caller.requireCurrent();
  return data;
}
export function prefetchPlayerProfile(viewer:PlayerViewer|undefined,id:string,offline:boolean){
  if(offline||!viewer||Platform.OS==="web"||nativeFollowPrivacyEnabled&&viewer.id!==id)return;
  void scope(viewer,id).then(caller=>liveReads.prefetch(caller.key,()=>authorizedDetails(viewer,id,caller.token))).catch(()=>{});
}
