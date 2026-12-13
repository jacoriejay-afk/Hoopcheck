import {useEffect,useState} from "react";
import {View,Text,TextInput,Pressable} from "react-native";
import {useRouter,type Href} from "expo-router";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {searchDirectory,searchResultPath,type SearchRow} from "../src/native/directorySearch";
import {FEED_DIRECTORY_KINDS,directoryTagLabels,directoryTagTables,readFeedDirectoryTag,type FeedDirectoryKind,type FeedDirectoryTag,type FeedDirectoryField} from "../src/native/feedDirectoryTag";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function FeedDirectoryTagPicker({value,disabled,onChange}:{value?:FeedDirectoryTag;disabled:boolean;onChange:(tag?:FeedDirectoryTag)=>void}){
 const t=useEntryTheme(),[open,setOpen]=useState(false),[kind,setKind]=useState<FeedDirectoryKind>("teams"),[query,setQuery]=useState("");
 const scope=JSON.stringify([kind,query]);
 const [result,setResult]=useState<{scope:string;rows:SearchRow[];failed:boolean}|null>(null);
 useEffect(()=>{
  if(!open||disabled||query.trim().length<2)return;
  let active=true;const abort=new AbortController();
  const timer=setTimeout(()=>{void searchDirectory(supabase,query,false,{},abort.signal,{},kind).then(groups=>{
   const group=groups.find(g=>g.kind===kind);
   if(active&&!abort.signal.aborted)setResult({scope,rows:group?.rows.filter(r=>uuid.test(r.id)&&typeof r.name==="string"&&Boolean(r.name.trim()))??[],failed:!group||group.failed});
  }).catch(()=>{if(active)setResult({scope,rows:[],failed:true});});},300);
  return()=>{active=false;clearTimeout(timer);abort.abort();};
 },[open,disabled,query,kind,scope]);
 const current=result?.scope===scope?result:null;
 return <View style={{gap:8}}>
  <Pressable accessibilityRole="button" accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={()=>setOpen(v=>!v)} style={{padding:12,borderWidth:1,borderColor:value?t.accent:t.border,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>{value?directoryTagLabels[value.kind]+": "+value.name:"Tag a club or league"}</Text></Pressable>
  {open?<View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
   <Text style={{color:t.muted}}>Choose one active basketball club or league from the directory.</Text>
   {value?<Pressable accessibilityRole="button" disabled={disabled} onPress={()=>onChange(undefined)} style={{padding:10}}><Text style={{color:t.accent}}>Remove selected tag</Text></Pressable>:null}
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{FEED_DIRECTORY_KINDS.map(k=><Pressable key={k} accessibilityRole="button" accessibilityState={{selected:kind===k,disabled}} disabled={disabled} onPress={()=>setKind(k)} style={{padding:10,borderRadius:10,borderWidth:1,borderColor:kind===k?t.accent:t.border}}><Text style={{color:t.foreground}}>{directoryTagLabels[k]}</Text></Pressable>)}</View>
   <TextInput accessibilityLabel="Search basketball directory" editable={!disabled} value={query} onChangeText={setQuery} maxLength={100} placeholder="Team, league, country or city" placeholderTextColor={t.muted} style={{minHeight:44,padding:12,color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:10}}/>
   {query.trim().length>=2&&!disabled?<>{!current?<Text style={{color:t.muted}}>Searching…</Text>:current.failed?<Text style={{color:t.muted}}>Directory unavailable. Change the search or try again.</Text>:!current.rows.length?<Text style={{color:t.muted}}>No matching active entries.</Text>:current.rows.map(row=><Pressable key={row.id} accessibilityRole="button" onPress={()=>{if(disabled)return;onChange({kind,id:row.id,name:row.name??"",country:row.country??""});setOpen(false);}} style={{padding:12,minHeight:44,borderRadius:10,backgroundColor:t.elevatedSurface}}><Text style={{color:t.foreground,fontWeight:"700"}}>{row.name}</Text>{row.country?<Text style={{color:t.muted}}>{row.country}</Text>:null}</Pressable>)}</>:null}
  </View>:null}
 </View>;
}
export function FeedDirectoryTagLabel({post}:{post:Partial<Record<FeedDirectoryField,string|null>>}){
 const t=useEntryTheme(),router=useRouter(),tag=readFeedDirectoryTag(post),id=tag?.id,kind=tag?.kind;
 const [label,setLabel]=useState<{key:string;name:string}|null>(null);
 const key=kind&&id?kind+":"+id:"";
 useEffect(()=>{
  if(!kind||!id)return;
  let alive=true;const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),10000);
  void (async()=>{try{const result=await supabase.from(directoryTagTables[kind]).select("name").eq("id",id).eq("active",true).abortSignal(abort.signal).maybeSingle();if(alive&&!abort.signal.aborted&&!result.error&&typeof result.data?.name==="string")setLabel({key,name:result.data.name});}catch{/* Do not show unavailable directory identity. */}finally{clearTimeout(timer);}})();
  return()=>{alive=false;clearTimeout(timer);abort.abort();};
 },[kind,id,key]);
 if(!tag||label?.key!==key)return null;
 const path=searchResultPath(tag.kind,tag.id);
 if(!path)return null;
 return <Pressable accessibilityRole="link" onPress={()=>router.push(path as Href)} style={{alignSelf:"flex-start",paddingVertical:10,paddingHorizontal:12,borderRadius:10,borderWidth:1,borderColor:t.border}}><Text style={{color:t.accent,fontWeight:"700"}}>{label.name}</Text><Text style={{color:t.muted,fontSize:11}}>{directoryTagLabels[tag.kind]}</Text></Pressable>;
}
