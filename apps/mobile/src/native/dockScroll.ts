import { useCallback } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { makeMutable, withTiming } from "react-native-reanimated";
import {nextDockTravel} from "./dockScrollPolicy";
import { useMotionSetting } from "../motion/Provider";

// The shared value is consumed by the dock on the UI thread.
export const dockCompact=makeMutable(0);
const travel=makeMutable({last:0,distance:0});
const target=makeMutable(0);

export function resetDockScroll() {
  "worklet";
  travel.set({last:0,distance:0});
  target.set(0);
  dockCompact.set(0);
}

export function recordDockScroll(rawY:number, reduced:boolean) {
  "worklet";
  const {travel:nextTravel,compact:next}=nextDockTravel(travel.get(),rawY);
  travel.set(nextTravel);
  if(next===null||target.get()===next)return;
  target.set(next);
  dockCompact.set(reduced?next:withTiming(next,{duration:190}));
}

export function useDockScroll() {
  const reduced=useMotionSetting();
  return useCallback((event:NativeSyntheticEvent<NativeScrollEvent>)=>{
    recordDockScroll(event.nativeEvent.contentOffset.y,reduced);
  },[reduced]);
}
