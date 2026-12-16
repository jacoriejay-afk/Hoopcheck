/** Session-only estimate. No FX, tax guesses, contract verification or network traffic. */
export const offerCurrencies=["USD","EUR","GBP","AZN","TRY","PLN","CHF","CAD","AUD","SEK","NOK","DKK","JPY","KRW","AED","SAR","BHD","KWD","JOD"] as const;
export type OfferCurrency=typeof offerCurrencies[number];
export const offerCoverage=["unknown","writtenIncluded","writtenNotIncluded"] as const;
export type OfferCoverage=typeof offerCoverage[number];
export const offerTerms=[["housing","Housing"],["flights","Return flights"],["paymentDates","Payment schedule"]] as const;
export const offerCoverageLabel={unknown:"Not confirmed",writtenIncluded:"Confirmed in writing",writtenNotIncluded:"Not included in writing"};
export type OfferInput={currency:OfferCurrency;cash:string;costs:string;months:string;housing:OfferCoverage;flights:OfferCoverage;paymentDates:OfferCoverage};
export const emptyOffer:OfferInput={currency:"USD",cash:"",costs:"",months:"",housing:"unknown",flights:"unknown",paymentDates:"unknown"};

function format(currency:OfferCurrency,locale:string){
 return new Intl.NumberFormat(locale,{style:"currency",currency,currencyDisplay:"code"});
}
export function offerMinorUnits(raw:string,currency:OfferCurrency,locale:string):number|null{
 if(!offerCurrencies.includes(currency)||typeof raw!=="string")return null;
 try{
  let text=raw.trim().replace(/[٠-٩۰-۹]/g,digit=>{
   const cp=digit.codePointAt(0)!;
   return String(cp-(cp>=0x6f0?0x6f0:0x660));
  });
  const decimal=new Intl.NumberFormat(locale).formatToParts(1.1).find(p=>p.type==="decimal")?.value??".";
  // Do not interpret the locale's thousands separator as a decimal point.
  if(decimal!=="."&&text.includes("."))return null;
  text=text.replace("٫",decimal);
  text=text.replace(decimal,".");
  const match=/^(\d{1,8})(?:\.(\d{1,3}))?$/.exec(text);
  if(!match)return null;
  const digits=format(currency,locale).resolvedOptions().maximumFractionDigits??2;
  if((match[2]?.length??0)>digits)return null;
  return Number(match[1])*10**digits+Number((match[2]??"").padEnd(digits,"0"));
 }catch{return null;}
}
export function summarizeOffer(offer:OfferInput,locale:string){
 const cash=offerMinorUnits(offer.cash,offer.currency,locale);
 const costs=offerMinorUnits(offer.costs,offer.currency,locale);
 const afterCosts=cash===null||costs===null?null:cash-costs;
 const months=/^(?:[1-9]|[1-5][0-9]|60)$/.test(offer.months.trim())?Number(offer.months.trim()):null;
 return {cash,costs,afterCosts,monthly:afterCosts===null||months===null?null:Math.round(afterCosts/months),
  unresolved:offerTerms.filter(([key])=>offer[key]==="unknown").map(([,label])=>label)};
}
export function compareOfferCash(a:OfferInput,b:OfferInput,locale:string){
 if(a.currency!==b.currency)return {status:"different-currencies" as const};
 const first=summarizeOffer(a,locale).afterCosts,second=summarizeOffer(b,locale).afterCosts;
 if(first===null||second===null)return {status:"missing-amounts" as const};
 return {status:"comparable" as const,difference:Math.abs(first-second),higher:first===second?null:first>second?"a" as const:"b" as const,currency:a.currency};
}
export function formatOfferMoney(minor:number,currency:OfferCurrency,locale:string){
 const f=format(currency,locale),digits=f.resolvedOptions().maximumFractionDigits??2;
 return f.format(minor/10**digits);
}
export function describeOfferComparison(a:OfferInput,b:OfferInput,locale:string){
 const result=compareOfferCash(a,b,locale);
 return result.status==="different-currencies"?"Different currencies: compare each amount separately.":result.status==="missing-amounts"?"Enter both cash amounts and costs to compare, including 0 when you know a cost is zero.":result.higher?"Offer "+result.higher.toUpperCase()+" has "+formatOfferMoney(result.difference,result.currency,locale)+" more cash after the costs entered.":"Same cash after the costs entered.";
}
