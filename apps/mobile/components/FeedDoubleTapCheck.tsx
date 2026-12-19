import {memo,useMemo,type ReactNode} from "react";
import {Platform,View} from "react-native";
import {Gesture,GestureDetector} from "react-native-gesture-handler";

/** Native shortcut only; the explicit Check button remains accessible. */
export const FeedDoubleTapCheck=memo(function FeedDoubleTapCheck({enabled,postId,submit,children}:{
  enabled:boolean;postId:string;submit:(id:string,intent:"add")=>void;children:ReactNode;
}) {
  const tap=useMemo(()=>enabled&&Platform.OS!=="web"
    ? Gesture.Tap().numberOfTaps(2).maxDelay(250).maxDuration(220).maxDistance(10)
        .runOnJS(true).onEnd((_,success)=>{if(success)submit(postId,"add");})
    : null,[enabled,postId,submit]);
  if(!tap||Platform.OS==="web")return <>{children}</>;
  return <GestureDetector gesture={tap}><View collapsable={false}>{children}</View></GestureDetector>;
});
