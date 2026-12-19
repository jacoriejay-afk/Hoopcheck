import {useEffect,useRef,useState} from "react";
import {ScrollView,View} from "react-native";
import {AppText as Text} from "../../components/AppText";
import {Button,Input} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useNetwork,requireOnline} from "../../src/native/network";
import {supabase} from "../../src/lib/supabase";
import {sameReviewSession} from "../../src/native/reviewAccess";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
import {BrandHeading} from "../../components/BrandHeading";
const options=[["sponsor","Sponsor recommendation / partnership"],["donate","Donate / support inquiry"],["inquire","General business inquiry"]] as const;
type InquiryType=(typeof options)[number][0];
type Receipt={id:string;type:InquiryType;created_at:string;inbox_status:"new"|"in_progress"|"closed"|null};
const receiptLabels={new:"New",in_progress:"In progress",closed:"Closed"} as const;
export default function BusinessOpportunities(){
 const t=useEntryTheme(),{language}=useNativeLanguage(),{account}=useNativeAccount(),{offline}=useNetwork();
 const [type,setType]=useState<InquiryType>("sponsor"),[message,setMessage]=useState(""),[feedback,setFeedback]=useState(""),[saving,setSaving]=useState(false);
 const [receipts,setReceipts]=useState<Receipt[]>([]),[receiptState,setReceiptState]=useState<"idle"|"loading"|"ready"|"error">("idle"),[revision,setRevision]=useState(0);
 const owner=account?.user.id,epoch=useRef(0),pending=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;epoch.current++;};},[]);
 useEffect(()=>{epoch.current++;setMessage("");setFeedback("");setSaving(false);},[owner]);
 useEffect(()=>{
  const request=new AbortController();
  setReceipts([]);setReceiptState("idle");
  if(!owner||offline)return ()=>request.abort();
  const current=()=>!request.signal.aborted;
  setReceiptState("loading");
  const {data:auth}=supabase.auth.onAuthStateChange(event=>{
   if(event==="SIGNED_OUT"||event==="SIGNED_IN"){
    request.abort();setReceipts([]);setReceiptState("idle");
   }
  });
  void (async()=>{
   try{
    const before=await supabase.auth.getSession(),session=before.data.session;
    if(before.error||!session||session.user.id!==owner||!current())throw Error();
    const identity=await supabase.auth.getUser(session.access_token);
    if(identity.error||identity.data.user?.id!==owner||!current())throw Error();
    const result=await supabase.rpc("my_business_inquiries").setHeader("Authorization","Bearer "+session.access_token).abortSignal(request.signal);
    const after=await supabase.auth.getSession();
    if(!current())return;
    if(result.error||after.error||!sameReviewSession(session,after.data.session))throw Error();
    setReceipts((result.data||[]) as Receipt[]);setReceiptState("ready");
   }catch{if(current()){setReceipts([]);setReceiptState("error");}}
  })();
  return()=>{auth.subscription.unsubscribe();request.abort();};
 },[owner,offline,revision]);
 async function submit(){
  if(!owner||offline||pending.current||message.trim().length<10||message.trim().length>3000)return;
  const version=epoch.current;pending.current=true;setSaving(true);setFeedback("");
  const current=()=>mounted.current&&version===epoch.current;
  try{
   await requireOnline();
   const {data,error}=await supabase.auth.getSession();
   if(error||!data.session||data.session.user.id!==owner||!current())throw Error("Session unavailable.");
   const identity=await supabase.auth.getUser(data.session.access_token);
   const live=await supabase.auth.getSession();
   if(identity.error||identity.data.user?.id!==owner||live.error||!sameReviewSession(data.session,live.data.session)||!current())throw Error("Session unavailable.");
   const receipt=await supabase.from("sponsor_inquiries").insert({user_id:owner,type,message:message.trim()}).setHeader("Authorization","Bearer "+data.session.access_token);
   const after=await supabase.auth.getSession();
   if(!current()||!sameReviewSession(data.session,after.data.session))return;
   if(receipt.error||after.error)throw Error("Inquiry not confirmed.");
   setMessage("");setFeedback("Your inquiry has been submitted.");setRevision(value=>value+1);
  }catch{if(current())setFeedback("Submission could not be confirmed. Contact HoopCheck support before retrying.");}
  finally{pending.current=false;if(current())setSaving(false);}
 }
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,paddingBottom:100,gap:14,direction:nativeDirection(language)}} keyboardShouldPersistTaps="handled">
 <BrandHeading accessibilityRole="header">Business Opportunities</BrandHeading>
 <Text style={{color:t.muted}}>Discuss athlete ambassador campaigns, sponsorships, strategic partnerships or general business opportunities. Inquiries start a conversation; agreements are separate.</Text>
 <View style={{gap:8}}>{options.map(([value,label])=><Button key={value} secondary={type!==value} disabled={saving} onPress={()=>setType(value)}>{type===value?"Selected: ":""}{label}</Button>)}</View>
 <Input accessibilityLabel="Business inquiry" placeholder="Tell us what you have in mind" value={message} onChangeText={setMessage} multiline editable={!saving} maxLength={3000}/>
 <Text style={{color:t.muted}}>{message.length}/3000</Text>
 <Button disabled={!owner||offline||saving||message.trim().length<10} onPress={()=>void submit()}>{saving?"Submitting…":"Submit inquiry"}</Button>
 {offline?<Text style={{color:t.muted}}>Reconnect to submit.</Text>:null}
 {feedback?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{feedback}</Text>:null}
 {owner&&<View style={{gap:10}}>
  <BrandHeading accessibilityRole="header">My business inquiries</BrandHeading>
  <Button secondary disabled={offline||receiptState==="loading"} onPress={()=>setRevision(value=>value+1)}>Refresh status</Button>
  {receiptState==="loading"&&<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Loading inquiry status…</Text>}
  {receiptState==="error"&&<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Inquiry tracking is unavailable.</Text>}
  {receiptState==="ready"&&!receipts.length&&<Text style={{color:t.muted}}>No inquiries yet.</Text>}
  {receipts.map(row=><Text key={row.id} style={{color:t.foreground}}>{options.find(([type])=>type===row.type)?.[1]??"Business inquiry"} · {new Date(row.created_at).toLocaleDateString(language)} · {row.inbox_status?receiptLabels[row.inbox_status]:"Status not available"}</Text>)}
 </View>}
 </ScrollView>;
}
