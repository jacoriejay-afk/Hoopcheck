import {useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeDirection} from "../src/native/languageCopy";
import {describeOfferComparison,emptyOffer,formatOfferMoney,offerCoverage,offerCoverageLabel,offerCurrencies,offerTerms,summarizeOffer,offerMinorUnits,unresolvedOfferQuestions,validFirstPaymentDate,type OfferInput} from "../../../lib/pre-sign/offer-comparison";

export function PremiumOfferCompare(){
 const t=useEntryTheme(),{language}=useNativeLanguage();
 const [a,setA]=useState<OfferInput>(emptyOffer),[b,setB]=useState<OfferInput>(emptyOffer);
 const [currencies,setCurrencies]=useState<string|null>(null);
 const [two,setTwo]=useState(false);
 const offers=two?[{title:"Offer A",value:a,set:setA},{title:"Offer B",value:b,set:setB}]:[{title:"Your offer",value:a,set:setA}];
 const field={minHeight:44,borderWidth:1,borderColor:t.border,borderRadius:12,paddingHorizontal:12,color:t.foreground,backgroundColor:t.input};
 return <GlassCard style={{gap:10,direction:nativeDirection(language)}}>
  <Text style={{color:t.accentText,fontWeight:"800"}}>PLAYER PREMIUM</Text>
  <Text accessibilityRole="header" style={{color:t.foreground,...t.type.section}}>Before You Sign</Text>
  <Text style={{color:t.muted}}>Enter cash for the full term after known deductions, then your other out-of-pocket costs. Leave unknown costs blank. Don’t use thousands separators.</Text>
  <Text style={{color:t.muted}}>Nothing is saved or uploaded. HoopCheck doesn’t verify your figures, estimate taxes, or convert currencies.</Text>
  <Button secondary onPress={()=>{if(two)setB(emptyOffer);setTwo(!two);setCurrencies(null);}}>{two?"Review one offer":"Compare a second offer"}</Button>
  {offers.map(({title,value,set})=>{
   const facts=summarizeOffer(value,language);
   const bonus=offerMinorUnits(value.conditionalBonus,value.currency,language);
   return <View key={title} style={{gap:8,borderTopWidth:1,borderColor:t.border,paddingTop:10}}>
    <Text accessibilityRole="header" style={{color:t.foreground,...t.type.body,fontWeight:"800"}}>{title}</Text>
    <Button secondary onPress={()=>setCurrencies(current=>current===title?null:title)}>{`Currency: ${value.currency}`}</Button>
    {currencies===title?<View accessibilityRole="radiogroup" style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
     {offerCurrencies.map(currency=><Pressable key={currency} accessibilityRole="radio" accessibilityState={{checked:currency===value.currency}} onPress={()=>{if(currency!==value.currency)set({...value,currency,cash:"",costs:"",conditionalBonus:""});setCurrencies(null);}} style={{minHeight:44,minWidth:50,padding:8,justifyContent:"center",alignItems:"center",borderWidth:1,borderRadius:12,borderColor:currency===value.currency?t.accent:t.border}}>
      <Text style={{color:t.foreground}}>{currency}</Text>
     </Pressable>)}
    </View>:null}
    {(["cash","costs","months"] as const).map(key=>{
     const label=key==="cash"?"Guaranteed cash after known deductions":key==="costs"?"Other known out-of-pocket costs":"Contract length in whole months (optional)";
     return <View key={key} style={{gap:4}}>
      <Text style={{color:t.foreground}}>{label}</Text>
      <TextInput accessibilityLabel={title+": "+label} value={value[key]} keyboardType={key==="months"?"number-pad":"decimal-pad"} maxLength={key==="months"?2:12} onChangeText={text=>set({...value,[key]:text})} style={field}/>
     </View>;
    })}
    <Text style={{color:t.foreground}}>Conditional bonuses (optional; not counted as guaranteed)</Text>
    <TextInput accessibilityLabel={title+": Conditional bonus"} value={value.conditionalBonus} keyboardType="decimal-pad" maxLength={12} onChangeText={text=>set({...value,conditionalBonus:text})} style={field}/>
    {bonus!==null?<Text style={{color:t.muted}}>Conditional bonus: {formatOfferMoney(bonus,value.currency,language)}. Not included in totals.</Text>:null}
    <Text style={{color:t.foreground}}>First guaranteed payment date (YYYY-MM-DD, if written)</Text>
    <TextInput accessibilityLabel={title+": First guaranteed payment date"} value={value.firstPaymentDate} maxLength={10} autoCorrect={false} onChangeText={text=>set({...value,firstPaymentDate:text})} style={field}/>
    {value.firstPaymentDate&&!validFirstPaymentDate(value.firstPaymentDate)?<Text style={{color:t.muted}}>Enter the written date in YYYY-MM-DD format.</Text>:null}
    {offerTerms.map(([key,label])=><View key={key} style={{gap:4}}>
     <Text style={{color:t.foreground}}>{label}</Text>
     <View accessibilityRole="radiogroup" accessibilityLabel={title+": "+label} style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {offerCoverage.map(state=><Pressable key={state} accessibilityRole="radio" accessibilityState={{checked:value[key]===state}} onPress={()=>set({...value,[key]:state})} style={{minHeight:44,justifyContent:"center",borderWidth:1,borderColor:value[key]===state?t.accent:t.border,borderRadius:12,padding:8}}>
       <Text style={{color:t.foreground}}>{offerCoverageLabel[state]}</Text>
      </Pressable>)}
     </View>
    </View>)}
    <Text style={{color:t.foreground,fontWeight:"700"}}>{facts.afterCosts===null?"Cash after these costs: not calculated":"Cash after these costs: "+formatOfferMoney(facts.afterCosts,value.currency,language)}</Text>
    {facts.monthly!==null?<Text style={{color:t.foreground}}>Average cash per contract month: {formatOfferMoney(facts.monthly,value.currency,language)}</Text>:null}
    {facts.unresolved.length?<Text style={{color:t.muted}}>Still to confirm: {facts.unresolved.join(", ")}</Text>:null}
    <Text accessibilityRole="header" style={{color:t.foreground}}>Questions to ask before signing</Text>
    <Text selectable style={{color:t.muted}}>{unresolvedOfferQuestions(value,language).join("\n")}</Text>
   </View>;
  })}
  {two?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{describeOfferComparison(a,b,language)}</Text>:null}
  <Text style={{color:t.muted}}>The difference compares full-term totals. A higher total can come from a longer contract. Use the club’s research links below where available.</Text>
  <Button secondary onPress={()=>{setCurrencies(null);setA(emptyOffer);setB(emptyOffer);}}>Clear offer details</Button>
 </GlassCard>;
}
