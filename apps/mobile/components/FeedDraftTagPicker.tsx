import {useState} from "react";
import {Text,TextInput,View,Pressable} from "react-native";
import {useEntryTheme} from "../src/theme";
import {MentionSuggestions} from "./MentionSuggestions";
import {tagId} from "../../../lib/hoopfeed/identity-tag-contract";
export type DraftPlayerTag={id:string;username:string};
export function FeedDraftTagPicker({owner,origin,blockedIds,disabled,items,onChange}:{owner:string;origin:string;blockedIds:readonly string[];disabled:boolean;items:DraftPlayerTag[];onChange:(items:DraftPlayerTag[])=>void}){
 const t=useEntryTheme(),[query,setQuery]=useState("@");
 return <View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Choose players to tag</Text>
  <Text style={{color:t.muted}}>Select up to five public players you follow. Review and send requests after the post is confirmed.</Text>
  {items.map(item=><Pressable accessibilityRole="button" accessibilityLabel={"Remove @"+item.username} key={item.id} disabled={disabled} onPress={()=>onChange(items.filter(v=>v.id!==item.id))} style={{padding:10,borderRadius:10,backgroundColor:t.elevatedSurface}}><Text style={{color:t.foreground}}>@{item.username} · Remove</Text></Pressable>)}
  {items.length<5?<><TextInput accessibilityLabel="Find players to tag" editable={!disabled} value={query} maxLength={21} autoCapitalize="none" autoCorrect={false} onChangeText={value=>setQuery("@"+value.replace(/[^a-zA-Z0-9_]/g,"").slice(0,20))} style={{minHeight:44,padding:10,color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:10}}/>
   {!disabled?<MentionSuggestions owner={owner} origin={origin} draft={query} blockedIds={[...blockedIds,owner,...items.map(v=>v.id)]} onSelect={(_prefix,username,id)=>{if(!tagId(id)||id===owner||blockedIds.includes(id)||items.some(v=>v.id===id)||items.length>=5||!/^[a-z0-9_]{3,20}$/i.test(username))return;onChange([...items,{id,username}]);setQuery("@");}}/>:null}</>:null}
 </View>;
}
