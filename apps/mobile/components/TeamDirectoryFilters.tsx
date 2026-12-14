import {directoryCountryLabel,directoryDiscoveryText,directoryLabelMatches,type directoryDiscoveryKeys} from "../../../lib/mobile-copy/directory-discovery-copy";
import {countryFlag} from "../src/countryFlag";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeDirection} from "../src/native/languageCopy";
import { useEffect,useState } from "react";
import { ScrollView,Pressable,Text,View,useWindowDimensions } from "react-native";
import { Sheet } from "./Sheet";
import { Button,Input } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { readTeamFacets,EMPTY_TEAM_FACET,type TeamFacet } from "../src/native/teamDirectory";

type Options=Awaited<ReturnType<typeof readTeamFacets>>;
export function TeamDirectoryFilters({women,value,onClose,onApply}:{women:boolean;value:TeamFacet;onClose:()=>void;onApply:(facet:TeamFacet)=>void}){
 const t=useEntryTheme();
 const {language}=useNativeLanguage();
 const direction=nativeDirection(language);
 const {width,fontScale,height}=useWindowDimensions();
 const stackControls=width<365||fontScale>1.2;
 const copy=(key:typeof directoryDiscoveryKeys[number])=>directoryDiscoveryText(language,key);
 const countryLabel=(value:string)=>directoryCountryLabel(language,value,countryFlag(value));
 const [chosen,setChosen]=useState(value),[options,setOptions]=useState<Options|null>(null),[search,setSearch]=useState(""),[error,setError]=useState(""),[revision,setRevision]=useState(0);
 const [stage,setStage]=useState<"country"|"league">(value.country?"league":"country");
 useEffect(()=>{
  const controller=new AbortController();let alive=true;const deadline=setTimeout(()=>controller.abort(),15000);
  setOptions(null);setError("");
  void readTeamFacets(supabase,women,controller.signal).then(result=>{if(alive&&!controller.signal.aborted)setOptions(result);else if(alive)setError("timeout");}).catch(()=>{if(alive)setError("unavailable");}).finally(()=>clearTimeout(deadline));
  return()=>{alive=false;clearTimeout(deadline);controller.abort();};
 },[women,revision]);
 const countries=(options?.countries??[]).filter(row=>directoryLabelMatches(language,countryLabel(row.country),row.country,search)).sort((a,b)=>countryLabel(a.country).localeCompare(countryLabel(b.country),language));
 const leagues=(options?.countries.find(row=>row.country===chosen.country)?.leagues??[]).filter(name=>directoryLabelMatches(language,name,name,search)).sort((a,b)=>a.localeCompare(b,language));
 return <Sheet open onClose={onClose} title={copy("filters")+": "+copy("country")+" · "+copy("league")}>
  <View style={{direction,gap:8}}>
   <View style={{flexDirection:stackControls?"column":"row",gap:8,flexWrap:stackControls?"nowrap":"wrap"}}><Button secondary accessibilityState={{selected:stage==="country"}} onPress={()=>{setStage("country");setSearch("");}}>{copy("country")}: {chosen.country?countryLabel(chosen.country):copy("allCountries")}</Button><Button secondary accessibilityState={{selected:stage==="league",disabled:!chosen.country}} disabled={!chosen.country} onPress={()=>{setStage("league");setSearch("");}}>{copy("league")}: {chosen.league||copy("allLeagues")}</Button></View>
   <Input accessibilityLabel={copy(stage==="country"?"findCountries":"findLeagues")} placeholder={copy(stage==="country"?"findCountries":"findLeagues")} value={search} onChangeText={setSearch} style={{textAlign:direction==="rtl"?"right":"left"}}/>
   {!options&&!error?<Text style={{color:t.muted}}>{copy("loading")}</Text>:null}
   {error?<><Text accessibilityRole="alert" style={{color:t.muted}}>{copy("error")}</Text><Button secondary onPress={()=>setRevision(n=>n+1)}>{copy("retry")}</Button></>:null}
   {options&&!options.complete?<Text style={{color:t.muted,fontSize:12}}>{copy("bounded")}</Text>:null}
   <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={{maxHeight:Math.min(260,Math.max(120,height*0.34))}}>
    <Pressable accessibilityRole="button" onPress={()=>{if(stage==="country"){setChosen(EMPTY_TEAM_FACET);setSearch("");}else setChosen(c=>({...c,league:""}));}} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent}}>{copy(stage==="country"?"allCountries":"allLeagues")}</Text></Pressable>
    {stage==="country"?countries.map(row=><Pressable key={row.country} accessibilityRole="button" accessibilityState={{selected:chosen.country===row.country}} onPress={()=>{setChosen({country:row.country,league:""});setStage("league");setSearch("");}} style={{minHeight:44,justifyContent:"center",borderBottomWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{countryLabel(row.country)}</Text></Pressable>):leagues.map(name=><Pressable key={name} accessibilityRole="button" accessibilityState={{selected:chosen.league===name}} onPress={()=>setChosen(c=>({...c,league:name}))} style={{minHeight:44,justifyContent:"center",borderBottomWidth:1,borderColor:t.border}}><Text style={{color:chosen.league===name?t.accent:t.foreground}}>{name}</Text></Pressable>)}
    {options&&(stage==="country"?countries.length===0:leagues.length===0)?<Text style={{color:t.muted,paddingVertical:8}}>{copy("noResults")}</Text>:null}
   </ScrollView>
   <Button onPress={()=>onApply(chosen)}>{copy("apply")}</Button>
   <Button secondary onPress={()=>onApply(EMPTY_TEAM_FACET)}>{copy("reset")}</Button>
  </View>
 </Sheet>;
}
