import {useEffect,useState} from "react";
import {Text,View,ScrollView} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {supabase} from "../src/lib/supabase";
import {readReceivedFeedShares} from "../src/native/feedClient";

export function FeedReceivedShares({owner,onClose,onPost}:{owner:string;onClose:()=>void;onPost:(postId:string)=>void}){
 const theme=useEntryTheme(),{language}=useNativeLanguage(),ft=(text:string)=>nativeFeatureText(language,text);
 const [rows,setRows]=useState<{postId:string;createdAt:string}[]|null>(null),[failed,setFailed]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{
   const c=new AbortController();
   setRows(null);setFailed(false);
   void readReceivedFeedShares(supabase,owner,c.signal).then(value=>{if(!c.signal.aborted)setRows(value);}).catch(()=>{if(!c.signal.aborted)setFailed(true);});
   return()=>c.abort();
 },[owner,revision]);
 return <ScrollView contentContainerStyle={{padding:18,gap:12}}>
   <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:24,fontWeight:"700"}}>{ft("Shared posts")}</Text>
   <Button secondary onPress={onClose}>{ft("Close")}</Button>
   {failed?<><Text accessibilityRole="alert" style={{color:theme.foreground}}>{ft("Shared posts could not be loaded.")}</Text><Button secondary onPress={()=>setRevision(v=>v+1)}>{ft("Try again")}</Button></>:rows===null?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{ft("Loading…")}</Text>:!rows.length?<Text style={{color:theme.muted}}>{ft("No accessible shared posts.")}</Text>:rows.map(row=><View key={row.postId} style={{padding:12,gap:8,borderWidth:1,borderColor:theme.border,borderRadius:12}}>
     <Text style={{color:theme.muted}}>{new Date(row.createdAt).toLocaleDateString()}</Text>
     <Button secondary onPress={()=>onPost(row.postId)}>{ft("Open shared post")}</Button>
   </View>)}
 </ScrollView>;
}
