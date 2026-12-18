import {useEffect,useRef,useState} from "react";
import {TextInput,View} from "react-native";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {supabase} from "../src/lib/supabase";
import {useEntryTheme} from "../src/theme";
import {cleanDirectorySearch,searchDirectory,type SearchRow} from "../src/native/directorySearch";

export function CurrentTeamPicker({disabled,offline,onSelect}:{disabled:boolean;offline:boolean;onSelect:(name:string)=>void}){
 const t=useEntryTheme();
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[kind,setKind]=useState<"teams"|"women">("teams");
 const [rows,setRows]=useState<SearchRow[]>([]),[status,setStatus]=useState<"idle"|"loading"|"ready"|"error">("idle");
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 function reset(){request.current?.abort();request.current=null;setRows([]);setStatus("idle");}
 async function search(){
  if(disabled||offline||cleanDirectorySearch(query).length<2)return;
  reset();const controller=new AbortController();request.current=controller;setStatus("loading");
  try{
   const groups=await searchDirectory(supabase,query,false,{},controller.signal,{},kind);
   if(controller.signal.aborted||request.current!==controller)return;
   const group=groups.find(item=>item.kind===kind);
   if(!group||group.failed){setStatus("error");return;}
   setRows(group.rows.filter(item=>typeof item.name==="string"&&item.name.trim().length>0&&item.name.trim().length<=160));
   setStatus("ready");
  }catch{
   if(!controller.signal.aborted&&request.current===controller)setStatus("error");
  }
 }
 return <View style={{gap:8}}>
  <Button secondary disabled={disabled||offline} onPress={()=>{reset();setOpen(!open);}}>{open?"Close team search":"Choose from team directory"}</Button>
  {open?<View style={{gap:8}}>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
      <Button secondary={kind!=="teams"} disabled={disabled} onPress={()=>{reset();setKind("teams");}}>Men’s teams</Button>
      <Button secondary={kind!=="women"} disabled={disabled} onPress={()=>{reset();setKind("women");}}>Women’s teams</Button>
    </View>
    <TextInput accessibilityLabel="Search current team" value={query} editable={!disabled} placeholder="Team name" placeholderTextColor={t.muted}
      onChangeText={text=>{reset();setQuery(text);}} maxLength={100} returnKeyType="search" onSubmitEditing={()=>void search()}
      style={{minHeight:48,paddingHorizontal:12,borderWidth:1,borderColor:t.border,borderRadius:t.radius.control,color:t.foreground,backgroundColor:t.input}}/>
    <Button disabled={disabled||offline||status==="loading"||cleanDirectorySearch(query).length<2} onPress={()=>void search()}>{status==="loading"?"Searching…":"Search teams"}</Button>
    {status==="error"||offline?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Team search is unavailable. You can still type the name.</Text>:null}
    {status==="ready"&&!offline&&!rows.length?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>No matches. Try another name or type it in Current team.</Text>:null}
    {!offline&&rows.map(row=><Button secondary key={row.id} disabled={disabled} onPress={()=>{
      if(disabled||offline||!request.current||request.current.signal.aborted||!row.name)return;
      onSelect(row.name.trim());reset();setOpen(false);
    }}>{row.name}{row.country?" · "+row.country:""}</Button>)}
  </View>:null}
 </View>;
}
