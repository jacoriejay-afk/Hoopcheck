"use client";
import { nativeText } from "../apps/mobile/src/native/languageCopy";
import type { Language } from "./LanguageProvider";
export const webLanguageNames:Record<Language,string>={en:"English",es:"Español",fr:"Français",de:"Deutsch",tr:"Türkçe",pt:"Português",it:"Italiano",el:"Ελληνικά",ar:"العربية",ru:"Русский",az:"Azərbaycanca",pl:"Polski",zh:"简体中文",ja:"日本語",sr:"Српски",fi:"Suomi",he:"עברית",lt:"Lietuvių",uk:"Українська"};
export default function WebLanguagePicker({id,language,onChange,disabled=false}:{id:string;language:Language;onChange:(value:Language)=>void;disabled?:boolean}){
  return <div className="hc-auth-language"><label htmlFor={id}>{nativeText(language,"language")}</label><select id={id} className="signup-language-select" value={language} disabled={disabled} onChange={event=>{const next=event.target.value;if(Object.prototype.hasOwnProperty.call(webLanguageNames,next))onChange(next as Language);}}>{Object.entries(webLanguageNames).map(([code,name])=><option key={code} value={code} lang={code}>{name}</option>)}</select><small className="muted">{nativeText(language,"partial")}</small></div>;
}
