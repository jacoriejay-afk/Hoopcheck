import {useEffect,useRef,useState} from "react";
import { Alert, ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {useRouter} from "expo-router";
import {Button,GlassCard,Input} from "../../src/primitives";
import {CourtWorkspaceIntro} from "../../components/CourtWorkspaceIntro";
import {ClubReviewAlertPreference} from "../../components/ClubReviewAlertPreference";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {requestStaffConfirmed,staffClubKey,rosterExpiryFromDate,type StaffOperation,type Club,type StaffData,type Opening} from "../../../../lib/team-hq/staff-client.mjs";

const ENABLED=process.env.EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true";
const SCOPED=ENABLED&&process.env.EXPO_PUBLIC_TEAM_HQ_SCOPED_STAFF_ACCEPTED==="true";
const EMPTY:StaffData={staff:[],invitations:[]};
export default function TeamHQStaffScreen(){
 const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
 if(!ENABLED)return <View style={{flex:1,padding:t.spacing.lg,backgroundColor:t.background,gap:t.spacing.md}}><Text style={{...t.type.section,color:t.foreground}}>Club staff is not available yet.</Text><Button secondary onPress={()=>router.replace("/account")}>Back to account</Button></View>;
 if(!account)return <View style={{flex:1,padding:t.spacing.lg,backgroundColor:t.background,gap:t.spacing.md}}><Text style={{...t.type.body,color:t.foreground}}>{loading?"Checking account…":"Verify account access first."}</Text><Button secondary onPress={retry}>Retry</Button></View>;
 if(!["coach","manager"].includes(account.user.accountType))return <View style={{flex:1,padding:t.spacing.lg,backgroundColor:t.background}}><Text style={{...t.type.body,color:t.foreground}}>Eligible organization accounts only.</Text></View>;
 return <StaffContent key={account.user.id} owner={account.user.id}/>;
}
function StaffContent({owner}:{owner:string}){
 const t=useEntryTheme(),active=useActiveScreen();
 const {language}=useNativeLanguage();
 const direction=nativeDirection(language);
 const [clubs,setClubs]=useState<Club[]>([]),[club,setClub]=useState(""),[data,setData]=useState<StaffData>(EMPTY);
 const [rosterOnly,setRosterOnly]=useState(false);
 const [openings,setOpenings]=useState<Opening[]|null>(null);
 const [title,setTitle]=useState(""),[season,setSeason]=useState(""),[description,setDescription]=useState("");
 const [expiryDates,setExpiryDates]=useState<Record<string,string>>({});
 function clearRoster(){setOpenings(null);setTitle("");setSeason("");setDescription("");setExpiryDates({});}
 const [email,setEmail]=useState(""),[invite,setInvite]=useState(""),[created,setCreated]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null),mounted=useRef(false),visible=useRef(false),selected=useRef("");
 useEffect(()=>{
  mounted.current=true;visible.current=active;
  const clear=()=>{pending.current?.abort();pending.current=null;clearRoster();setClubs([]);selected.current="";setClub("");setData(EMPTY);setEmail("");setInvite("");setCreated("");setMessage("");setBusy(false);};
  if(!active)clear();
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!session||session.user.id!==owner||event==="SIGNED_OUT"||event==="USER_UPDATED"){visible.current=false;clear();}});
  return()=>{mounted.current=false;visible.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 },[owner,active]);
 async function run(operation:StaffOperation){
  if(!active||!visible.current||pending.current||("clubId" in operation&&staffClubKey(operation)!==selected.current))return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");setCreated("");
  if(operation.action==="list_clubs"||operation.action==="roster_clubs"){setRosterOnly(operation.action==="roster_clubs");clearRoster();setClubs([]);selected.current="";setClub("");setData(EMPTY);}
  if(operation.action==="list_staff")setData(EMPTY);
  try{
   const {receipt:result,readback}=await requestStaffConfirmed({enabled:ENABLED,scoped:SCOPED,ownerId:owner,operation,signal:c.signal,
    getSession:async()=>{const {data:{session},error}=await supabase.auth.getSession();return !error&&session?{userId:session.user.id,token:session.access_token}:null;},
    rpc:(op,token,signal)=>(SCOPED?supabase.rpc("team_hq_scoped_staff_execute",{p_operation:op}):supabase.rpc("team_hq_staff_execute",{p_operation:op})).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
   if(c.signal.aborted||!visible.current||!mounted.current)return;
   if(operation.action==="list_clubs"||operation.action==="roster_clubs")setClubs(result as Club[]);
   else if(operation.action==="list_staff")setData(result as StaffData);
   else if(operation.action==="roster_list")setOpenings(result as Opening[]);
   else if(operation.action==="roster_create"||operation.action==="roster_close"||operation.action==="roster_set_expiry"){
    clearRoster();setOpenings(readback as Opening[]);setMessage(operation.action==="roster_create"?"Opening created and confirmed.":operation.action==="roster_set_expiry"?"Opening expiry confirmed.":"Opening closure confirmed.");
   }
   else if(operation.action==="invite"){setCreated((result as {invitationId:string}).invitationId);setEmail("");setData(readback as StaffData);setMessage("Invitation confirmed. Share its ID privately with the intended verified email address.");}
   else if(operation.action==="accept"){setInvite("");setMessage(SCOPED?"Invitation accepted and club access confirmed. Other capabilities remain separately gated.":"Invitation acknowledged. Refresh access before using staff capabilities.");}
   else{setData(readback as StaffData);setMessage("Staff grant revocation confirmed.");}
  }catch{if(mounted.current&&visible.current&&!c.signal.aborted){setOpenings(null);setData(EMPTY);setMessage("Request could not be confirmed. Refresh before retrying.");}}
  finally{if(pending.current===c){pending.current=null;if(mounted.current)setBusy(false);}}
 }
 const scope=clubs.find(x=>staffClubKey(x)===club);
 const copy={...t.type.body,color:t.foreground};
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{width:"100%",maxWidth:720,alignSelf:"center",direction,padding:t.spacing.lg,paddingBottom:120,gap:t.spacing.md}} keyboardShouldPersistTaps="handled">
 <CourtWorkspaceIntro icon="shield-checkmark-outline" title="Club access" description={SCOPED?"Verified staff invitations for eligible men’s and women’s clubs. Staff administration requires an approved owner claim.":"Verified staff invitations for eligible men’s clubs. Staff administration requires an approved owner claim."}/>
 {active?<><GlassCard style={{gap:t.spacing.md}}>
 <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Approved clubs</Text>
 <Button disabled={busy} onPress={()=>void run({action:"list_clubs"})}>Load approved clubs</Button>
 {SCOPED&&process.env.EXPO_PUBLIC_TEAM_HQ_ROSTER_ACCEPTED==="true"&&<Button secondary disabled={busy} onPress={()=>void run({action:"roster_clubs"})}>Load clubs I manage openings for</Button>}
 {clubs.map(x=><Button key={staffClubKey(x)} secondary disabled={busy} onPress={()=>{clearRoster();selected.current=staffClubKey(x);setClub(selected.current);setData(EMPTY);setCreated("");setEmail("");setMessage("");}}>{(staffClubKey(x)===club?"Selected: ":"")+(x.directory==="women"?"Women’s club: ":"Men’s club: ")+x.clubId}</Button>)}
 </GlassCard>
 {scope?<GlassCard style={{gap:t.spacing.md}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{rosterOnly?"Recruiting workspace":"Staff workspace"}</Text>{!rosterOnly&&<Button secondary disabled={busy} onPress={()=>void run({action:"list_staff",...scope})}>Refresh staff list</Button>}
 {SCOPED&&scope&&process.env.EXPO_PUBLIC_TEAM_HQ_ROSTER_ACCEPTED==="true"&&<View style={{gap:t.spacing.md}}>
 <Text accessibilityRole="header" style={copy}>Roster openings</Text>
 <Button secondary disabled={busy} onPress={()=>void run({action:"roster_list",...scope})}>Refresh openings</Button>
 {openings?.length===0&&<Text style={copy}>No openings listed.</Text>}
 {openings?.map(row=><View key={row.id}><Text style={copy}>{row.title} · {row.status}</Text>{row.season&&<Text style={copy}>{row.season}</Text>}{row.description&&<Text style={copy}>{row.description}</Text>}
 <Text style={copy}>{row.expiresAt?"Expires (UTC): "+new Date(row.expiresAt).toISOString().slice(0,10):"No expiry set"}</Text>
 {row.status==="open"&&<><Input accessibilityLabel={"Expiry date for "+row.title+" (UTC)"} placeholder="YYYY-MM-DD (UTC)" autoCapitalize="none" autoCorrect={false} maxLength={10} value={expiryDates[row.id]??""} editable={!busy} onChangeText={value=>setExpiryDates(old=>({...old,[row.id]:value}))}/><Button secondary disabled={busy||!rosterExpiryFromDate(expiryDates[row.id])} onPress={()=>{const expiresAt=rosterExpiryFromDate(expiryDates[row.id]);if(expiresAt)Alert.alert("Set opening expiry?", "End of day UTC",[{text:"Cancel",style:"cancel"},{text:"Set expiry",onPress:()=>void run({action:"roster_set_expiry",...scope,openingId:row.id,expiresAt})}]);}}>Set my opening expiry</Button><Button secondary disabled={busy} onPress={()=>Alert.alert("Close this opening?",row.title,[{text:"Cancel",style:"cancel"},{text:"Close opening",onPress:()=>void run({action:"roster_close",...scope,openingId:row.id})}])}>Close my opening</Button></>}</View>)}
 <Input accessibilityLabel="Opening title" placeholder="Opening title" value={title} editable={!busy} maxLength={160} onChangeText={setTitle}/>
 <Input accessibilityLabel="Season" placeholder="Season (optional)" value={season} editable={!busy} maxLength={80} onChangeText={setSeason}/>
 <Input accessibilityLabel="Opening details" placeholder="Details (optional)" value={description} editable={!busy} multiline maxLength={2000} onChangeText={setDescription}/>
 <Button disabled={busy||title.trim().length<3} onPress={()=>void run({action:"roster_create",...scope,title,season,description})}>Create opening</Button>
 </View>}
 {SCOPED&&!rosterOnly&&scope.directory==="men"&&process.env.EXPO_PUBLIC_TEAM_HQ_REVIEW_ALERTS_ACCEPTED==="true"&&<ClubReviewAlertPreference key={owner+":"+scope.clubId} owner={owner} teamId={scope.clubId}/>}
 {!rosterOnly&&<><Input accessibilityLabel="Organization staff email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" maxLength={254} value={email} editable={!busy} onChangeText={setEmail}/>
 <Button disabled={busy||!email.trim()} onPress={()=>void run({action:"invite",...scope,email:email.trim()})}>Create invitation</Button>
 {created?<Text selectable style={copy}>{created}</Text>:null}
 <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Current staff</Text>
 {data.staff.map(s=><View key={s.userId} style={{gap:t.spacing.sm}}><Text style={copy}>{s.userId} · {new Date(s.acceptedAt).toLocaleDateString()}</Text><Button secondary disabled={busy} onPress={()=>Alert.alert("Revoke staff access?","This removes the staff grant.",[{text:"Cancel",style:"cancel"},{text:"Revoke",style:"destructive",onPress:()=>void run({action:"revoke",...scope,userId:s.userId})}])}>Revoke</Button></View>)}
 <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Pending invitations</Text>
 {data.invitations.map(i=><Text selectable key={i.invitationId} style={copy}>{i.email} · {new Date(i.expiresAt).toLocaleDateString()} · {i.invitationId}</Text>)}</>}</GlassCard>:null}
 <GlassCard style={{gap:t.spacing.md}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Accept an invitation</Text><Input accessibilityLabel="Invitation ID" autoCapitalize="none" autoCorrect={false} maxLength={36} editable={!busy} value={invite} onChangeText={setInvite}/><Button disabled={busy||!invite.trim()} onPress={()=>void run({action:"accept",invitationId:invite.trim()})}>Accept verified invitation</Button></GlassCard></>:null}
 {busy?<Text accessibilityLiveRegion="polite" style={copy}>Checking staff authorization…</Text>:null}{message?<Text accessibilityLiveRegion="polite" style={copy}>{message}</Text>:null}</ScrollView>;
}
