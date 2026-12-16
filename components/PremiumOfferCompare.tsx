"use client";
import {useEffect,useState} from "react";
import {getEffectiveMembership} from "../lib/billing/client-membership";
import {supabase} from "../lib/supabase";
import {getActiveMembershipTier} from "../lib/membership-tier";
import {assuranceForVerifiedUser} from "../lib/auth/mfa-core";
import {useLanguage} from "./LanguageProvider";
import {describeOfferComparison,emptyOffer,formatOfferMoney,offerCoverage,offerText,type OfferCopyKey,offerCurrencies,offerTerms,summarizeOffer,offerMinorUnits,unresolvedOfferQuestions,validFirstPaymentDate,type OfferInput,type OfferCurrency,type OfferCoverage} from "../lib/pre-sign/offer-comparison";

export default function PremiumOfferCompare({owner}:{owner:string}){
 const [eligible,setEligible]=useState(false);
 useEffect(()=>{
  let live=true,generation=0,timer:number|undefined;
  async function verify(){
   const g=++generation;
   try{
    const {data:{session},error}=await supabase.auth.getSession();
    if(error||session?.user.id!==owner)return;
    const token=session.access_token;
    const [auth,profile,membership,active]=await Promise.all([
     supabase.auth.getUser(token),
     supabase.from("profiles").select("account_type,moderation_status").eq("id",owner).setHeader("Authorization","Bearer "+token).maybeSingle(),
     getEffectiveMembership(owner),
     supabase.rpc("confirm_active_account_session").setHeader("Authorization","Bearer "+token),
    ]);
    const latest=await supabase.auth.getSession();
    const user=auth.data.user;
    if(live&&g===generation&&!auth.error&&user?.id===owner&&user.email_confirmed_at&&!user.is_anonymous&&!assuranceForVerifiedUser(token,user).required&&
     !profile.error&&profile.data?.account_type==="player"&&profile.data.moderation_status==="normal"&&
     !membership.error&&getActiveMembershipTier(membership.data)==="premium"&&!active.error&&active.data===true&&
     !latest.error&&latest.data.session?.access_token===token)setEligible(true);
   }catch{}
  }
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="INITIAL_SESSION")return;
   generation++;setEligible(false);window.clearTimeout(timer);
   if(session?.user.id===owner)timer=window.setTimeout(()=>void verify(),0);
  });
  void verify();
  return()=>{live=false;generation++;window.clearTimeout(timer);data.subscription.unsubscribe();};
 },[owner]);
 return eligible?<PrivateOffers key={owner}/>:null;
}
function PrivateOffers(){
 const {language}=useLanguage();
 const copy=(key:OfferCopyKey)=>offerText(language,key);
 const [a,setA]=useState<OfferInput>(emptyOffer),[b,setB]=useState<OfferInput>(emptyOffer);
 const [two,setTwo]=useState(false);
 const offers=two?[{id:"a",title:copy("offer")+" A",value:a,update:setA},{id:"b",title:copy("offer")+" B",value:b,update:setB}]:[{id:"a",title:copy("yourOffer"),value:a,update:setA}];
 return <section className="dashboard-card" aria-label={copy("title")}>
  <p className="eyebrow">PLAYER PREMIUM</p><h2>{copy("title")}</h2>
  <p>{copy("intro")}</p>
  <p className="muted">{copy("privacy")}</p>
  <button type="button" className="btn btn-secondary" aria-pressed={two} onClick={()=>{if(two)setB(emptyOffer);setTwo(!two);}}>{copy(two?"reviewOne":"compareSecond")}</button>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:12}}>
   {offers.map(item=>{
    const summary=summarizeOffer(item.value,language);
    const bonus=offerMinorUnits(item.value.conditionalBonus,item.value.currency,language);
    return <fieldset key={item.id} style={{display:"grid",gap:8,minWidth:0}}><legend>{item.title}</legend>
     <label>{copy("currency")} <select value={item.value.currency} onChange={event=>item.update({...item.value,currency:event.target.value as OfferCurrency,cash:"",costs:"",conditionalBonus:""})}>
       {offerCurrencies.map(currency=><option key={currency}>{currency}</option>)}
     </select></label>
     <label>{copy("cash")} <input inputMode="decimal" maxLength={12} value={item.value.cash} onChange={e=>item.update({...item.value,cash:e.target.value})}/></label>
     <label>{copy("months")} <input inputMode="numeric" maxLength={2} value={item.value.months} onChange={e=>item.update({...item.value,months:e.target.value})}/></label>
     <label>{copy("costs")} <input inputMode="decimal" maxLength={12} value={item.value.costs} onChange={e=>item.update({...item.value,costs:e.target.value})}/></label>
     <label>{copy("bonus")} <input inputMode="decimal" maxLength={12} value={item.value.conditionalBonus} onChange={e=>item.update({...item.value,conditionalBonus:e.target.value})}/></label>
     {bonus!==null?<p className="muted">{copy("bonus")}: {formatOfferMoney(bonus,item.value.currency,language)}. {copy("bonusNote")}</p>:null}
     <label>{copy("payment")} <input type="date" value={item.value.firstPaymentDate} onChange={e=>item.update({...item.value,firstPaymentDate:e.target.value})}/></label>
     {item.value.firstPaymentDate&&!validFirstPaymentDate(item.value.firstPaymentDate)?<p>{copy("dateError")}</p>:null}
     {offerTerms.map(([key])=><label key={key}>{copy(key)} <select value={item.value[key]} onChange={e=>item.update({...item.value,[key]:e.target.value as OfferCoverage})}>
       {offerCoverage.map(state=><option key={state} value={state}>{copy(state)}</option>)}
     </select></label>)}
     <p>{copy("afterCosts")+": "+(summary.afterCosts===null?copy("unavailable"):formatOfferMoney(summary.afterCosts,item.value.currency,language))}</p>
     {summary.monthly!==null?<p>{copy("monthly")}: {formatOfferMoney(summary.monthly,item.value.currency,language)}</p>:null}
     {summary.unresolved.length?<p className="muted">{copy("unresolved")}: {summary.unresolved.join(", ")}</p>:null}
     <label>{copy("questions")} <textarea readOnly value={unresolvedOfferQuestions(item.value,language).join("\n")} rows={4} /></label>
    </fieldset>;
   })}
  </div>
  {two?<p role="status">{describeOfferComparison(a,b,language)}</p>:null}
  <p className="muted">{copy("compareNote")}</p>
  <button type="button" className="btn btn-secondary" onClick={()=>{setA(emptyOffer);setB(emptyOffer);}}>{copy("clear")}</button>
 </section>;
}
