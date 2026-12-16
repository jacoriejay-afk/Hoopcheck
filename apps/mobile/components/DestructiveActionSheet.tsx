import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Sheet } from "./Sheet";
import { useEntryTheme } from "../src/theme";

export function DestructiveActionSheet({open,title,body,actionLabel,cancelLabel,busyLabel,busy=false,onCancel,onConfirm}:{
  open:boolean;title:string;body:string;actionLabel:string;cancelLabel:string;busyLabel:string;
  busy?:boolean;onCancel:()=>void;onConfirm:()=>void;
}) {
  const theme=useEntryTheme();
  return <Sheet open={open} title={title} onClose={onCancel} closeLabel={cancelLabel} dismissible={!busy}>
    <View style={{gap:theme.spacing.sm}}>
      <View accessible={false} style={{alignSelf:"flex-start",backgroundColor:theme.errorSurface,padding:10,borderRadius:theme.radius.control}}>
        <Ionicons name="warning-outline" size={22} color={theme.error}/>
      </View>
      <Text style={{color:theme.foreground,fontSize:16,lineHeight:22}}>{body}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{disabled:busy,busy}} disabled={busy} onPress={onConfirm}
      style={({pressed})=>({minHeight:theme.touch.prominent,justifyContent:"center",alignItems:"center",padding:theme.spacing.sm,
        borderRadius:theme.radius.control,backgroundColor:theme.errorSurface,borderColor:theme.error,borderWidth:1,opacity:pressed ? .75 : 1})}>
      <Text accessibilityLiveRegion="polite" style={{color:theme.error,fontWeight:"800",textAlign:"center"}}>{busy?busyLabel:actionLabel}</Text>
    </Pressable>
  </Sheet>;
}
