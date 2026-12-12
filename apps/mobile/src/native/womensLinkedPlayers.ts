import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
import {canBrowsePlayers,type PlayerViewer} from "./playerProfiles.ts";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
import {linkedRosterRange,projectLinkedRoster} from "./linkedRosterProjection.ts";
export async function readWomensLinkedPlayers(client:SupabaseClient,teamId:string,viewer:PlayerViewer,signal:AbortSignal,page=0){
 if(!uuid.test(teamId)||!uuid.test(viewer.id)||!canBrowsePlayers(viewer.accountType)||signal.aborted)throw Error("Roster research unavailable.");
 const {start,end}=linkedRosterRange(page);
 const ctrl=new AbortController(),cancel=()=>ctrl.abort();
 signal.addEventListener("abort",cancel,{once:true});if(signal.aborted)cancel();
 const timer=setTimeout(cancel,15000);
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,ctrl.signal,"Roster research cancelled.");
 try{
  const before=await bounded(()=>client.auth.getSession()),session=before.data.session;
  if(before.error||!session||session.user.id!==viewer.id||!session.access_token||/\s/.test(session.access_token))throw Error("Verify roster access again.");
  const result=await bounded(()=>client.from("profiles").select("id,display_name,username,position,account_type,profile_visibility,selected_womens_team_id").eq("account_type","player").eq("profile_visibility","public").eq("selected_womens_team_id",teamId).order("display_name",{ascending:true}).order("id",{ascending:true}).range(start,end).setHeader("Authorization","Bearer "+session.access_token).abortSignal(ctrl.signal));
  const after=await bounded(()=>client.auth.getSession());
  if(after.error||after.data.session?.user.id!==viewer.id||after.data.session.access_token!==session.access_token||ctrl.signal.aborted)throw Error("Roster access changed.");
  if(result.error)throw Error("Roster research could not load.");
  return projectLinkedRoster(result.data,"womens_teams",teamId);
 }finally{clearTimeout(timer);signal.removeEventListener("abort",cancel);ctrl.abort();}
}
