import {useCallback,useState} from "react";
import {AppState} from "react-native";
import {useFocusEffect} from "expo-router";
import {bindForegroundResource} from "./foregroundResource";

/** A relative timestamp only needs a clock while its visible screen can render it. */
export function useFocusedMinuteClock(enabled:boolean){
 const [now,setNow]=useState(()=>Date.now());
 useFocusEffect(useCallback(()=>{
  if(!enabled)return;
  return bindForegroundResource(
   ()=>AppState.currentState==="active"||AppState.currentState===null,
   sync=>{const sub=AppState.addEventListener("change",sync);return ()=>sub.remove();},
   ()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),60_000);return ()=>clearInterval(timer);},
  );
 },[enabled]));
 return now;
}
