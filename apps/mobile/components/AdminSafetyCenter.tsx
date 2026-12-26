import { GlassSurface } from "./GlassSurface";
import {AdminSystemHealth} from "./AdminSystemHealth";
import {AdminPushSettings} from "./AdminPushSettings";
import {AdminAlertPreference} from "./AdminAlertPreference";
import { Ionicons } from "@expo/vector-icons";
import { StaffRosterDisputes } from "./StaffRosterDisputes";
import { ReviewedReelPanel } from "./ReviewedReelPanel";
import { StaffReelModeration } from "./StaffReelModeration";
import { HoopChatAttachmentModeration } from "./HoopChatAttachmentModeration";
import { useEffect, useRef, useState } from "react";
import { isFeedId } from "../src/native/feedClient";
import { Pressable, Text, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { readWithDeadline } from "../src/native/readDeadline";
import { useMfaSession } from "../src/native/mfa";
import { readStableMfaSession, sameVerifiedSession } from "../../../lib/auth/mfa-core";
import { useEntryTheme } from "../src/theme";

async function readConfirmedStaffSession(uid: string) {
  const proof = await readWithDeadline(()=>readStableMfaSession(supabase,uid));
  if (proof.assurance.required) throw Error("Staff security verification required");
  const identity = await readWithDeadline(()=>supabase.auth.getUser(proof.token));
  if (identity.error || identity.data.user?.id!==uid || !identity.data.user.email_confirmed_at) throw Error("Staff identity unavailable");
  return proof;
}

export function AdminSafetyCenter({showAccessState=false}:{showAccessState?:boolean}={}){
  const {account}=useNativeAccount(),active=useActiveScreen(),security=useMfaSession();
  return active&&account&&security.phase==="ready"&&security.owner===account.user.id
    ?<StaffSafety key={account.user.id} uid={account.user.id} showAccessState={showAccessState}/>:null;
}
type Ticket={id:string;subject:string;status:string;priority:string;created_at:string;description:string};
function StaffSafety({uid,showAccessState}:{uid:string;showAccessState:boolean}){
  const t=useEntryTheme();
  const [verified,setVerified]=useState(false),[expanded,setExpanded]=useState(false);
  const [accessFailed,setAccessFailed]=useState(false);
  const [tickets,setTickets]=useState<Ticket[]|null>(null),[error,setError]=useState(""),[revision,setRevision]=useState(0);
  const [selected,setSelected]=useState<string|null>(null),[nextStatus,setNextStatus]=useState<string|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const lock=useRef(false),alive=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{
    let live=true;const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
    setTickets(null);setError("");setAccessFailed(false);
    async function load(){
      try{
        const before=await readConfirmedStaffSession(uid);
        if(!live)return;
        if(before.assurance.required||controller.signal.aborted)throw Error("Staff session unavailable");
        const role=await supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization","Bearer "+before.token).abortSignal(controller.signal);
        if(!live)return;
        if(role.error||controller.signal.aborted)throw Error("Staff role unavailable");
        if(role.data!==true){setVerified(false);if(showAccessState)setAccessFailed(true);return;}
        const result=expanded?await supabase.from("support_tickets").select("id,subject,status,priority,created_at,description").eq("category","security").order("created_at",{ascending:false}).limit(50).setHeader("Authorization","Bearer "+before.token).abortSignal(controller.signal):null;
        const after=await readWithDeadline(()=>readStableMfaSession(supabase,uid));
        if(!live)return;
        if(controller.signal.aborted||after.assurance.required||!sameVerifiedSession(before,after))throw Error("Staff session changed");
        if(result||before.token!==after.token){
          const currentRole=await supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization","Bearer "+after.token).abortSignal(controller.signal);
          if(!live)return;
          if(controller.signal.aborted||currentRole.error||currentRole.data!==true)throw Error("Staff role changed");
        }
        setVerified(true);
        if(result){if(result.error)setError("Safety reports could not load. Try again.");else setTickets((result.data??[]) as Ticket[]);}
      }catch{if(live){setVerified(false);setTickets(null);setError("");setAccessFailed(true);}}
      finally{clearTimeout(deadline);}
    }
    void load();return()=>{live=false;clearTimeout(deadline);controller.abort();};
  },[uid,expanded,revision,showAccessState]);
  async function updateStatus(ticket:Ticket,status:string){
    if(lock.current||!verified||!expanded||!tickets?.some(row=>row.id===ticket.id)||!isFeedId(ticket.id)||!["open","in_progress","waiting_on_user","resolved","closed"].includes(status))return;
    lock.current=true;setBusy(true);setNotice("");setError("");
    const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
    try{
      const before=await readConfirmedStaffSession(uid);
      if(!alive.current||controller.signal.aborted)throw Error("Verify access.");
      const header="Bearer "+before.token;
      const role=await supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",header).abortSignal(controller.signal);
      if(role.error||role.data!==true)throw Error("Staff access not verified.");
      const target=await supabase.from("support_tickets").select("id,status").eq("id",ticket.id).eq("category","security").setHeader("Authorization",header).abortSignal(controller.signal).maybeSingle();
      if(target.error||target.data?.id!==ticket.id||target.data.status!==ticket.status||!alive.current||controller.signal.aborted)throw Error("Ticket changed.");
      const current=await readWithDeadline(()=>readStableMfaSession(supabase,uid));
      if(!alive.current||controller.signal.aborted||current.assurance.required||!sameVerifiedSession(before,current))throw Error("Staff session changed.");
      const result=await supabase.rpc("admin_update_support_ticket",{p_ticket_id:ticket.id,p_status:status}).setHeader("Authorization","Bearer "+current.token).abortSignal(controller.signal);
      if(result.error||result.data!==true)throw Error("Update unconfirmed.");
      const after=await readWithDeadline(()=>readStableMfaSession(supabase,uid));
      const staff=await supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization","Bearer "+after.token).abortSignal(controller.signal);
      if(after.assurance.required||!sameVerifiedSession(current,after)||staff.error||staff.data!==true||!alive.current||controller.signal.aborted)throw Error("Verify access.");
      setNotice("Ticket status updated. This is not a content removal or a finding of misconduct.");setSelected(null);setNextStatus(null);setRevision(v=>v+1);
    }catch{if(alive.current){setTickets(null);setSelected(null);setNextStatus(null);setNotice("Ticket update could not be confirmed. Refresh and verify access before retrying.");setRevision(v=>v+1);}}
    finally{clearTimeout(deadline);lock.current=false;if(alive.current)setBusy(false);}
  }
  if(!verified&&showAccessState&&!accessFailed)return <Text accessibilityRole="progressbar" style={{color:t.muted}}>Checking native administration access…</Text>;
  if(!verified)return accessFailed?<Pressable accessibilityRole="button" onPress={()=>setRevision(value=>value+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accentText,fontWeight:"700"}}>Retry administration access</Text></Pressable>:null;
  return <View style={{gap:8}}>
    <Text accessibilityRole="header" style={{color:t.foreground,fontFamily:"HoopCheckDisplay",fontSize:21}}>Administration</Text>
    <AdminSystemHealth key={uid} uid={uid}/>
    {process.env.EXPO_PUBLIC_HOOPCHECK_ADMIN_ALERTS_ACCEPTED==="true"&&<AdminAlertPreference key={uid} uid={uid}/>}
    {process.env.EXPO_PUBLIC_HOOPCHECK_ADMIN_PUSH_NATIVE_ENABLED==="true"&&process.env.EXPO_PUBLIC_HOOPCHECK_ADMIN_PUSH_PROVIDER_ACCEPTED==="true"&&<AdminPushSettings key={uid} uid={uid}/>}
    <GlassSurface navigation branded style={{borderRadius:18}}><Pressable testID="settings-staff-safety" accessibilityRole="button" accessibilityState={{expanded}} disabled={busy} onPress={()=>setExpanded(v=>!v)} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12}}><Ionicons accessible={false} name="shield-checkmark-outline" size={22} color={t.accentText}/><Text style={{flex:1,minWidth:0,color:t.foreground,fontWeight:"700"}}>Admin & moderator safety center</Text><Ionicons accessible={false} name={expanded?"chevron-up":"chevron-down"} size={18} color={t.muted}/></Pressable></GlassSurface>
    {expanded?<><Text style={{color:t.muted}}>Confidential security tickets. Reports are allegations, not verified findings. Status changes do not remove content or suspend accounts.</Text>
    {error?<Text accessibilityRole="alert" style={{color:t.foreground}}>{error}</Text>:!tickets?<Text accessibilityRole="progressbar" style={{color:t.muted}}>Checking safety reports…</Text>:tickets.length===0?<Text style={{color:t.muted}}>No security tickets returned.</Text>:tickets.map(ticket=><View key={ticket.id} style={{gap:4,borderBottomWidth:1,borderColor:t.border,paddingVertical:8}}><Text style={{color:t.foreground,fontWeight:"700"}}>{ticket.subject}</Text><Text style={{color:t.muted}}>{ticket.status} · {ticket.priority} · {new Date(ticket.created_at).toLocaleDateString()}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setSelected(v=>v===ticket.id?null:ticket.id);setNextStatus(null);}} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent}}>Review ticket</Text></Pressable>{selected===ticket.id?<><Text selectable style={{color:t.foreground}}>{ticket.description}</Text><StaffReelModeration key={ticket.id} uid={uid} ticket={ticket} onChanged={()=>setNotice("Video removal confirmed. Review ticket status separately.")}/><Text style={{color:t.muted}}>Change private ticket status</Text>{["open","in_progress","waiting_on_user","resolved","closed"].filter(status=>status!==ticket.status).map(status=><Pressable key={status} accessibilityRole="button" disabled={busy} onPress={()=>setNextStatus(status)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.foreground}}>{status.replaceAll("_"," ")}{nextStatus===status?" ✓":""}</Text></Pressable>)}{nextStatus?<Pressable accessibilityRole="button" disabled={busy} onPress={()=>void updateStatus(ticket,nextStatus)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent,fontWeight:"700"}}>Confirm status change</Text></Pressable>:null}</>:null}</View>)}
    {notice?<Text accessibilityRole="alert" style={{color:t.foreground}}>{notice}</Text>:null}
    {tickets?.length===50?<Text style={{color:t.muted}}>Showing the latest 50 security tickets.</Text>:null}
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setSelected(null);setNextStatus(null);setRevision(v=>v+1);}} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent}}>Refresh safety reports</Text></Pressable></>:null}
    <StaffRosterDisputes uid={uid} />
    <ReviewedReelPanel uid={uid} />
    <HoopChatAttachmentModeration uid={uid} />
  </View>;
}
