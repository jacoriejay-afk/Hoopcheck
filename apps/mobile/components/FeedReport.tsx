import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {reportText,reportCategoryText,type ReportCopyKey} from "../../../lib/mobile-copy/feed-report-copy";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { reportVisibleFeedContent, validFeedReportTarget } from "../src/native/feedReport";

export function FeedReport({uid,postId,authorId,commentId,active}:{uid:string;postId:string;authorId:string;commentId?:string;active:()=>boolean}){
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const rt=(key:ReportCopyKey)=>reportText(language,key);
  const t=useEntryTheme();
  const [open,setOpen]=useState(false),[reason,setReason]=useState(""),[message,setMessage]=useState<""|"success"|"failure">(""),[busy,setBusy]=useState(false),[sent,setSent]=useState(false);
  const locked=useRef(false),mounted=useRef(false),currentActive=useRef(active);
  useEffect(()=>{currentActive.current=active;},[active]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const current=()=>mounted.current&&currentActive.current();
  const target={uid,postId,authorId,commentId};
  if(!validFeedReportTarget(target))return null;
  async function submit(){
    const clean=reason.trim();
    if(locked.current||sent||!current()||clean.length<10||clean.length>500)return;
    locked.current=true;setBusy(true);setMessage("");
    const ctrl=new AbortController(),deadline=setTimeout(()=>ctrl.abort(),15000);
    try{
      await reportVisibleFeedContent(supabase,target,clean,ctrl.signal,current);
      if(current()){setSent(true);setReason("");setOpen(false);setMessage("success");}
    }catch{if(current())setMessage("failure");}
    finally{clearTimeout(deadline);locked.current=false;if(current())setBusy(false);}
  }
  return <View style={{gap:5,alignSelf:"stretch"}}>
    <Pressable accessibilityRole="button" accessibilityLabel={rt(commentId?"comment":"post")} accessibilityState={{expanded:open,disabled:sent}} disabled={sent} onPress={()=>setOpen(v=>!v)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent,fontSize:12,fontWeight:"700"}}>{sent?rt("reported"):ft("Report")}</Text></Pressable>
    {open?<><Text style={{color:t.muted}}>{rt("question")} {ft("Never include passwords, verification codes or payment details.")}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{["Suspected recruitment scam","Possible account impersonation","Suspicious payment request","Misleading or manipulated media","Spam or repeated unwanted contact"].map(category=><Pressable key={category} accessibilityRole="button" disabled={busy} onPress={()=>setReason(previous=>previous.startsWith(category)?previous:(category+": "+previous).slice(0,500))} style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,borderWidth:1,borderColor:t.border,borderRadius:10}}><Text style={{color:t.foreground,fontSize:12}}>{reportCategoryText(language,category)}</Text></Pressable>)}</View><TextInput accessibilityLabel={rt("reason")} multiline maxLength={500} editable={!busy} value={reason} onChangeText={setReason} placeholder={rt("reason")} placeholderTextColor={t.muted} style={{color:t.foreground,minHeight:64,borderColor:t.border,borderWidth:1,borderRadius:8,padding:8}}/><Pressable accessibilityRole="button" disabled={busy||reason.trim().length<10} onPress={()=>void submit()} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent,fontWeight:"700"}}>{rt(busy?"submitting":"submit")}</Text></Pressable><Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setOpen(false);setReason("");}} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.muted}}>{ft("Cancel")}</Text></Pressable></>:null}
    {message?<Text accessibilityRole="alert" style={{color:t.foreground,fontSize:12}}>{rt(message)}</Text>:null}
  </View>;
}
