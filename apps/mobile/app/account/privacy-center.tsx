import { privacyRequestStatusText, privacySettingsText } from "../../../../lib/mobile-copy/privacy-settings-copy";
import { nativeDirection } from "../../src/native/languageCopy";
import {launchAccountText} from "../../../../lib/mobile-copy/launch-account-copy";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { settingsAlertText } from "../../../../lib/mobile-copy/settings-alert-copy";
import { formatNativeDate } from "../../src/native/languageFormat";
import { BrandHeading } from "../../components/BrandHeading";
import { Reveal } from "../../components/Motion";
import {AccountExportJobs} from "../../components/AccountExportJobs";
import {durableExportEnabled} from "../../src/native/accountExport";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView ,View} from "react-native";
import { AppText as Text } from "../../components/AppText";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Button, GlassCard, Input } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useNetwork } from "../../src/native/network";
import { supabase } from "../../src/lib/supabase";
import { readWithDeadline } from "../../src/native/readDeadline";
import { privacyRequestLabels, privacyRequestPayload, privacyRequestRows, type PrivacyRequest, type PrivacyRequestType } from "../../src/native/privacyRequests";

async function privacyRequestToken(owner: string) {
  const {data, error} = await readWithDeadline(() => supabase.auth.getSession());
  if (error || data.session?.user.id !== owner) throw Error("Account changed.");
  const token = data.session.access_token;
  const verified = await readWithDeadline(() => supabase.auth.getUser(token));
  if (verified.error || verified.data.user?.id !== owner) throw Error("Account changed.");
  return token;
}

export default function PrivacyCenter() {
  const t = useEntryTheme(), { account, loading, retry } = useNativeAccount();
  const {language} = useNativeLanguage();
  const copy = (key: Parameters<typeof privacySettingsText>[1]) => privacySettingsText(language,key);
  const { request } = useLocalSearchParams<{ request?: string }>();
  const initialType: PrivacyRequestType = request === "deletion" || request === "export" ? request : "access";
  if (!account) return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{direction:nativeDirection(language),padding:20,gap:12}}>
    <Text style={{color:t.foreground}}>{copy(loading?"verifying":"verifyNotice")}</Text>
    <Button secondary disabled={loading} onPress={retry}>{copy("verifyAccess")}</Button>
  </ScrollView>;
  return <Requests key={account.user.id + ":" + initialType} owner={account.user.id} initialType={initialType}/>;
}
function Requests({owner,initialType}:{owner:string;initialType:PrivacyRequestType}) {
  const {language}=useNativeLanguage();
  const copy=(key:Parameters<typeof privacySettingsText>[1])=>privacySettingsText(language,key);
  const t=useEntryTheme(),router=useRouter(),{offline,revision}=useNetwork();
  const [type,setType]=useState<PrivacyRequestType>(initialType),[details,setDetails]=useState("");
  const [rows,setRows]=useState<PrivacyRequest[]|null>(null),[loadError,setLoadError]=useState(false);
  const [limit,setLimit]=useState(50),[more,setMore]=useState(false),[refresh,setRefresh]=useState(0);
  const [saving,setSaving]=useState(false),[feedback,setFeedback]=useState<"invalidDetails"|"verifyNotice"|"submitted"|"unconfirmed"|null>(null),[uncertain,setUncertain]=useState(false);
  const inFlight=useRef(false),authGeneration=useRef(0),mounted=useRef(true),activeRead=useRef<AbortController|null>(null);
  useEffect(()=>{
    mounted.current=true;
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||session?.user.id!==owner){
        authGeneration.current++;
        activeRead.current?.abort();
        setRows(null);setDetails("");setFeedback(null);setRefresh(v=>v+1);
      }
    });
    return ()=>{mounted.current=false;authGeneration.current++;data.subscription.unsubscribe();};
  },[owner]);
  useEffect(()=>{
    let live=true;const generation=authGeneration.current,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    setRows(null);setMore(false);setLoadError(false);
    if(offline){clearTimeout(timer);return;}
    activeRead.current=controller;
    void(async()=>{try{
      const token=await privacyRequestToken(owner);
      if(!live||generation!==authGeneration.current)return;
      if(controller.signal.aborted)throw Error("read");
      const result=await supabase.from("privacy_requests").select("id,request_type,status,details,created_at").eq("requester_id",owner).order("created_at",{ascending:false}).order("id",{ascending:false}).range(0,limit).setHeader("Authorization", "Bearer "+token).abortSignal(controller.signal);
      if(result.error||controller.signal.aborted)throw Error("read");
      await privacyRequestToken(owner);
      if(controller.signal.aborted)throw Error("read");
      const values=privacyRequestRows(result.data??[]);
      if(live&&generation===authGeneration.current){setRows(values.slice(0,limit));setMore(values.length>limit);setUncertain(false);}
    }catch{if(live&&generation===authGeneration.current)setLoadError(true);}finally{clearTimeout(timer);}})();
    return()=>{live=false;clearTimeout(timer);controller.abort();if(activeRead.current===controller)activeRead.current=null;};
  },[owner,offline,revision,refresh,limit]);
  async function submit(){
    if(inFlight.current||offline||uncertain)return;
    let payload;try{payload=privacyRequestPayload(owner,type,details);}catch{const len=details.trim().length;setFeedback(len<10||len>5000?"invalidDetails":"verifyNotice");return;}
    inFlight.current=true;setSaving(true);setFeedback(null);
    const generation=authGeneration.current;
    const current=()=>mounted.current&&generation===authGeneration.current;
    try{
      const token=await privacyRequestToken(owner);
      if(!current())return;
      const result=await supabase.from("privacy_requests").insert(payload).setHeader("Authorization", "Bearer "+token);
      if(result.error)throw result.error;
      await privacyRequestToken(owner);
      if(!current())return;
      setDetails("");setFeedback("submitted");setRefresh(v=>v+1);
    }catch{if(current()){setUncertain(true);setFeedback("unconfirmed");}}
    finally{inFlight.current=false;if(mounted.current)setSaving(false);}
  }
  return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{direction:nativeDirection(language),padding:16,gap:12,paddingBottom:100}} keyboardShouldPersistTaps="handled">
    <BrandHeading accessibilityRole="header" size="page">{copy("title")}</BrandHeading>
    <Text style={{color:t.muted}}>{copy("intro")}</Text>
    <GlassCard style={{gap:10}}>
      <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800",fontSize:18}}>{privacySettingsText(language, "makeRequest")}</Text>
      {(Object.keys(privacyRequestLabels) as PrivacyRequestType[]).map(key=><Pressable key={key} accessibilityRole="radio" accessibilityState={{checked:type===key,disabled:saving}} disabled={saving} onPress={()=>setType(key)} style={{padding:12,borderWidth:1,borderColor:type===key?t.accent:t.border,borderRadius:12}}><Text style={{color:type===key?t.accent:t.foreground}}>{launchAccountText(language,key)}</Text></Pressable>)}
      {type==="deletion"?<Text style={{color:t.muted}}>{copy("deletionReview")}</Text>:null}
      <Input accessibilityLabel={privacySettingsText(language, "details")} placeholder={privacySettingsText(language, "placeholder")} multiline value={details} onChangeText={setDetails} maxLength={5000} editable={!saving} style={{minHeight:130,textAlignVertical:"top"}}/>
      {type==="export"?<Text style={{color:t.muted}}>{copy("exportReview")}</Text>:null}
      <Text style={{color:t.muted}}>{copy("sensitive")}</Text>
      {feedback?<Reveal><Text accessibilityRole="alert" style={{color:t.foreground}}>{copy(feedback)}</Text></Reveal>:null}
      <Button disabled={offline||saving||uncertain} onPress={()=>void submit()}>{saving?copy("loading"):copy("submit")}</Button>
    </GlassCard>
    <View accessibilityLabel="Personal data export">
      {durableExportEnabled?<AccountExportJobs key={owner} owner={owner} offline={offline}/>:<GlassCard style={{gap:8}}>
        <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800",fontSize:18}}>Personal data export</Text>
        <Text style={{color:t.muted}}>Direct export is currently unavailable in this build. You can submit an export request above.</Text>
        <Button secondary onPress={()=>setType("export")}>Select export request</Button>
      </GlassCard>}
    </View>
    <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800",fontSize:19}}>{privacySettingsText(language, "yourRequests")}</Text>
    <Button secondary disabled={saving||offline} onPress={()=>setRefresh(v=>v+1)}>{privacySettingsText(language, "refresh")}</Button>
    {offline?<Text style={{color:t.muted}}>{privacySettingsText(language, "offline")}</Text>:loadError?<Text accessibilityRole="alert" style={{color:t.foreground}}>{copy("loadError")}</Text>:rows===null?<Text accessibilityRole="progressbar" style={{color:t.muted}}>{privacySettingsText(language, "loading")}</Text>:rows.length?rows.map(row=><GlassCard key={row.id} style={{gap:6}}><Text style={{color:t.foreground,fontWeight:"800"}}>{launchAccountText(language,row.request_type)}</Text><Text style={{color:t.muted}}>{privacyRequestStatusText(language,row.status)}</Text><Text style={{color:t.muted}}>{formatNativeDate(language,row.created_at,{dateStyle:"medium",timeStyle:"short"})}</Text><Text style={{color:t.foreground}}>{row.details}</Text></GlassCard>):<Text style={{color:t.muted}}>{privacySettingsText(language, "empty")}</Text>}
    {more&&!offline?<Button secondary onPress={()=>setLimit(v=>v+50)}>{copy("loadMore")}</Button>:null}
    <Button secondary onPress={()=>router.push({pathname:"/legal",params:{document:"privacy"}})}>{copy("privacyPolicy")}</Button>
    <Button secondary onPress={()=>router.push("/account/support")}>{settingsAlertText(language,"support")}</Button>
  </ScrollView>;
}
