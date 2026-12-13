import {useEffect,useState} from "react";
import {Pressable,Text,View} from "react-native";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {readMentionSuggestions,trailingMention,type MentionSuggestion} from "../src/native/mentionSuggestions";

export function MentionSuggestions({owner,origin,draft,blockedIds,onSelect}:{owner:string;origin:string;draft:string;blockedIds:readonly string[];onSelect:(prefix:string,username:string,id:string)=>void}){
 const theme=useEntryTheme();
 const prefix=trailingMention(draft);
 const scope=JSON.stringify([owner,origin,prefix,draft]);
 const [result,setResult]=useState<{scope:string;rows:MentionSuggestion[];failed:boolean}|null>(null);
 useEffect(()=>{
  if(!prefix)return;
  let alive=true;
  const controller=new AbortController();
  const deadline=setTimeout(()=>controller.abort(),10000);
  const debounce=setTimeout(()=>{
   void readMentionSuggestions(supabase,origin,owner,prefix,controller.signal,firstPartyJsonFetch).then(rows=>{
    if(alive&&!controller.signal.aborted)setResult({scope,rows,failed:false});
   }).catch(()=>{if(alive)setResult({scope,rows:[],failed:true});}).finally(()=>clearTimeout(deadline));
  },350);
  return()=>{alive=false;clearTimeout(debounce);clearTimeout(deadline);controller.abort();};
 },[owner,origin,prefix,scope]);
 if(!prefix)return null;
 const current=result?.scope===scope?result:null;
 const rows=current?.rows.filter(row=>!blockedIds.includes(row.id))??[];
 return <View style={{gap:6,borderWidth:1,borderColor:theme.border,borderRadius:12,padding:8}}>
  <Text style={{color:theme.muted,fontSize:12}}>Mention a public player you follow</Text>
  {!current?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Finding usernames…</Text>:current.failed?<Text style={{color:theme.muted}}>Suggestions unavailable. Your draft is unchanged.</Text>:!rows.length?<Text style={{color:theme.muted}}>No matching players.</Text>:rows.map(row=><Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Insert @${row.username}`} onPress={()=>onSelect(prefix,row.username,row.id)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:8}}><Text style={{color:theme.foreground,fontWeight:"700"}}>@{row.username}</Text>{row.display_name?<Text numberOfLines={1} style={{color:theme.muted}}>{row.display_name}</Text>:null}</Pressable>)}
 </View>;
}
