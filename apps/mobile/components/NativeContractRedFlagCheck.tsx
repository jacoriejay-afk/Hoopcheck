import {useState} from "react";
import {Pressable,Text,View} from "react-native";
import {useRouter} from "expo-router";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {CONTRACT_REVIEW_PROMPTS,summarizeContractReview,type ContractAnswer} from "../../../lib/pre-sign/contract-review-prompts";
const choices=[["clear","Clear to me"],["concern","Concern / missing term"],["unsure","Not sure"]] as const;
export function NativeContractRedFlagCheck(){
 const t=useEntryTheme(),router=useRouter();
 const [answers,setAnswers]=useState<Record<string,ContractAnswer>>({});
 const summary=summarizeContractReview(answers);
 return <GlassCard style={{gap:t.spacing.md}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Contract red-flag checklist</Text>
  <Text style={{...t.type.body,color:t.muted}}>Review these prompts before signing. This is a self-assessment, not contract analysis, verification or legal advice. Do not enter confidential information. Answers stay only in this screen’s temporary memory.</Text>
  {CONTRACT_REVIEW_PROMPTS.map(item=><View key={item.id} style={{gap:t.spacing.sm,borderTopWidth:1,borderColor:t.border,paddingTop:t.spacing.md}}>
   <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{item.title}</Text>
   <Text style={{...t.type.body,color:t.foreground}}>{item.question}</Text>
   <View accessibilityRole="radiogroup" accessibilityLabel={item.title} style={{gap:t.spacing.sm}}>{choices.map(([value,label])=><Pressable key={value} accessibilityRole="radio" accessibilityLabel={item.title+": "+label} accessibilityState={{checked:answers[item.id]===value}} onPress={()=>setAnswers(old=>({...old,[item.id]:value}))} style={{minHeight:48,justifyContent:"center",paddingHorizontal:12,borderWidth:1,borderColor:answers[item.id]===value?t.accent:t.border,borderRadius:t.radius.control}}>
    <Text style={{...t.type.body,color:t.foreground}}>{answers[item.id]===value?"● ":"○ "}{label}</Text>
   </Pressable>)}</View>
   {answers[item.id]==="concern"||answers[item.id]==="unsure"?<Text style={{...t.type.body,color:t.muted}}>Follow up: {item.followUp}</Text>:null}
  </View>)}
  <Text accessibilityLiveRegion="polite" style={{...t.type.body,color:t.foreground}}>{summary.reviewed} of {summary.total} answered · {summary.concerns.length} concerns · {summary.unresolved.length} unanswered or uncertain</Text>
  <Text style={{...t.type.body,color:t.muted}}>{summary.concerns.length||summary.unresolved.length?"Clarify outstanding questions independently before committing.":"All prompts marked clear by you. This does not establish that the contract is safe, enforceable or legitimate."}</Text>
  <Text style={{...t.type.body,color:t.muted}}>Consider independent advice from a qualified lawyer familiar with professional basketball and the relevant jurisdiction.</Text>
  <Button secondary onPress={()=>router.push({pathname:"/account/support",params:{topic:"scam"}})}>Report suspected fraud</Button>
  <Button secondary disabled={!summary.reviewed} onPress={()=>setAnswers({})}>Reset contract answers</Button>
 </GlassCard>;
}
