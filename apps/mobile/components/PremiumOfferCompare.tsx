import {useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeDirection} from "../src/native/languageCopy";
import {describeOfferComparison,emptyOffer,formatOfferMoney,offerCoverage,offerText,type OfferCopyKey,offerCurrencies,offerTerms,summarizeOffer,offerMinorUnits,unresolvedOfferQuestions,validFirstPaymentDate,type OfferInput} from "../../../lib/pre-sign/offer-comparison";

export function PremiumOfferCompare(){
 const t=useEntryTheme(),{language}=useNativeLanguage();
 const copy=(key:OfferCopyKey)=>offerText(language,key);
 const [a,setA]=useState<OfferInput>(emptyOffer),[b,setB]=useState<OfferInput>(emptyOffer);
 const [currencies,setCurrencies]=useState<string|null>(null);
 const [two,setTwo]=useState(false);
 const offers=two?[{id:"a",title:copy("offer")+" A",value:a,set:setA},{id:"b",title:copy("offer")+" B",value:b,set:setB}]:[{id:"a",title:copy("yourOffer"),value:a,set:setA}];
 const field={minHeight:44,borderWidth:1,borderColor:t.border,borderRadius:12,paddingHorizontal:12,color:t.foreground,backgroundColor:t.input};
 return <GlassCard style={{gap:10,direction:nativeDirection(language)}}>
  <Text style={{color:t.accentText,fontWeight:"800"}}>PLAYER PREMIUM</Text>
  <Text accessibilityRole="header" style={{color:t.foreground,...t.type.section}}>{copy("title")}</Text>
  <Text style={{color:t.muted}}>{copy("intro")}</Text>
  <Text style={{color:t.muted}}>{copy("privacy")}</Text>
  <Button secondary onPress={()=>{if(two)setB(emptyOffer);setTwo(!two);setCurrencies(null);}}>{copy(two?"reviewOne":"compareSecond")}</Button>
  {offers.map(({id,title,value,set})=>{
   const facts=summarizeOffer(value,language);
   const bonus=offerMinorUnits(value.conditionalBonus,value.currency,language);
   return <View key={id} style={{gap:8,borderTopWidth:1,borderColor:t.border,paddingTop:10}}>
    <Text accessibilityRole="header" style={{color:t.foreground,...t.type.body,fontWeight:"800"}}>{title}</Text>
    <Button secondary onPress={()=>setCurrencies(current=>current===id?null:id)}>{copy("currency")+": "+value.currency}</Button>
    {currencies===id?<View accessibilityRole="radiogroup" style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
     {offerCurrencies.map(currency=><Pressable key={currency} accessibilityRole="radio" accessibilityState={{checked:currency===value.currency}} onPress={()=>{if(currency!==value.currency)set({...value,currency,cash:"",costs:"",conditionalBonus:""});setCurrencies(null);}} style={{minHeight:44,minWidth:50,padding:8,justifyContent:"center",alignItems:"center",borderWidth:1,borderRadius:12,borderColor:currency===value.currency?t.accent:t.border}}>
      <Text style={{color:t.foreground}}>{currency}</Text>
     </Pressable>)}
    </View>:null}
    {(["cash","costs","months"] as const).map(key=>{
     const label=copy(key);
     return <View key={key} style={{gap:4}}>
      <Text style={{color:t.foreground}}>{label}</Text>
      <TextInput accessibilityLabel={title+": "+label} value={value[key]} keyboardType={key==="months"?"number-pad":"decimal-pad"} maxLength={key==="months"?2:12} onChangeText={text=>set({...value,[key]:text})} style={field}/>
     </View>;
    })}
    <Text style={{color:t.foreground}}>{copy("bonus")}</Text>
    <TextInput accessibilityLabel={title+": "+copy("bonus")} value={value.conditionalBonus} keyboardType="decimal-pad" maxLength={12} onChangeText={text=>set({...value,conditionalBonus:text})} style={field}/>
    {bonus!==null?<Text style={{color:t.muted}}>{copy("bonus")}: {formatOfferMoney(bonus,value.currency,language)}. {copy("bonusNote")}</Text>:null}
    <Text style={{color:t.foreground}}>{copy("payment")}</Text>
    <TextInput accessibilityLabel={title+": "+copy("payment")} value={value.firstPaymentDate} maxLength={10} autoCorrect={false} onChangeText={text=>set({...value,firstPaymentDate:text})} style={field}/>
    {value.firstPaymentDate&&!validFirstPaymentDate(value.firstPaymentDate)?<Text style={{color:t.muted}}>{copy("dateError")}</Text>:null}
    {offerTerms.map(([key])=><View key={key} style={{gap:4}}>
     <Text style={{color:t.foreground}}>{copy(key)}</Text>
     <View accessibilityRole="radiogroup" accessibilityLabel={title+": "+copy(key)} style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {offerCoverage.map(state=><Pressable key={state} accessibilityRole="radio" accessibilityState={{checked:value[key]===state}} onPress={()=>set({...value,[key]:state})} style={{minHeight:44,justifyContent:"center",borderWidth:1,borderColor:value[key]===state?t.accent:t.border,borderRadius:12,padding:8}}>
       <Text style={{color:t.foreground}}>{copy(state)}</Text>
      </Pressable>)}
     </View>
    </View>)}
    <Text style={{color:t.foreground,fontWeight:"700"}}>{copy("afterCosts")+": "+(facts.afterCosts===null?copy("unavailable"):formatOfferMoney(facts.afterCosts,value.currency,language))}</Text>
    {facts.monthly!==null?<Text style={{color:t.foreground}}>{copy("monthly")}: {formatOfferMoney(facts.monthly,value.currency,language)}</Text>:null}
    {facts.unresolved.length?<Text style={{color:t.muted}}>{copy("unresolved")}: {facts.unresolved.join(", ")}</Text>:null}
    <Text accessibilityRole="header" style={{color:t.foreground}}>{copy("questions")}</Text>
    <Text selectable style={{color:t.muted}}>{unresolvedOfferQuestions(value,language).join("\n")}</Text>
   </View>;
  })}
  {two?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{describeOfferComparison(a,b,language)}</Text>:null}
  <Text style={{color:t.muted}}>{copy("compareNote")}</Text>
  <Button secondary onPress={()=>{setCurrencies(null);setA(emptyOffer);setB(emptyOffer);}}>{copy("clear")}</Button>
 </GlassCard>;
}
