import { GlassSurface } from "./GlassSurface";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { nativeText, nativeDirection } from "../src/native/languageCopy";
import { useEntryTheme } from "../src/theme";

export const appLanguages = [
  ["en","English"],["es","Español"],["fr","Français"],["de","Deutsch"],
  ["tr","Türkçe"],["pt","Português"],["it","Italiano"],["el","Ελληνικά"],
  ["ar","العربية"],["ru","Русский"],["az","Azərbaycanca"],["pl","Polski"],
  ["zh","简体中文"],["ja","日本語"],["sr","Српски"],["fi","Suomi"],
  ["he","עברית"],["lt","Lietuvių"],["uk","Українська"],
] as const;
export type AppLanguage = typeof appLanguages[number][0];
export const isAppLanguage = (value: unknown): value is AppLanguage => appLanguages.some(([code]) => code === value);
export function deviceLanguage(): AppLanguage {
  try {
    const code = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().split(/[-_]/)[0];
    return isAppLanguage(code) ? code : "en";
  } catch { return "en"; }
}

export function LanguagePicker({value,onChange,disabled=false}:{value:AppLanguage;onChange:(value:AppLanguage)=>void;disabled?:boolean}) {
  const theme = useEntryTheme();
  const [expanded,setExpanded] = useState(false);
  const selected = appLanguages.find(([code])=>code===value)?.[1] ?? "English";
  return <View style={{gap:8,direction:nativeDirection(value)}}>
    <Text accessibilityRole="header" style={{color:theme.foreground,fontWeight:"700"}}>{nativeText(value,"language")}</Text>
    <GlassSurface navigation branded style={{borderRadius:16}}><Pressable accessibilityRole="button" accessibilityLabel={`${nativeText(value,"language")}: ${selected}`} accessibilityState={{expanded,disabled}} disabled={disabled} onPress={()=>setExpanded(old=>!old)} style={{minHeight:48,justifyContent:"center",paddingHorizontal:12,borderRadius:12}}>
      <Text style={{color:theme.foreground,fontWeight:"700"}}>{selected} {expanded?"▴":"▾"}</Text>
    </Pressable></GlassSurface>
    {expanded?<View accessibilityRole="radiogroup" accessibilityLabel={nativeText(value,"language")} style={{gap:4}}>
      {appLanguages.map(([code,label])=><Pressable key={code} accessibilityRole="radio" aria-checked={code===value} accessibilityState={{checked:code===value,disabled}} disabled={disabled} onPress={()=>{setExpanded(false);onChange(code);}} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:10,backgroundColor:code===value?theme.accentSurface:theme.surface}}><Text style={{color:theme.foreground}}>{label}{code===value?" ✓":""}</Text></Pressable>)}
    </View>:null}
    <Text style={{color:theme.muted,fontSize:12}}>{nativeText(value,"partial")}</Text>
  </View>;
}
