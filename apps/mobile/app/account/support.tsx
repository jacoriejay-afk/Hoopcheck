import { Reveal } from "../../components/Motion";
import { ModerationAppeal } from "../../components/ModerationAppeal";
import { readWithDeadline } from "../../src/native/readDeadline";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEntryTheme } from "../../src/theme";
import { Button, GlassCard, Input } from "../../src/primitives";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useNetwork } from "../../src/native/network";
import { submitOwnedSupportTicket, correctionTicket, correctionKinds, correctionFields, correctionRecord, correctionSubject, correctionHistoryPageSize, ownedCorrectionPage, correctionTrackingRecord, correctionTrackingStatus, type CorrectionKind, type CorrectionField } from "../../src/native/dataCorrection";
import { supportTopic, supportTopics, type SupportTopic } from "../../src/native/supportTopic";
import { supabase } from "../../src/lib/supabase";

type Ticket={id:string;subject:string;category:string;status:string;created_at:string;description?:string};
export default function SupportPage(){
 const {account,loading,retry}=useNativeAccount(),t=useEntryTheme();
 const {topic,reportReel,correctionKind,correctionId}=useLocalSearchParams<{topic?:string;reportReel?:string;correctionKind?:string;correctionId?:string}>();
 const correction=process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED==="true"?correctionRecord(correctionKind,correctionId):null;
 const reel=typeof reportReel==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reportReel)?reportReel:null;
 if(loading||!account)return <View style={{flex:1,backgroundColor:t.background,padding:20,gap:12}}><Text style={{color:t.foreground}}>{loading?"Verifying account…":"Verify your account to view private tickets."}</Text><Button secondary onPress={retry}>Verify access</Button></View>;
 return <SupportContent key={account.user.id+":"+String(topic)+":"+String(reel)+":"+JSON.stringify(correction)} uid={account.user.id} topic={supportTopic(topic)} reel={reel} correction={correction}/>;
}
function SupportContent({uid,topic,reel,correction}:{uid:string;topic:SupportTopic|null;reel:string|null;correction:ReturnType<typeof correctionRecord>}){
 const preset = topic ? supportTopics[topic] : null;
 const t=useEntryTheme(),router=useRouter(),{offline,revision}=useNetwork();
 const [onlyCorrections,setOnlyCorrections]=useState(Boolean(correction)),[historyPage,setHistoryPage]=useState(0);
 const [state,setState]=useState<{rows:Ticket[];error:string;more?:boolean}|null>(null),[refresh,setRefresh]=useState(0),[linkError,setLinkError]=useState("");
 useEffect(()=>{
  let live=true;const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);setState(null);
  async function load(){try{
   if(offline)throw Error("Reconnect to load private tickets.");
   const before=await readWithDeadline(()=>supabase.auth.getSession());if(before.error||!before.data.session||before.data.session.user.id!==uid)throw Error("Verify your account again.");
   const base=supabase.from("support_tickets");
   const result=await (onlyCorrections?base.select("id,subject,category,status,created_at,requester_id,description").eq("requester_id",uid).eq("category","team_request").eq("subject",correctionSubject).order("created_at",{ascending:false}).order("id",{ascending:false}).range(historyPage*correctionHistoryPageSize,(historyPage+1)*correctionHistoryPageSize).setHeader("Authorization","Bearer "+before.data.session.access_token).abortSignal(ctrl.signal):base.select("id,subject,category,status,created_at,requester_id").eq("requester_id",uid).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(50).setHeader("Authorization","Bearer "+before.data.session.access_token).abortSignal(ctrl.signal));
   const after=await readWithDeadline(()=>supabase.auth.getSession());if(ctrl.signal.aborted||result.error||after.error||after.data.session?.user.id!==uid||!Array.isArray(result.data)||result.data.some(row=>row.requester_id!==uid))throw Error("Tickets could not load. Try again.");
   if(onlyCorrections){const validated=ownedCorrectionPage(result.data,uid);if(!validated)throw Error("Invalid correction history");if(live)setState({rows:validated.rows as Ticket[],error:"",more:validated.more});}
   else if(live)setState({rows:(result.data??[]) as Ticket[],error:""});
  }catch(e){if(live)setState({rows:[],error:e instanceof Error?e.message:"Tickets unavailable."});}
  finally{clearTimeout(timer);}}
  void load();return()=>{live=false;clearTimeout(timer);ctrl.abort();};
 },[uid,offline,revision,refresh,onlyCorrections,historyPage]);
 const [correctionOpen,setCorrectionOpen]=useState(Boolean(correction)),[kind,setKind]=useState<CorrectionKind>(correction?.kind??"teams"),[field,setField]=useState<CorrectionField>("name"),[entityId,setEntityId]=useState(correction?.entityId??""),[proposed,setProposed]=useState(""),[source,setSource]=useState(""),[correctionMessage,setCorrectionMessage]=useState(""),[submitting,setSubmitting]=useState(false);
 const submitLock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 async function submitCorrection(){
  if(offline||submitLock.current||inFlight.current||process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED!=="true")return;
  const ticket=correctionTicket({kind,field,entityId,correction:proposed,source});
  if(!ticket){setCorrectionMessage("Check the record ID, proposed correction and optional public HTTPS evidence link.");return;}
  submitLock.current=true;setSubmitting(true);setCorrectionMessage("");
  try{
   const ticketId=await submitOwnedSupportTicket(uid,ticket,()=>readWithDeadline(()=>supabase.auth.getSession()),(row,token,signal)=>
    supabase.from("support_tickets").insert(row).setHeader("Authorization","Bearer "+token).select("id,requester_id").abortSignal(signal).single(),()=>alive.current);
   if(alive.current){setEntityId("");setProposed("");setSource("");setCorrectionMessage("Correction submitted for staff review. Reference: "+ticketId+". The directory has not been changed.");setOnlyCorrections(true);setHistoryPage(0);setRefresh(v=>v+1);}
  }catch{if(alive.current)setCorrectionMessage("Could not confirm submission. Check your existing tickets before retrying.");}
  finally{submitLock.current=false;if(alive.current)setSubmitting(false);}
 }
 const categories=["account","billing","verification","review","privacy","security","technical","team_request","general"] as const;
 const [subject,setSubject]=useState(reel?"Report a HoopFeed Reel":preset?.subject ?? "");
 const [category,setCategory]=useState<(typeof categories)[number]>(reel ? "security" : preset?.category ?? "general");
 const [description,setDescription]=useState(reel?`Reel: https://hoopcheck.online/feed#post-${reel}\nReason: `:"");
 const [saving,setSaving]=useState(false),[feedback,setFeedback]=useState("");
 const inFlight=useRef(false);
 async function submit(){
  if(inFlight.current||submitLock.current||offline)return;
  const cleanSubject=subject.trim(),cleanDescription=description.trim();
  if(cleanSubject.length<3||cleanSubject.length>160||cleanDescription.length<10||cleanDescription.length>5000){setFeedback("Enter a subject of 3–160 characters and an issue description of 10–5,000 characters.");return;}
  if(reel&&cleanDescription===`Reel: https://hoopcheck.online/feed#post-${reel}\nReason:`){setFeedback("Please enter the reason for reporting.");return;}
  inFlight.current=true;setSaving(true);setFeedback("");
  try{
   await submitOwnedSupportTicket(uid,{subject:cleanSubject,description:cleanDescription,category,priority:reel||topic==="scam"||topic==="compromised"?"high":"normal"},()=>readWithDeadline(()=>supabase.auth.getSession()),(row,token,signal)=>
    supabase.from("support_tickets").insert(row).setHeader("Authorization","Bearer "+token).select("id,requester_id").abortSignal(signal).single(),()=>alive.current);
   setSubject("");setDescription("");setCategory("general");setFeedback("Ticket submitted to HoopCheck support.");setRefresh(v=>v+1);
  }catch{if(alive.current)setFeedback("Ticket submission could not be confirmed. Refresh your tickets before trying again.");}
  finally{inFlight.current=false;if(alive.current)setSaving(false);}
 }

 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12,paddingBottom:100}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontFamily:"HoopCheckDisplay",fontSize:26}}>Help & Support</Text>
  <Text style={{color:t.muted}}>Get help with your account, billing, reviews, verification, security or directory records. Never include passwords or payment details.</Text>
  <GlassCard style={{gap:8}}><Text style={{color:t.foreground,fontWeight:"800",fontSize:18}}>{reel?"Report a HoopFeed Reel":preset?.subject ?? "Contact HoopCheck"}</Text>
  <Text style={{color:t.muted}}>Your ticket is sent privately to HoopCheck support. Do not include passwords, verification codes, or payment details.</Text>
  <Input accessibilityLabel="Ticket subject" placeholder="Subject" value={subject} onChangeText={setSubject} maxLength={160} editable={!saving}/>
  <Text style={{color:t.foreground,fontWeight:"700"}}>Category</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{categories.map(item=><Pressable key={item} accessibilityRole="button" accessibilityState={{selected:category===item,disabled:saving}} disabled={saving} onPress={()=>setCategory(item)} style={{padding:10,borderWidth:1,borderColor:category===item?t.accent:t.border,borderRadius:12}}><Text style={{color:category===item?t.accent:t.foreground}}>{item.replace("_"," ")}</Text></Pressable>)}</View>
  <Input accessibilityLabel="Describe the issue" placeholder="Describe the issue" value={description} onChangeText={setDescription} maxLength={5000} editable={!saving} multiline style={{minHeight:130,textAlignVertical:"top"}}/>
  {feedback?<Reveal><Text accessibilityRole="alert" style={{color:t.foreground}}>{feedback}</Text></Reveal>:null}
  <Button disabled={saving||offline} onPress={()=>void submit()}>{saving?"Submitting…":"Submit ticket"}</Button>
  {!topic&&!reel?<Button secondary onPress={()=>router.push({pathname:"/account/support",params:{topic:"scam"}})}>Report a suspicious offer</Button>:null}
  <Button secondary onPress={()=>{setLinkError("");void Linking.openURL("mailto:HoopCheck@outlook.com").catch(()=>setLinkError("Email app could not open. Contact HoopCheck@outlook.com."));}}>Email support</Button>{linkError?<Text accessibilityRole="alert" style={{color:t.foreground}}>{linkError}</Text>:null}
  </GlassCard>
  {process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED==="true"?<GlassCard style={{gap:8}}><Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800",fontSize:19}}>Data Correction Center</Text><Text style={{color:t.muted}}>Privately suggest a correction to a team or league record. Staff review submissions before making changes. Never include contracts, identity documents or private links.</Text><Button secondary onPress={()=>setCorrectionOpen(v=>!v)}>{correctionOpen?"Hide correction form":"Suggest a correction"}</Button>
    {correctionOpen?<><Text style={{color:t.foreground}}>Record type: {kind}</Text><View style={{gap:4}}>{correctionKinds.map(value=><Button key={value} secondary disabled={submitting} onPress={()=>setKind(value)}>{value===kind?"Selected: ":""}{value}</Button>)}</View><Input accessibilityLabel="Directory record ID" editable={!submitting} value={entityId} onChangeText={setEntityId} maxLength={36} placeholder="Record UUID" autoCapitalize="none"/><Text style={{color:t.foreground}}>Field: {field}</Text><View style={{gap:4}}>{correctionFields.map(value=><Button key={value} secondary disabled={submitting} onPress={()=>setField(value)}>{value===field?"Selected: ":""}{value}</Button>)}</View><Input accessibilityLabel="Proposed correction" editable={!submitting} value={proposed} onChangeText={setProposed} multiline maxLength={1000} placeholder="Describe the correction"/><Input accessibilityLabel="Public evidence URL" editable={!submitting} value={source} onChangeText={setSource} maxLength={500} autoCapitalize="none" placeholder="Optional public HTTPS link"/><Button disabled={submitting||offline} onPress={()=>void submitCorrection()}>{submitting?"Submitting…":"Submit for review"}</Button>{correctionMessage?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{correctionMessage}</Text>:null}</>:null}
  </GlassCard>:null}
  <ModerationAppeal uid={uid} onSubmitted={()=>setRefresh(v=>v+1)}/>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800",fontSize:19}}>My tickets</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary={onlyCorrections} disabled={saving||submitting} onPress={()=>{setState(null);setOnlyCorrections(false);setHistoryPage(0);setRefresh(v=>v+1);}}>All tickets</Button><Button secondary={!onlyCorrections} disabled={saving||submitting} onPress={()=>{setState(null);setOnlyCorrections(true);setHistoryPage(0);setRefresh(v=>v+1);}}>My directory corrections</Button><Button secondary disabled={saving||submitting} onPress={()=>setRefresh(v=>v+1)}>Refresh tickets</Button></View>
  {onlyCorrections?<Text style={{color:t.muted}}>A resolved or closed ticket does not by itself establish that a directory record changed.</Text>:null}
  {offline?<Text style={{color:t.muted}}>Reconnect to view your tickets.</Text>:!state?<Text accessibilityRole="progressbar" style={{color:t.muted}}>Loading tickets…</Text>:state.error?<Text accessibilityRole="alert" style={{color:t.foreground}}>{state.error}</Text>:state.rows.length?<>{state.rows.map(ticket=>{const record=onlyCorrections?correctionTrackingRecord({...ticket,description:ticket.description??""}):null;return <GlassCard key={ticket.id} style={{gap:5}}><Text style={{color:t.foreground,fontWeight:"800"}}>{ticket.subject}</Text><Text style={{color:t.muted}}>{onlyCorrections?correctionTrackingStatus(ticket.status):ticket.status} · {ticket.category}</Text>{onlyCorrections?<><Text style={{color:t.foreground}}>Ticket reference: {ticket.id}</Text><Text style={{color:t.muted}}>{record?record.kind+" · "+record.field+" · "+record.entityId:"Unstructured correction request."}</Text>{record?<Button secondary onPress={()=>{setLinkError("");void Linking.openURL("https://hoopcheck.online"+record.path).catch(()=>setLinkError("Directory record could not open."));}}>Open directory record</Button>:null}<Text style={{color:t.muted}}>{ticket.description}</Text></>:null}<Text style={{color:t.muted}}>{new Date(ticket.created_at).toLocaleString()}</Text></GlassCard>;})}{!onlyCorrections&&state.rows.length===50?<Text style={{color:t.muted}}>Showing your latest 50 tickets.</Text>:null}</>:<Text style={{color:t.muted}}>{onlyCorrections?"No directory corrections on this page.":"No support tickets yet."}</Text>}
  {onlyCorrections&&!offline&&state&&!state.error?<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={historyPage===0||saving||submitting} onPress={()=>{setState(null);setHistoryPage(v=>Math.max(0,v-1));}}>Previous corrections</Button><Text style={{color:t.muted}}>Page {historyPage+1}</Text><Button secondary disabled={!state.more||saving||submitting} onPress={()=>{setState(null);setHistoryPage(v=>v+1);}}>Next corrections</Button></View>:null}
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800",fontSize:19}}>Policies</Text>
  <Button secondary onPress={()=>router.push({pathname:"/account/policies",params:{kind:"privacy"}})}>Privacy policy</Button><Button secondary onPress={()=>router.push({pathname:"/account/policies",params:{kind:"terms"}})}>Terms of use</Button>
 </ScrollView>;
}
