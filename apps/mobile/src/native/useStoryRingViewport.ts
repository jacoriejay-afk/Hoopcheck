import {useCallback,useState} from "react";
import {type ViewToken} from "react-native";
import {useMotionSetting} from "../motion/Provider";
import {useActiveScreen} from "./useActiveScreen";

export function useStoryRingViewport(enabled=true){
 const active=useActiveScreen(),reduced=useMotionSetting();
 const [inRail,setInRail]=useState<ReadonlySet<string>>(()=>new Set());
 const onViewableItemsChanged=useCallback(({viewableItems}:{viewableItems:ViewToken[]})=>{
  const next=new Set(viewableItems.filter(item=>item.isViewable).map(item=>item.key));
  setInRail(previous=>previous.size===next.size&&[...previous].every(key=>next.has(key))?previous:next);
 },[]);
 return {onViewableItemsChanged,animate:(key:string)=>enabled&&active&&!reduced&&inRail.has(key)};
}
