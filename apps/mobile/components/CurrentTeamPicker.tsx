import {useCallback,useEffect,useRef,useState} from "react";
import {TextInput,View} from "react-native";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {supabase} from "../src/lib/supabase";
import {useEntryTheme} from "../src/theme";
import {cleanDirectorySearch,DIRECTORY_SEARCH_PAGE_SIZE,searchDirectory,type SearchRow} from "../src/native/directorySearch";
import {teamDirectoryQuery} from "../src/native/teamDirectory";

export function CurrentTeamPicker({disabled,offline,onSelect}:{disabled:boolean;offline:boolean;onSelect:(name:string)=>void}){
 const t=useEntryTheme();
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[kind,setKind]=useState<"teams"|"women">("teams");
 const [rows,setRows]=useState<SearchRow[]>([]),[status,setStatus]=useState<"idle"|"loading"|"ready"|"error">("idle");
 const [offset,setOffset]=useState(0),[hasMore,setHasMore]=useState(false);
 const request=useRef<AbortController|null>(null);
 const typing=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const cancel=useCallback(()=>{
  clearTimeout(typing.current);
  request.current?.abort();
  request.current=null;
 },[]);
 function reset(){cancel();setRows([]);setOffset(0);setHasMore(false);setStatus("idle");}
 const search=useCallback(async(nextOffset=0)=>{
  const term=cleanDirectorySearch(query);
  if(disabled||offline||term.length===1)return;
  cancel();const controller=new AbortController();request.current=controller;setStatus("loading");
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
   let matches: SearchRow[], more: boolean;
   if(term){
    const groups=await searchDirectory(supabase,query,false,{[kind]:nextOffset},controller.signal,{},kind);
    const group=groups.find(item=>item.kind===kind);
    if(!group||group.failed)throw new Error("Team search unavailable");
    matches=group.rows;more=group.hasMore;
   }else{
    const result=await teamDirectoryQuery(supabase,kind==="women","",nextOffset)
      .range(nextOffset,nextOffset+DIRECTORY_SEARCH_PAGE_SIZE).abortSignal(controller.signal);
    if(result.error||!result.data)throw new Error("Team directory unavailable");
    matches=result.data.slice(0,DIRECTORY_SEARCH_PAGE_SIZE);
    more=result.data.length>DIRECTORY_SEARCH_PAGE_SIZE;
   }
   if(controller.signal.aborted||request.current!==controller)return;
   const page=matches.filter(item=>typeof item.name==="string"&&item.name.trim().length>0&&item.name.trim().length<=160);
   setRows(previous=>nextOffset===0?page:Array.from(new Map([...previous,...page].map(row=>[row.id,row])).values()));
   setOffset(nextOffset+DIRECTORY_SEARCH_PAGE_SIZE);
   setHasMore(more);
   setStatus("ready");
  }catch{
   if(request.current===controller)setStatus("error");
  }finally{clearTimeout(timer);}
 },[cancel,disabled,kind,offline,query]);
 useEffect(()=>{
  if(open&&!disabled&&!offline&&cleanDirectorySearch(query).length!==1){
   typing.current=setTimeout(()=>void search(),275);
  }
  return cancel;
 },[cancel,disabled,offline,open,query,search]);
 return <View style={{gap:8}}>
  <Button secondary accessibilityState={{expanded:open}} disabled={disabled||(!open&&offline)} onPress={()=>{reset();setQuery("");setOpen(!open);}}>{open?"Close team search":"Choose from team directory"}</Button>
  {open?<View style={{gap:8}}>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
      <Button secondary={kind!=="teams"} accessibilityState={{selected:kind==="teams"}} disabled={disabled} onPress={()=>{if(kind!=="teams"){reset();setKind("teams");}}}>Men’s teams</Button>
      <Button secondary={kind!=="women"} accessibilityState={{selected:kind==="women"}} disabled={disabled} onPress={()=>{if(kind!=="women"){reset();setKind("women");}}}>Women’s teams</Button>
    </View>
    <TextInput accessibilityLabel="Search current team" value={query} editable={!disabled} placeholder="Team name" placeholderTextColor={t.muted}
      onChangeText={text=>{reset();setQuery(text);}} maxLength={100} returnKeyType="search" onSubmitEditing={()=>void search()}
      style={{minHeight:48,paddingHorizontal:12,borderWidth:1,borderColor:t.border,borderRadius:t.radius.control,color:t.foreground,backgroundColor:t.input}}/>
    <Button disabled={disabled||offline||status==="loading"||cleanDirectorySearch(query).length===1} onPress={()=>void search()}>{status==="loading"?"Loading teams…":query.trim()?"Search teams":"Browse teams"}</Button>
    {status==="error"||offline?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Team search is unavailable. You can still type the name.</Text>:null}
    {status==="ready"&&!offline&&!rows.length?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>No matches. Try another name, change the directory, or enter the team manually.</Text>:null}
    {!offline&&rows.map(row=><Button secondary key={row.id} disabled={disabled} onPress={()=>{
      if(disabled||offline||!row.name)return;
      onSelect(row.name.trim());reset();setQuery("");setOpen(false);
    }}>{row.name}{row.country?" · "+row.country:""}</Button>)}
    {!offline&&hasMore?<Button secondary disabled={disabled||status==="loading"} onPress={()=>void search(offset)}>More teams</Button>:null}
  </View>:null}
 </View>;
}
