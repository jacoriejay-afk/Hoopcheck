import {searchSurfaceText} from "../../../lib/mobile-copy/search-surface-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { createSearchHistory } from "../src/native/searchHistory";

const history=createSearchHistory(AsyncStorage);
// All native directories share only the current verified account's device-local history.
export function useRecentSearches() {
  const {account}=useNativeAccount();
  const owner=account?.user.id??null;
  const [snapshot,setSnapshot]=useState<{owner:string;items:string[]}|null>(null);
  const [failure,setFailure]=useState<{owner:string;message:string}|null>(null);
  const current=useRef(owner);
  useLayoutEffect(()=>{current.current=owner;return ()=>{current.current=null;};},[owner]);
  useEffect(()=>{
    if(!owner)return;
    let active=true;
    const stop=history.subscribe(owner,items=>{if(active&&current.current===owner)setSnapshot({owner,items});});
    void history.load(owner).catch(()=>{if(active&&current.current===owner)setFailure({owner,message:"Search history could not load. Try again."});});
    return ()=>{active=false;stop();};
  },[owner]);
  function run(action:(id:string)=>Promise<unknown>){
    if(!owner||current.current!==owner)return;
    setFailure(null);
    void action(owner).catch(()=>{if(current.current===owner)setFailure({owner,message:"Search history could not be updated. Try again."});});
  }
  return {recents:owner&&snapshot?.owner===owner?snapshot.items:[],remember:(value:string)=>run(id=>history.remember(id,value)),remove:(value:string)=>run(id=>history.remove(id,value)),clear:()=>run(id=>history.clear(id)),error:owner&&failure?.owner===owner?failure.message:""};
}
export function RecentSearches({items,onSelect,onRemove,onClear,error}: {items:string[];onSelect:(value:string)=>void;onRemove:(value:string)=>void;onClear:()=>void;error?:string}) {
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  if(!items.length&&!error)return null;
  return <View style={{gap:8}}>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"}}>
      <Text accessibilityRole="header" style={{color:theme.muted}}>{searchSurfaceText(language,"history")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={searchSurfaceText(language,"clearHistory")} onPress={onClear} style={{minHeight:44,justifyContent:"center",paddingHorizontal:8}}><Text style={{color:theme.accent,fontWeight:"700"}}>{searchSurfaceText(language,"clear")}</Text></Pressable>
    </View>
    {error?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{searchSurfaceText(language,"historyError")}</Text>:null}
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{items.map(value=><View key={value} style={{flexDirection:"row",maxWidth:"100%",backgroundColor:theme.accentSurface,borderRadius:12,alignItems:"center"}}><Pressable accessibilityRole="button" onPress={()=>onSelect(value)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,flexShrink:1}}><Text numberOfLines={1} style={{color:theme.foreground}}>{value}</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={searchSurfaceText(language,"remove",value)} onPress={()=>onRemove(value)} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center"}}><Text style={{color:theme.muted,fontSize:20}}>×</Text></Pressable></View>)}</View>
  </View>;
}
