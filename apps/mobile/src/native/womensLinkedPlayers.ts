import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
import {canBrowsePlayers,type PlayerViewer} from "./playerProfiles.ts";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max)||null:null;
export async function readWomensLinkedPlayers(client:SupabaseClient,teamId:string,viewer:PlayerViewer,signal:AbortSignal){
 if(!uuid.test(teamId)||!uuid.test(viewer.id)||!canBrowsePlayers(viewer.accountType)||signal.aborted)throw Error("Roster research unavailable.");
 const ctrl=new AbortController(),cancel=()=>ctrl.abort();
 signal.addEventListener("abort",cancel,{once:true});if(signal.aborted)cancel();
 const timer=setTimeout(cancel,15000);
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,ctrl.signal,"Roster research cancelled.");
 try{
  const before=await bounded(()=>client.auth.getSession()),session=before.data.session;
  if(before.error||!session||session.user.id!==viewer.id||!session.access_token||/\s/.test(session.access_token))throw Error("Verify roster access again.");
  const result=await bounded(()=>client.from("profiles").select("id,display_name,username,position,account_type,profile_visibility,selected_womens_team_id").eq("account_type","player").eq("profile_visibility","public").eq("selected_womens_team_id",teamId).order("display_name",{ascending:true}).order("id",{ascending:true}).limit(101).setHeader("Authorization","Bearer "+session.access_token).abortSignal(ctrl.signal));
  const after=await bounded(()=>client.auth.getSession());
  if(after.error||after.data.session?.user.id!==viewer.id||after.data.session.access_token!==session.access_token||ctrl.signal.aborted)throw Error("Roster access changed.");
  if(result.error||!Array.isArray(result.data)||result.data.length>101)throw Error("Roster research could not load.");
  const seen=new Set<string>(),players:{id:string;name:string;position:string|null}[]=[];
  for(const row of result.data){
   if(!row||typeof row.id!=="string"||!uuid.test(row.id)||seen.has(row.id)||row.account_type!=="player"||row.profile_visibility!=="public"||row.selected_womens_team_id!==teamId)throw Error("Unexpected roster response.");
   seen.add(row.id);players.push({id:row.id,name:clean(row.display_name,100)||clean(row.username,100)||"HoopCheck player",position:clean(row.position,50)});
  }
  return {players:players.slice(0,100),limited:players.length>100};
 }finally{clearTimeout(timer);signal.removeEventListener("abort",cancel);ctrl.abort();}
}
