import { guardNativeRawHttp } from "./reviewRawEffects";
import { nativeEnvironment } from "../lib/runtimeEnvironment";
import { getReviewOwnProfile } from "./reviewOwnProfile.ts";
import AsyncStorage from "../lib/scopedAsyncStorage";
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {AppState} from "react-native";
import {getOwnProfile} from "../../../../lib/auth/own-profile";
import {supabase} from "../lib/supabase";
import {useMfaSession} from "./mfa";
import type {NativeLanguage} from "./languageCopy";
import {isNativeLanguage as valid,ownerDisplayLanguage,readStoredAccountLanguage} from "./accountLanguage";

const GUEST_LANGUAGE_KEY="hoopcheck:guest-language:v1";

function deviceLocale():NativeLanguage {
  try{const code=Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().split(/[-_]/)[0];return valid(code)?code:"en";}catch{return "en";}
}
const Context=createContext<{language:NativeLanguage;confirmLanguage:(owner:string,value:NativeLanguage)=>void;guestLanguage:NativeLanguage;setGuestLanguage:(value:NativeLanguage)=>void}>({language:"en",confirmLanguage:()=>{},guestLanguage:"en",setGuestLanguage:()=>{}});
export function NativeLanguageProvider({owner,children}:{owner:string|null;children:ReactNode}){
  const security=useMfaSession();
  const allowedOwner=security.phase==="ready"&&security.owner===owner?owner:null;
  const currentOwner=useRef(allowedOwner);
  useLayoutEffect(()=>{currentOwner.current=allowedOwner;return()=>{currentOwner.current=null;};},[allowedOwner]);
  const generation=useRef(0);
  const [snapshot,setSnapshot]=useState<{owner:string;language:NativeLanguage}|null>(null);
  const [guest,setGuest]=useState(deviceLocale);
  const guestRevision=useRef(0);
  const guestWrites=useRef<Promise<unknown>>(Promise.resolve());
  useEffect(()=>{
    let alive=true;
    const revision=guestRevision.current;
    void AsyncStorage.getItem(GUEST_LANGUAGE_KEY).then(value=>{
      if(alive&&revision===guestRevision.current&&valid(value))setGuest(value);
    }).catch(()=>{/* A device storage failure must not block sign-in. */});
    return()=>{alive=false;};
  },[]);
  const setGuestLanguage=useCallback((value:NativeLanguage)=>{
    if(!valid(value))return;
    guestRevision.current++;
    setGuest(value);
    // Serialize writes so a slower earlier selection cannot overwrite the latest one.
    guestWrites.current=guestWrites.current.catch(()=>{}).then(()=>AsyncStorage.setItem(GUEST_LANGUAGE_KEY,value)).catch(()=>{});
  },[]);
  const confirmLanguage=useCallback((user:string,value:NativeLanguage)=>{
    if(currentOwner.current!==user||!valid(value))return;
    generation.current++;setSnapshot({owner:user,language:value});
  },[]);
  useEffect(()=>{
    let alive=true;
    const refresh=async()=>{
      const revision=++generation.current;
      if(!allowedOwner)return;
      try{
        const result=nativeEnvironment().review ? await getReviewOwnProfile(supabase,allowedOwner) : await guardNativeRawHttp(()=>getOwnProfile<{id:string;preferred_language?:unknown}>(supabase,allowedOwner,{origin:process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online"}));
        if(alive&&generation.current===revision&&currentOwner.current===allowedOwner&&!result.error&&result.data?.id===allowedOwner){
          const value=readStoredAccountLanguage(result.data.preferred_language);
          setSnapshot(value?{owner:allowedOwner,language:value}:null);
        }
      }catch{/* Keep the last confirmed language for this owner only. */}
    };
    setSnapshot(previous=>previous?.owner===owner?previous:null);
    void refresh();
    const listener=AppState.addEventListener("change",state=>{if(state==="active")void refresh();});
    return()=>{alive=false;generation.current++;listener.remove();};
  },[owner,allowedOwner]);
  const language=ownerDisplayLanguage(owner,snapshot,guest);
  return <Context.Provider value={{language,confirmLanguage,guestLanguage:guest,setGuestLanguage}}>{children}</Context.Provider>;
}
export const useNativeLanguage=()=>useContext(Context);
