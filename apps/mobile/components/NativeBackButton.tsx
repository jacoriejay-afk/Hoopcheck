import {useRef} from "react";
import {Ionicons} from "@expo/vector-icons";
import {type StyleProp,type ViewStyle} from "react-native";
import {createBackActionGate} from "../src/native/backActionGate";
import {useHaptics} from "../src/native/haptics";
import {CourtPress} from "./CourtPress";

export function NativeBackButton({label,rtl,ink,onBack,style}:{label:string;rtl:boolean;ink:string;onBack:()=>void;style:StyleProp<ViewStyle>}) {
  const gate=useRef<ReturnType<typeof createBackActionGate>|null>(null);
  const haptic=useHaptics();
  if(!gate.current)gate.current=createBackActionGate();
  return <CourtPress selectionHaptic={false} accessibilityRole="button" accessibilityLabel={label} style={style}
    onPress={()=>{gate.current?.run(()=>{haptic("tab");onBack();},Date.now());}}>
    <Ionicons accessible={false} name={rtl?"chevron-forward":"chevron-back"} size={23} color={ink}/>
  </CourtPress>;
}
