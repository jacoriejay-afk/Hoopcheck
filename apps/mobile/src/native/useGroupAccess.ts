import {useLayoutEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {readGroupAccess,mutateGroupAccess,readGroupMemberPage,readGroupInvitation,groupAlertPreference,groupAccessDeadline,type GroupAccessAction,type GroupAccessSnapshot} from "./groupAccess";
export function useGroupAccess(client:SupabaseClient,uid:string,space:string|null,onChanged:()=>void,invitationHint:string|null=null,channel:string|null=null,alertsEnabled=false){
 const [snapshot,setSnapshot]=useState<GroupAccessSnapshot|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [alertPrefs,setAlertPrefs]=useState<{community:boolean;channel:boolean|null}|null>(null);
 const [rosterNext,setRosterNext]=useState<string|null>(null),[rosterPage,setRosterPage]=useState(1);
 const rosterQuery=useRef(""),rosterStack=useRef<(string|null)[]>([null]);
 const controller=useRef<AbortController|null>(null),generation=useRef(0),alive=useRef(false);
 const scope=JSON.stringify([uid,space,invitationHint,channel,alertsEnabled]);
 const effectScope=useRef<string|null>(null);
 const [view,setView]=useState<{scope:string;generation:number;alive:boolean}|null>(null);
 const scopeCurrent=()=>effectScope.current===scope;
 const renderedGeneration=view?.generation;
 useLayoutEffect(()=>{
  effectScope.current=scope;alive.current=true;generation.current++;
  setView({scope,generation:generation.current,alive:true});
  setSnapshot(null);setAlertPrefs(null);rosterQuery.current="";rosterStack.current=[null];setRosterNext(null);setRosterPage(1);setBusy(false);setNotice("");
  const subscription=client.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="SIGNED_IN"||session?.user.id!==uid){alive.current=session?.user.id===uid&&event!=="SIGNED_OUT";generation.current++;setView({scope,generation:generation.current,alive:alive.current});controller.current?.abort();controller.current=null;setSnapshot(null);setAlertPrefs(null);rosterQuery.current="";rosterStack.current=[null];setRosterNext(null);setRosterPage(1);setNotice("");setBusy(false);}
  });
  return()=>{effectScope.current=null;alive.current=false;generation.current++;controller.current?.abort();controller.current=null;subscription.data.subscription.unsubscribe();};
 },[client,uid,scope]);
 async function run(action?:GroupAccessAction,roster?:{stack:(string|null)[];query:string}){
  if(!scopeCurrent()||!alive.current||controller.current||!uid||(action&&renderedGeneration!==generation.current))return false;
  const requested=roster??{stack:[...rosterStack.current],query:rosterQuery.current};
  const rev=generation.current,c=new AbortController();controller.current=c;setBusy(true);setNotice("");
  const current=()=>scopeCurrent()&&alive.current&&rev===generation.current&&controller.current===c;
  try{
   if(action){
    await groupAccessDeadline(signal=>mutateGroupAccess(client,uid,space,action,signal),c);
    if(!current())return false;
    setSnapshot(null);setNotice("Group action confirmed.");
    // Refresh the catalog and moderation/permission snapshots from the server.
    onChanged();return true;
   }
   const value=await groupAccessDeadline(async signal=>{
    let initial=await readGroupAccess(client,uid,space,signal);
    let preferences:{community:boolean;channel:boolean|null}|null=null;
    if(alertsEnabled&&invitationHint&&!initial.invitations.some(i=>i.id===invitationHint)){
     const linked=await readGroupInvitation(client,uid,invitationHint,signal);
     if(linked)initial={...initial,invitations:[linked,...initial.invitations]};
    }
    if(alertsEnabled&&space){
     try{
      const community=await groupAlertPreference(client,uid,space,null,null,signal);
      const channelValue=channel?await groupAlertPreference(client,uid,space,channel,null,signal):null;
      preferences={community,channel:channelValue};
     }catch{preferences=null;}
    }

    if(initial.is_owner&&space){
     const page=await readGroupMemberPage(client,uid,space,requested.stack.at(-1)??null,requested.query,signal);
     return {snapshot:{...initial,members:page.members},preferences,next:page.next,roster:requested};
    }
    return {snapshot:initial,preferences,next:null,roster:{stack:[null],query:""}};
   },c);
   if(current()){
    rosterStack.current=value.roster.stack;rosterQuery.current=value.roster.query;
    setRosterNext(value.next);setRosterPage(value.roster.stack.length);setAlertPrefs(value.preferences);setSnapshot(value.snapshot);
   }
   return current();
  }catch{if(current()){setSnapshot(null);setAlertPrefs(null);setRosterNext(null);setNotice("Group action could not be verified. Refresh before retrying.");}return false;}
  finally{if(controller.current===c){controller.current=null;if(current()||alive.current&&rev===generation.current)setBusy(false);}}
 }
 async function pageRoster(direction:"search"|"next"|"previous",query=""){
  if(!scopeCurrent()||renderedGeneration!==generation.current||!snapshot?.is_owner||!space||controller.current||!alive.current)return;
  const requested={stack:[...rosterStack.current],query:rosterQuery.current};
  if(direction==="next"){if(!rosterNext)return;requested.stack.push(rosterNext);}
  else if(direction==="previous"){if(requested.stack.length<=1)return;requested.stack.pop();}
  else {requested.stack=[null];requested.query=query.trim().slice(0,80);}
  await run(undefined,requested);
 }
 async function toggleAlert(scope:"community"|"channel"){
  if(!scopeCurrent()||renderedGeneration!==generation.current||!alertsEnabled||!space||!alertPrefs||controller.current||!alive.current||scope==="channel"&&(!channel||alertPrefs.channel===null))return;
  const rev=generation.current,c=new AbortController();controller.current=c;setBusy(true);setNotice("");
  const current=()=>scopeCurrent()&&alive.current&&rev===generation.current&&controller.current===c;
  try{
   const enabled=scope==="community"?!alertPrefs.community:!alertPrefs.channel;
   const value=await groupAccessDeadline(signal=>groupAlertPreference(client,uid,space,scope==="channel"?channel:null,enabled,signal),c);
   if(current()){setAlertPrefs(previous=>previous?{...previous,[scope]:value}:null);setNotice("Notification preference saved.");}
  }catch{if(current()){setAlertPrefs(null);setNotice("Notification preference could not be verified.");}}
  finally{if(controller.current===c){controller.current=null;if(alive.current&&rev===generation.current)setBusy(false);}}
 }
 const visible=view?.scope===scope&&view.alive;
 return {snapshot:visible?snapshot:null,busy:visible?busy:false,notice:visible?notice:"",run,rosterNext:visible?rosterNext:null,rosterPage:visible?rosterPage:1,pageRoster,alertPrefs:visible?alertPrefs:null,toggleAlert};
}
