import type { NativeLanguage } from "./languageCopy";
export const nativeLocales:Record<NativeLanguage,string>={en:"en-US",es:"es-ES",fr:"fr-FR",de:"de-DE",tr:"tr-TR",pt:"pt-PT",it:"it-IT",el:"el-GR",ar:"ar",ru:"ru-RU",az:"az-AZ",pl:"pl-PL",zh:"zh-CN",ja:"ja-JP",sr:"sr-RS",fi:"fi-FI",he:"he-IL",lt:"lt-LT",uk:"uk-UA"};
export function formatNativeNumber(language:NativeLanguage,value:number,options?:Intl.NumberFormatOptions):string{
 return new Intl.NumberFormat(nativeLocales[language]??"en-US",options).format(value);
}
export function formatNativeDate(language:NativeLanguage,value:Date|number|string,options?:Intl.DateTimeFormatOptions):string{
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime()))return "";
 return new Intl.DateTimeFormat(nativeLocales[language]??"en-US",options).format(date);
}
// Locale changes presentation only, not country, currency, tax, membership, or canonical data.

export function formatNativeRelativeTime(language:NativeLanguage,value:string|number|Date,now:number):string{
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime())||!Number.isFinite(now))return "";
 const seconds=Math.floor((date.getTime()-now)/1000);
 const age=Math.abs(seconds);
 if(age>=604800)return formatNativeDate(language,date);
 const [unit,size]:[Intl.RelativeTimeFormatUnit,number]=age>=86400?["day",86400]:age>=3600?["hour",3600]:["minute",60];
 const count=Math.trunc(seconds/size);
 if(typeof Intl.RelativeTimeFormat!=="function")return formatNativeDate(language,date);
 return new Intl.RelativeTimeFormat(nativeLocales[language]??"en-US",{numeric:"auto"}).format(count===0?0:count,unit);
}

// Feed timestamps stay relative even for older posts; other screens keep
// their existing absolute-date fallback through formatNativeRelativeTime.
export function formatNativeFeedPostAge(language:NativeLanguage,value:string,now:number):string{
 const created=Date.parse(value);
 if(!Number.isFinite(created)||!Number.isFinite(now))return "";
 const seconds=Math.max(0,Math.floor((now-created)/1000));
 if(seconds<60){
  if(typeof Intl.RelativeTimeFormat==="function")return new Intl.RelativeTimeFormat(nativeLocales[language]??"en-US",{numeric:"auto"}).format(0,"second");
  return "now";
 }
 const [unit,span,short]:[Intl.RelativeTimeFormatUnit,number,string]=seconds>=31_536_000?["year",31_536_000,"y"]:
  seconds>=2_592_000?["month",2_592_000,"mo"]:seconds>=604_800?["week",604_800,"w"]:
  seconds>=86_400?["day",86_400,"d"]:seconds>=3_600?["hour",3_600,"h"]:["minute",60,"m"];
 const amount=Math.floor(seconds/span);
 if(typeof Intl.RelativeTimeFormat==="function")return new Intl.RelativeTimeFormat(nativeLocales[language]??"en-US",{numeric:"always"}).format(-amount,unit);
 return formatNativeNumber(language,amount)+short+" ago";
}

const followingLabels:Record<NativeLanguage,string>={
 en:"Following",es:"Siguiendo",fr:"Abonnements",de:"Gefolgt",tr:"Takip edilenler",
 pt:"A seguir",it:"Seguiti",el:"Ακολουθείτε",ar:"أتابعهم",ru:"Подписки",
 az:"İzlədiklərim",pl:"Obserwowani",zh:"关注",ja:"フォロー中",sr:"Пратите",
 fi:"Seuratut",he:"במעקב",lt:"Sekami",uk:"Підписки",
};
export const followingTabLabel = (language:NativeLanguage) => followingLabels[language] ?? followingLabels.en;
