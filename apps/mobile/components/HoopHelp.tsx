import {useState} from "react";
import {Pressable,Text,View} from "react-native";
import {useRouter} from "expo-router";
import {useEntryTheme} from "../src/theme";
import {Button,GlassCard,Input} from "../src/primitives";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {localizedHelp,localizedHelpMatches} from "../../../lib/mobile-copy/hoopcheck-help";
export function HoopHelp(){
 const t=useEntryTheme(),router=useRouter();
 const [query,setQuery]=useState(""),[submitted,setSubmitted]=useState(""),[open,setOpen]=useState<string|null>(null);
 const {language}=useNativeLanguage();
 const help=localizedHelp(language),answers=localizedHelpMatches(submitted,language);
 return <GlassCard style={{gap:12}}><Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>HoopBot</Text><Text style={{color:t.muted}}>{help.description}</Text>
 <Input accessibilityLabel={help.ask} value={query} onChangeText={setQuery} maxLength={160} placeholder={help.placeholder}/><Button disabled={!query.trim()} onPress={()=>setSubmitted(query.trim())}>{help.ask}</Button>
 <View>{submitted?(answers.length?answers.map(a=><View key={a.id} style={{gap:4,marginBottom:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>{a.question}</Text><Text style={{color:t.foreground}}>{a.answer}</Text></View>):<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{help.noMatch}</Text>):null}</View>
 <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{help.faq}</Text>{help.articles.map(a=><View key={a.id} style={{borderBottomWidth:1,borderColor:t.border,paddingBottom:8}}><Pressable accessibilityRole="button" accessibilityState={{expanded:open===a.id}} onPress={()=>setOpen(open===a.id?null:a.id)} style={{minHeight:48,justifyContent:"center"}}><Text style={{color:t.foreground,fontWeight:"700"}}>{a.question} {open===a.id?"−":"+"}</Text></Pressable>{open===a.id?<Text style={{color:t.muted}}>{a.answer}</Text>:null}</View>)}
 <Button secondary onPress={()=>router.push("/about")}>{help.official}</Button></GlassCard>;
}
