import { Link, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Platform, Pressable, View, type PressableProps } from "react-native";
import { AppText as Text } from "./AppText";
import { CourtCardPress } from "./CourtCardPress";
import { useHaptics } from "../src/native/haptics";
import { useEntryTheme } from "../src/theme";

type Props = {
 href:Href;
 onOpen:()=>void;
 onAccessibleDetails:()=>void;
 openLabel:string;
 detailsLabel:string;
 label:string;
 hint?:string;
 feedbackRadius?:number;
 onLegacyLongPress?:()=>void;
 onPressIn?:PressableProps["onPressIn"];
 style:PressableProps["style"];
 canUseNativeMenu:boolean;
 publicPreview?:{title:string;detail:string};
 share?:{label:string;run:()=>void};
 children:ReactNode;
};

/** Directory-only actions. Opening the link still enters the existing guarded screen. */
export function DirectoryContextLink({href,onOpen,onAccessibleDetails,openLabel,detailsLabel,label,hint,feedbackRadius,onLegacyLongPress,onPressIn,style,canUseNativeMenu,publicPreview,share,children}:Props){
 const theme=useEntryTheme(),haptic=useHaptics();
 const accessibilityActions=[{name:"directory-details",label:detailsLabel}];
 const onAccessibilityAction:NonNullable<PressableProps["onAccessibilityAction"]>=event=>{
  if(event.nativeEvent.actionName==="directory-details")onAccessibleDetails();
 };
 if(Platform.OS!=="ios"||!canUseNativeMenu){
  return <CourtCardPress style={style} feedbackRadius={feedbackRadius} accessibilityRole="link" accessibilityLabel={label} accessibilityHint={hint}
   accessibilityActions={accessibilityActions} onAccessibilityAction={onAccessibilityAction} onLongPress={onLegacyLongPress??onAccessibleDetails} onPressIn={onPressIn} onPress={onOpen}>{children}</CourtCardPress>;
 }
 return <Link href={href} asChild push>
  <Link.Trigger>
   <Pressable style={style} onPressIn={onPressIn} accessibilityRole="link" accessibilityLabel={label} accessibilityHint={hint}
    accessibilityActions={accessibilityActions} onAccessibilityAction={onAccessibilityAction}>{children}</Pressable>
  </Link.Trigger>
  {publicPreview?<Link.Preview style={{height:134,width:285}}>
    <View style={{flex:1,justifyContent:"center",gap:8,padding:16,backgroundColor:theme.surface}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,fontWeight:"700",fontSize:19}}>{publicPreview.title}</Text>
      <Text style={{color:theme.muted,fontSize:14}}>{publicPreview.detail}</Text>
    </View>
  </Link.Preview>:null}
  <Link.Menu>{[
   <Link.MenuAction key="open" title={openLabel} icon="arrow.up.right" onPress={()=>{haptic("tab");onOpen();}}/>,
   ...(share?[<Link.MenuAction key="share" title={share.label} icon="square.and.arrow.up" onPress={share.run}/>]:[]),
  ]}</Link.Menu>
 </Link>;
}
