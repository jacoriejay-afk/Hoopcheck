"use client";
import {useEffect,useState} from "react";
import {getEffectiveMembership} from "../lib/billing/client-membership";
import {supabase} from "../lib/supabase";
import {getActiveMembershipTier} from "../lib/membership-tier";
import {assuranceForVerifiedUser} from "../lib/auth/mfa-core";
import {useLanguage} from "./LanguageProvider";
import {describeOfferComparison,emptyOffer,formatOfferMoney,offerCoverage,offerCoverageLabel,offerCurrencies,offerTerms,summarizeOffer,type OfferInput,type OfferCurrency,type OfferCoverage} from "../lib/pre-sign/offer-comparison";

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
 const [a,setA]=useState<OfferInput>(emptyOffer),[b,setB]=useState<OfferInput>(emptyOffer);
 return <section className="dashboard-card" aria-label="Private offer comparison">
  <p className="eyebrow">PLAYER PREMIUM</p><h2>Before You Sign</h2>
  <p>Compare cash for the full term of each offer after known deductions. Subtract other out-of-pocket costs once. Leave unknown amounts blank and enter amounts without thousands separators.</p>
  <p className="muted">Entries stay on this screen. HoopCheck does not verify your figures, estimate taxes, or convert currencies. No contract files are needed.</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:12}}>
   {([{title:"Offer A",value:a,update:setA},{title:"Offer B",value:b,update:setB}]).map(item=>{
    const summary=summarizeOffer(item.value,language);
    return <fieldset key={item.title} style={{display:"grid",gap:8,minWidth:0}}><legend>{item.title}</legend>
     <label>Currency <select value={item.value.currency} onChange={event=>item.update({...item.value,currency:event.target.value as OfferCurrency,cash:"",costs:""})}>
       {offerCurrencies.map(currency=><option key={currency}>{currency}</option>)}
     </select></label>
     <label>Written cash after known deductions <input inputMode="decimal" maxLength={12} value={item.value.cash} onChange={e=>item.update({...item.value,cash:e.target.value})}/></label>
     <label>Contract length in whole months (optional) <input inputMode="numeric" maxLength={2} value={item.value.months} onChange={e=>item.update({...item.value,months:e.target.value})}/></label>
     <label>Other known out-of-pocket costs <input inputMode="decimal" maxLength={12} value={item.value.costs} onChange={e=>item.update({...item.value,costs:e.target.value})}/></label>
     {offerTerms.map(([key,label])=><label key={key}>{label} <select value={item.value[key]} onChange={e=>item.update({...item.value,[key]:e.target.value as OfferCoverage})}>
       {offerCoverage.map(state=><option key={state} value={state}>{offerCoverageLabel[state]}</option>)}
     </select></label>)}
     <p>{summary.afterCosts===null?"Cash after these costs: not calculated":"Cash after these costs: "+formatOfferMoney(summary.afterCosts,item.value.currency,language)}</p>
     {summary.monthly!==null?<p>Average cash per contract month: {formatOfferMoney(summary.monthly,item.value.currency,language)}</p>:null}
     {summary.unresolved.length?<p className="muted">Still to confirm: {summary.unresolved.join(", ")}</p>:null}
    </fieldset>;
   })}
  </div>
  <p role="status">{describeOfferComparison(a,b,language)}</p>
  <p className="muted">The difference above compares full-term totals. A higher total can come from a longer contract. Use the club’s review and payment research links below where available.</p>
  <button type="button" className="btn btn-secondary" onClick={()=>{setA(emptyOffer);setB(emptyOffer);}}>Clear both offers</button>
 </section>;
}
