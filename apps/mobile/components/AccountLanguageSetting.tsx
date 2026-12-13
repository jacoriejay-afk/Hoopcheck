import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { getOwnProfile } from "../../../lib/auth/own-profile";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeText, nativeDirection } from "../src/native/languageCopy";
import { LanguagePicker, isAppLanguage, type AppLanguage } from "./LanguagePicker";

async function loadLanguage(owner:string):Promise<AppLanguage> {
  const {data,error}=await getOwnProfile<{id:string;preferred_language?:unknown}>(supabase,owner,{origin:process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online"});
  if(error||!data||data.id!==owner||!isAppLanguage(data.preferred_language))throw Error("Language preference could not be verified.");
  return data.preferred_language;
}

export function AccountLanguageSetting({owner}:{owner:string}) {
  const theme=useEntryTheme();
  const {language,confirmLanguage}=useNativeLanguage();
  const [value,setValue]=useState<AppLanguage|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const active=useRef(false);
  const writing=useRef(false);
  const reload=useCallback(async()=>{
    setBusy(true);setError("");
    try {const next=await loadLanguage(owner);if(active.current){setValue(next);confirmLanguage(owner,next);}}
    catch {if(active.current){setValue(null);setError("Language preference could not be loaded. Try again.");}}
    finally {if(active.current)setBusy(false);}
  },[owner,confirmLanguage]);
  useEffect(()=>{active.current=true;void reload();return()=>{active.current=false;};},[reload]);
  async function save(next:AppLanguage){
    if(writing.current||busy||!isAppLanguage(next)||next===value)return;
    writing.current=true;setBusy(true);setError("");
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const session=await supabase.auth.getSession();
      if(!active.current||session.error||session.data.session?.user.id!==owner)throw Error("Account changed");
      const token=session.data.session.access_token;
      const result=await supabase.from("profiles").update({preferred_language:next}).eq("id",owner).select("id").setHeader("Authorization",`Bearer ${token}`).abortSignal(controller.signal).maybeSingle();
      if(result.error||result.data?.id!==owner)throw Error("Save not confirmed");
      const confirmed=await loadLanguage(owner);
      if(confirmed!==next)throw Error("Readback mismatch");
      if(active.current){setValue(confirmed);confirmLanguage(owner,confirmed);}
    }catch{if(active.current){setError("Language save could not be confirmed. Reload your preference before trying again.");setValue(null);}}
    finally{clearTimeout(timer);writing.current=false;if(active.current)setBusy(false);}
  }
  return <View style={{gap:8,direction:nativeDirection(value??language)}}>
    <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{nativeText(value??language,"region")}</Text>
    {value?<LanguagePicker value={value} disabled={busy} onChange={next=>void save(next)}/>:<Text style={{color:theme.muted}}>{nativeText(value??language,busy?"loading":"unavailable")}</Text>}
    {error?<><Text accessibilityRole="alert" style={{color:theme.foreground}}>{error}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void reload()} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent}}>{nativeText(value??language,"reload")}</Text></Pressable></>:null}
  </View>;
}
