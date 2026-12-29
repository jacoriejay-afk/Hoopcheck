import { guardNativeRawHttp } from "../src/native/reviewRawEffects";
import { nativeEnvironment } from "../src/lib/runtimeEnvironment";
import { getReviewOwnProfile } from "../src/native/reviewOwnProfile.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { getOwnProfile } from "../../../lib/auth/own-profile";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { readStoredAccountLanguage } from "../src/native/accountLanguage";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";
import { nativeText, nativeDirection } from "../src/native/languageCopy";
import { LanguagePicker, isAppLanguage, type AppLanguage } from "./LanguagePicker";

async function loadLanguage(owner:string):Promise<AppLanguage|null> {
  const {data,error}=nativeEnvironment().review ? await getReviewOwnProfile(supabase,owner) : await guardNativeRawHttp(()=>getOwnProfile<{id:string;preferred_language?:unknown}>(supabase,owner,{origin:process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online"}));
  if(error||!data||data.id!==owner)throw Error("Language preference could not be verified.");
  return readStoredAccountLanguage(data.preferred_language);
}

export function AccountLanguageSetting({owner}:{owner:string}) {
  const theme=useEntryTheme();
  const {language,confirmLanguage}=useNativeLanguage();
  const [value,setValue]=useState<AppLanguage|null|undefined>(undefined);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<"languageLoadError"|"languageSaveError"|null>(null);
  const active=useRef(false);
  const writing=useRef(false);
  const reload=useCallback(async()=>{
    setBusy(true);setError(null);
    try {const next=await loadLanguage(owner);if(active.current){setValue(next);if(next)confirmLanguage(owner,next);}}
    catch {if(active.current){setValue(undefined);setError("languageLoadError");}}
    finally {if(active.current)setBusy(false);}
  },[owner,confirmLanguage]);
  useEffect(()=>{active.current=true;void reload();return()=>{active.current=false;};},[reload]);
  async function save(next:AppLanguage){
    if(writing.current||busy||!isAppLanguage(next)||next===value)return;
    writing.current=true;setBusy(true);setError(null);
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const session=await supabase.auth.getSession();
      if(!active.current||session.error||session.data.session?.user.id!==owner)throw Error("Account changed");
      const token=session.data.session.access_token;
      const result=await supabase.from("profiles").update({preferred_language:next}).eq("id",owner).select("id").setHeader("Authorization",`Bearer ${token}`).abortSignal(controller.signal).maybeSingle();
      if(!active.current||controller.signal.aborted||result.error||result.data?.id!==owner)throw Error("Save not confirmed");
      const confirmed=await loadLanguage(owner);
      if(controller.signal.aborted||confirmed!==next)throw Error("Readback mismatch");
      if(active.current){setValue(confirmed);confirmLanguage(owner,confirmed);}
    }catch{if(active.current){setError("languageSaveError");setValue(undefined);}}
    finally{clearTimeout(timer);writing.current=false;if(active.current)setBusy(false);}
  }
  return <View style={{gap:8,direction:nativeDirection(value??language)}}>
    <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{nativeText(value??language,"region")}</Text>
    {value!==undefined?<LanguagePicker value={value??language} disabled={busy} onChange={next=>void save(next)}/>:<Text style={{color:theme.muted}}>{nativeText(value??language,busy?"loading":"unavailable")}</Text>}
    {error?<><Text accessibilityRole="alert" style={{color:theme.foreground}}>{settingsAlertText(language,error)}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void reload()} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent}}>{nativeText(value??language,"reload")}</Text></Pressable></>:null}
  </View>;
}
