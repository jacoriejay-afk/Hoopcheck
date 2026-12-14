import {useEffect,useRef,useState} from "react";
import {Text,TextInput,View} from "react-native";
import {Button,SectionHeader} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {supabase} from "../src/lib/supabase";
import {nativeVerifiedRosterEnabled,requestVerifiedRoster,type RosterAction,type RosterEntry} from "../src/native/verifiedClubRoster";
export function VerifiedClubRoster({teamId}:{teamId?:string}){
 const {account}=useNativeAccount(),active=useActiveScreen();
 const owner=account?.user.id,role=account?.user.accountType;
 const allowed=teamId?["coach","manager","club_admin"].includes(role??""):role==="player";
 if(!nativeVerifiedRosterEnabled||!active||!owner||!allowed)return null;
 return <Panel key={owner+":"+(teamId??"mine")} owner={owner} teamId={teamId}/>;
}
function Panel({owner,teamId}:{owner:string;teamId?:string}){
 const t=useEntryTheme(),[rows,setRows]=useState<RosterEntry[]|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[reasons,setReasons]=useState<Record<string,string>>({});
 const active=useRef(false),pending=useRef<AbortController|null>(null);
 useEffect(()=>{
  active.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
   if(event==="INITIAL_SESSION")return;
   pending.current?.abort();pending.current=null;setRows(null);setReasons({});setBusy(false);setMessage("Session changed. Refresh roster access.");
  });
  return()=>{active.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 },[]);
 async function run(op:RosterAction){
  if(!active.current||pending.current)return;
  const controller=new AbortController();pending.current=controller;setBusy(true);setRows(null);setMessage("");
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const result=await requestVerifiedRoster(supabase,owner,op,controller.signal);
   if(active.current&&pending.current===controller&&!controller.signal.aborted){setRows(result);setReasons({});if(op.action!=="mine"&&op.action!=="club")setMessage("Confirmed.");}
  }catch{
   if(active.current&&pending.current===controller){setRows(null);setReasons({});setMessage("Roster request not confirmed. Refresh before retrying.");}
  }finally{
   clearTimeout(timer);
   if(pending.current===controller){pending.current=null;if(active.current)setBusy(false);}
  }
 }
 return <View style={{gap:12,padding:14,borderWidth:1,borderColor:t.border,borderRadius:14}}>
  <SectionHeader>{teamId?"Verified club roster":"My verified affiliations"}</SectionHeader>
  <Text style={{color:t.muted}}>{teamId?"Only current verified players who chose to share with approved club representatives. This is not a complete public roster.":"Share your profile name with approved representatives of your verified current club, withdraw sharing, or submit a private dispute. Disputing withdraws sharing."}</Text>
  <Button secondary disabled={busy} onPress={()=>void run(teamId?{action:"club",id:teamId}:{action:"mine"})}>{busy?"Checking…":"Refresh roster"}</Button>
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
  {rows?.length===0?<Text style={{color:t.muted}}>No matching records.</Text>:null}
  {rows?.map(row=><View key={row.affiliation_id} style={{gap:8,paddingVertical:8,borderBottomWidth:1,borderColor:t.border}}>
   {"player_name" in row?<Text style={{color:t.foreground,fontWeight:"800"}}>{row.player_name}</Text>:<>
    <Text style={{color:t.foreground,fontWeight:"800"}}>{row.team_name}</Text><Text style={{color:t.muted}}>{row.relationship} · {row.shared?"Shared":"Private"} · {row.dispute_status}</Text>
    <Button secondary disabled={busy||(!row.shared&&(!row.verified||row.relationship!=="current"||row.dispute_status==="pending"))} onPress={()=>void run({action:row.shared?"unshare":"share",id:row.affiliation_id})}>{row.shared?"Withdraw sharing":"Share with verified club"}</Button>
    {row.verified&&row.dispute_status!=="pending"?<>
     <Text style={{color:t.foreground}}>Private dispute reason</Text>
     <TextInput accessibilityLabel="Private dispute reason" multiline maxLength={1000} editable={!busy} value={reasons[row.affiliation_id]??""} onChangeText={v=>setReasons(r=>({...r,[row.affiliation_id]:v}))} style={{minHeight:60,borderWidth:1,borderColor:t.border,borderRadius:10,padding:10,color:t.foreground,backgroundColor:t.input}}/>
     <Button disabled={busy||(reasons[row.affiliation_id]??"").trim().length<10} onPress={()=>void run({action:"dispute",id:row.affiliation_id,reason:(reasons[row.affiliation_id]??"").trim()})}>Submit private dispute</Button>
    </>:null}
   </>}
  </View>)}
 </View>;
}
