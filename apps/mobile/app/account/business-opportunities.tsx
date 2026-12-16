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
export default function BusinessOpportunities(){
 const t=useEntryTheme(),{language}=useNativeLanguage(),{account}=useNativeAccount(),{offline}=useNetwork();
 const [type,setType]=useState<InquiryType>("sponsor"),[message,setMessage]=useState(""),[feedback,setFeedback]=useState(""),[saving,setSaving]=useState(false);
 const owner=account?.user.id,epoch=useRef(0),pending=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;epoch.current++;};},[]);
 useEffect(()=>{epoch.current++;setMessage("");setFeedback("");setSaving(false);},[owner]);
 async function submit(){
  if(!owner||offline||pending.current||message.trim().length<10||message.trim().length>3000)return;
  const version=epoch.current;pending.current=true;setSaving(true);setFeedback("");
  const current=()=>mounted.current&&version===epoch.current;
  try{
   await requireOnline();
   const {data,error}=await supabase.auth.getSession();
   if(error||!data.session||data.session.user.id!==owner||!current())throw Error("Session unavailable.");
   const receipt=await supabase.from("sponsor_inquiries").insert({user_id:owner,type,message:message.trim()}).setHeader("Authorization","Bearer "+data.session.access_token);
   const after=await supabase.auth.getSession();
   if(!current()||!sameReviewSession(data.session,after.data.session))return;
   if(receipt.error||after.error)throw Error("Inquiry not confirmed.");
   setMessage("");setFeedback("Your inquiry has been submitted.");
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
 </ScrollView>;
}
