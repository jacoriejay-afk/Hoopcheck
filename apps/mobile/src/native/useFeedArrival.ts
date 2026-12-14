import {useLayoutEffect,useState} from "react";
import {hasNewFeedArrival,watchFeedArrival,type FeedArrival} from "./feedArrival";
import {readFeedArrival} from "./feedClient";
import {supabase} from "../lib/supabase";

export function useFeedArrival(owner:string|undefined, scope:string, enabled:boolean, baseline:readonly FeedArrival[]|undefined, blocked:readonly string[]) {
  const [arrival,setArrival]=useState<{scope:string; baseline:readonly FeedArrival[]}|null>(null);
  useLayoutEffect(()=>{
    setArrival(null);
    if (!enabled || !owner || !baseline) return;
    return watchFeedArrival(async signal=>hasNewFeedArrival(await readFeedArrival(supabase,owner,new Date(),signal),baseline,owner,blocked),value=>{
      setArrival(old=>value ? old?.scope===scope&&old.baseline===baseline ? old : {scope,baseline} : null);
    });
  },[owner,scope,enabled,baseline,blocked]);
  return enabled && arrival?.scope===scope && arrival.baseline===baseline;
}
