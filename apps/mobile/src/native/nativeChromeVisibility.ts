import { useCallback, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";

const locks=new Set<symbol>();
const listeners=new Set<()=>void>();
const snapshot=()=>locks.size>0;
function subscribe(listener:()=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
function emit(){for(const listener of listeners)listener();}

// A focused experience owns only its own lock; blur or unmount cannot strand the dock.
export function useNativeChromeHidden(active:boolean){
  useFocusEffect(useCallback(()=>{
    if(!active)return;
    const lock=Symbol();
    locks.add(lock);emit();
    return ()=>{locks.delete(lock);emit();};
  },[active]));
}
export function useIsNativeChromeHidden(){
  return useSyncExternalStore(subscribe,snapshot,()=>false);
}
