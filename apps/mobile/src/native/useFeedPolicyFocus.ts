import {useCallback,useEffect,useState} from "react";
import {AppState} from "react-native";
import {useFocusEffect} from "expo-router";

// A notification/control-center interruption pauses media via useActiveScreen.
// Preserve the existing block proof during it; leaving the route or actually
// backgrounding always invalidates the proof before anything can reappear.
export function useFeedPolicyFocus(invalidate:()=>void){
 const [routeFocused,setRouteFocused]=useState(false);
 const [foreground,setForeground]=useState(()=>AppState.currentState!=="background");
 useFocusEffect(useCallback(()=>{
  setRouteFocused(true);
  return()=>{setRouteFocused(false);invalidate();};
 },[invalidate]));
 useEffect(()=>{
  let backgrounded=AppState.currentState==="background";
  const listener=AppState.addEventListener("change",state=>{
   if(state==="background"&&!backgrounded){
    backgrounded=true;setForeground(false);invalidate();
   }else if(state==="active"&&backgrounded){
    backgrounded=false;setForeground(true);
   }
  });
  return()=>listener.remove();
 },[invalidate]);
 return routeFocused&&foreground;
}
