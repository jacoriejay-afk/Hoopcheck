import {memo,useCallback,useEffect,useSyncExternalStore} from "react";
import {Text,View} from "react-native";
import {FeedCheckAction} from "./FeedCheckAction";
import {useEntryTheme} from "../src/theme";
import type {FeedCheckStore} from "../src/native/feedCheckStore";

export const ScopedFeedCheck=memo(function ScopedFeedCheck({store,id,enabled,submit}:{
  store:FeedCheckStore;id:string;enabled:boolean;submit:(id:string)=>void;
}) {
  const theme=useEntryTheme();
  const subscribe=useCallback((fn:()=>void)=>store.subscribe(id,fn),[id,store]);
  const snapshot=useCallback(()=>store.get(id),[id,store]);
  const check=useSyncExternalStore(subscribe,snapshot,snapshot);
  const notice=check?.notice;
  useEffect(()=>{
    if(!notice)return;
    const timeout=setTimeout(()=>store.clearNotice(id,check),4500);
    return ()=>clearTimeout(timeout);
  },[check,id,notice,store]);
  return <View style={{position:"relative"}}>
    <FeedCheckAction checked={check?.mine} count={check?.count} pulseKey={check?.pulse??0}
      disabled={!enabled||!check?.verified} busy={check?.pending??false} onPress={()=>submit(id)}/>
    {notice?<Text accessibilityLiveRegion="polite" style={{position:"absolute",bottom:"100%",start:0,width:220,elevation:2,zIndex:2,color:theme.foreground,backgroundColor:theme.elevatedSurface,padding:8,borderRadius:theme.radius.control}}>{notice}</Text>:null}
  </View>;
});
