import AsyncStorage from "@react-native-async-storage/async-storage";
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {AppState} from "react-native";
import {getOwnProfile} from "../../../../lib/auth/own-profile";
import {supabase} from "../lib/supabase";
import {useMfaSession} from "./mfa";
import {nativeLanguageCopy,type NativeLanguage} from "./languageCopy";

const GUEST_LANGUAGE_KEY="hoopcheck:guest-language:v1";

function valid(value:unknown):value is NativeLanguage {
  return typeof value==="string"&&Object.prototype.hasOwnProperty.call(nativeLanguageCopy,value);
}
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
        const result=await getOwnProfile<{id:string;preferred_language?:unknown}>(supabase,allowedOwner,{origin:process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online"});
        const value=result.data?.preferred_language;
        if(alive&&generation.current===revision&&currentOwner.current===allowedOwner&&!result.error&&result.data?.id===allowedOwner&&valid(value))setSnapshot({owner:allowedOwner,language:value});
      }catch{/* Keep the last confirmed language for this owner only. */}
    };
    if(!owner)setSnapshot(null);
    void refresh();
    const listener=AppState.addEventListener("change",state=>{if(state==="active")void refresh();});
    return()=>{alive=false;generation.current++;listener.remove();};
  },[owner,allowedOwner]);
  const language=allowedOwner&&snapshot?.owner===allowedOwner?snapshot.language:guest;
  return <Context.Provider value={{language,confirmLanguage,guestLanguage:guest,setGuestLanguage}}>{children}</Context.Provider>;
}
export const useNativeLanguage=()=>useContext(Context);
