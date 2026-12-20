import { useEffect,useState } from "react";
import { View } from "react-native";
import { AppText } from "./AppText";
import { ContentLoadingPlaceholder } from "./ContentLoadingPlaceholder";
import { motion } from "../src/motion/config";
import { useEntryTheme } from "../src/theme";

const PROGRESS_AT = 2000;

/** Do not show mock posts during a short wait or behind an open composer. */
export function FeedPendingSurface({label,enabled,statusOnly=false}:{label:string;enabled:boolean;statusOnly?:boolean}){
  const theme=useEntryTheme();
  const [stage,setStage]=useState<"waiting"|"skeleton"|"progress">("waiting");
  useEffect(()=>{
    setStage("waiting");
    if(!enabled)return;
    const skeleton=setTimeout(()=>setStage("skeleton"),motion.skeletonDelay);
    const progress=setTimeout(()=>setStage("progress"),PROGRESS_AT);
    return ()=>{clearTimeout(skeleton);clearTimeout(progress);};
  },[enabled]);
  if(!enabled)return null;
  if(!statusOnly&&stage==="waiting")return null;
  if(!statusOnly&&stage==="skeleton")return <ContentLoadingPlaceholder variant="feed" label={label}/>;
  return <View accessibilityRole="progressbar" accessibilityState={{busy:true}} accessibilityLabel={label} accessibilityLiveRegion="polite" style={{padding:theme.spacing.lg}}>
    <AppText style={{...theme.type.metadata,color:theme.muted}}>{label}</AppText>
  </View>;
}
