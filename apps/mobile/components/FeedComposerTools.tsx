import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {composerText,type FeedComposerKey} from "../../../lib/mobile-copy/feed-composer-copy";
import {View,Text,Pressable} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {useEntryTheme} from "../src/theme";
import {FEED_DISCLOSURES,feedCaptionSignals,setFeedDisclosure,hasSourceReviewDisclosure,setSourceReviewDisclosure} from "../../../lib/hoopfeed/content-origin";
import {useState} from "react";
import {screenFeedCaption} from "../../../lib/hoopfeed/post-screening";
import {screenFeedTrust,feedTrustWarnings} from "../../../lib/hoopfeed/trust-screening";
export function FeedComposerTools({draft,onChange,disabled,canMention,canTag,tagAfter,onTagAfter}:{draft:string;onChange:(text:string)=>void;disabled:boolean;canMention:boolean;canTag:boolean;tagAfter:boolean;onTagAfter:(enabled:boolean)=>void}){
 const {language}=useNativeLanguage();const ct=(key:FeedComposerKey)=>composerText(language,key);
 const t=useEntryTheme(),[open,setOpen]=useState(false),[error,setError]=useState("");
 const signals=feedCaptionSignals(draft);
 const screening=screenFeedCaption(draft);
 const trust=screenFeedTrust(draft);
 function add(value:string){const next=draft+(draft&&!/\s$/.test(draft)?" ":"")+value;if(next.length<=2000){onChange(next);setError("");}else setError("Caption limit reached.");}
 return <View style={{gap:8}}>
  <View style={{flexDirection:"row",justifyContent:"space-between"}}><Text style={{color:t.muted,fontSize:12}}>{ct("community")}</Text><Text style={{color:t.muted,fontSize:12}}>{draft.length}/2000</Text></View>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
   {canMention?<Pressable disabled={disabled} accessibilityRole="button" onPress={()=>add("@")} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:12,flexDirection:"row",gap:4,alignItems:"center"}}><Ionicons name="at-outline" size={18} color={t.accent}/><Text style={{color:t.foreground}}>{ct("mention")}</Text></Pressable>:null}
   <Pressable disabled={disabled} accessibilityRole="button" onPress={()=>add("#")} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground}}># {ct("topic")}</Text></Pressable>
   {canTag?<Pressable disabled={disabled} accessibilityRole="checkbox" accessibilityState={{checked:tagAfter,disabled}} onPress={()=>onTagAfter(!tagAfter)} style={{minHeight:44,padding:10,borderWidth:1,borderColor:tagAfter?t.accent:t.border,borderRadius:12,flexDirection:"row",gap:5,alignItems:"center"}}><Ionicons name="person-add-outline" size={18} color={t.accent}/><Text style={{color:t.foreground}}>{ct(tagAfter?"tagAfter":"tag")}{tagAfter?" ✓":""}</Text></Pressable>:null}
   <Pressable disabled={disabled} accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(v=>!v)} style={{minHeight:44,padding:10,borderWidth:1,borderColor:signals.disclosure?t.accent:t.border,borderRadius:12}}><Text style={{color:t.foreground}}>{ct("disclosure")}{signals.disclosure?" ✓":""}</Text></Pressable>
  </View>
  {open?<View style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.border,gap:8}}><Text style={{color:t.muted}}>Disclose generative AI use or an uncertain source. Ordinary camera footage and standard edits do not require an AI label. No disclosure proves that a clip is authentic.</Text>
   <Pressable accessibilityRole="checkbox" accessibilityState={{checked:hasSourceReviewDisclosure(draft),disabled}} disabled={disabled} onPress={()=>{try{onChange(setSourceReviewDisclosure(draft,!hasSourceReviewDisclosure(draft)));setError("");}catch(e){setError(e instanceof Error?e.message:"Invalid source review");}}} style={{minHeight:44,padding:10,borderWidth:1,borderColor:hasSourceReviewDisclosure(draft)?t.accent:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct("sourceReview")}{hasSourceReviewDisclosure(draft)?" ✓":""}</Text><Text style={{color:t.muted,fontSize:12}}>Author acknowledgment, not authenticity certification.</Text></Pressable>
   {FEED_DISCLOSURES.map(item=><Pressable key={item.id} accessibilityRole="radio" accessibilityState={{checked:signals.disclosure===item.id,disabled}} disabled={disabled} onPress={()=>{try{onChange(setFeedDisclosure(draft,signals.disclosure===item.id?null:item.id));setError("");}catch(e){setError(e instanceof Error?e.message:"Invalid disclosure");}}} style={{minHeight:44,padding:10,borderWidth:1,borderColor:signals.disclosure===item.id?t.accent:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct(item.id)}</Text></Pressable>)}
  </View>:null}
  {tagAfter?<Text style={{color:t.muted,fontSize:12}}>Tag requests are sent after confirmed publication and require the other person's acceptance.</Text>:null}
  {signals.mentions.length||signals.hashtags.length||signals.links?<Text style={{color:t.muted,fontSize:12}}>{signals.mentions.length} mentions · {signals.hashtags.length} hashtags · {signals.links} links</Text>:null}
  {trust.blockCredentialRequest?<Text accessibilityRole="alert" style={{color:t.foreground}}>Remove requests for account passwords or security codes.</Text>:null}
  {feedTrustWarnings(trust).map(warning=><Text key={warning} style={{color:t.muted,fontSize:12}}>{warning}</Text>)}
  {screening?<Text accessibilityLiveRegion="polite" style={{color:t.foreground,fontSize:12}}>{screening.message}</Text>:null}
  {error?<Text accessibilityRole="alert" style={{color:t.foreground}}>{error}</Text>:null}
 </View>;
}
export function FeedDisclosureLabel({body}:{body:string}){const {language}=useNativeLanguage();const t=useEntryTheme(),disclosure=FEED_DISCLOSURES.find(item=>item.id===feedCaptionSignals(body).disclosure);return disclosure?<View style={{alignSelf:"flex-start",borderWidth:1,borderColor:t.border,borderRadius:8,padding:6}}><Text style={{color:t.muted,fontSize:11}}>Author disclosure: {composerText(language,disclosure.id)}</Text></View>:null;}

export function FeedTrustNotice({body}:{body:string}){
 const t=useEntryTheme(),warnings=feedTrustWarnings(screenFeedTrust(body));
 if(!warnings.length)return null;
 return <View style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:10,gap:4}}>
  <Text style={{color:t.foreground,fontWeight:"700",fontSize:12}}>Verify before acting</Text>
  {warnings.map(warning=><Text key={warning} style={{color:t.muted,fontSize:12}}>{warning}</Text>)}
  <Text style={{color:t.muted,fontSize:11}}>Automated precaution, not a finding of fraud. Report suspicious content confidentially.</Text>
 </View>;
}
