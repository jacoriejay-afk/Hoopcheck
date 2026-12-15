import {useState} from "react";
import {Pressable,Text,View} from "react-native";
import {useRouter} from "expo-router";
import {useEntryTheme} from "../src/theme";
import {Button,GlassCard,Input} from "../src/primitives";
import {helpAnswers,matchingHelpAnswers} from "../../../lib/mobile-copy/hoopcheck-help";
export function HoopHelp(){
 const t=useEntryTheme(),router=useRouter();
 const [query,setQuery]=useState(""),[submitted,setSubmitted]=useState(""),[open,setOpen]=useState<string|null>(null);
 const answers=matchingHelpAnswers(submitted);
 return <GlassCard style={{gap:12}}><Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>HoopBot</Text><Text style={{color:t.muted}}>Guided support · answers from the HoopCheck help library. No access to your private account.</Text>
 <Input accessibilityLabel="Ask HoopBot" value={query} onChangeText={setQuery} maxLength={160} placeholder="Membership, verification, reviews…"/><Button disabled={!query.trim()} onPress={()=>setSubmitted(query.trim())}>Ask HoopBot</Button>
 <View>{submitted?(answers.length?answers.map(a=><View key={a.id} style={{gap:4,marginBottom:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>{a.question}</Text><Text style={{color:t.foreground}}>{a.answer}</Text></View>):<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>No matching help article. Use the private support ticket below.</Text>):null}</View>
 <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Frequently asked questions</Text>{helpAnswers.map(a=><View key={a.id} style={{borderBottomWidth:1,borderColor:t.border,paddingBottom:8}}><Pressable accessibilityRole="button" accessibilityState={{expanded:open===a.id}} onPress={()=>setOpen(open===a.id?null:a.id)} style={{minHeight:48,justifyContent:"center"}}><Text style={{color:t.foreground,fontWeight:"700"}}>{a.question} {open===a.id?"−":"+"}</Text></Pressable>{open===a.id?<Text style={{color:t.muted}}>{a.answer}</Text>:null}</View>)}
 <Button secondary onPress={()=>router.push("/about")}>Official HoopCheck page</Button></GlassCard>;
}
