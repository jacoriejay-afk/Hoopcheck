import { createContext, useContext } from "react";
import type { TextStyle } from "react-native";
import { tokens } from "./theme";
import { supportsHoopCheckDisplay, supportsEditorialType } from "./native/editorialGlyphs";

export const EditorialFontReady = createContext(false);

const ramp = {
  body: {fontFamily:"HCBarlow",fontSize:15,lineHeight:22,letterSpacing:.05},
  reading: {fontFamily:"HCBarlow",fontSize:16,lineHeight:24,letterSpacing:.08},
  name: {fontFamily:"HCBarlowSemi",fontSize:17,lineHeight:22,letterSpacing:.05},
  action: {fontFamily:"HCBarlowSemi",fontSize:15,lineHeight:20,letterSpacing:.18},
  label: {fontFamily:"HCBarlowSemi",fontSize:13,lineHeight:17,letterSpacing:.28},
  section: {fontFamily:"HoopCheckDisplay",fontSize:22,lineHeight:26,letterSpacing:.5},
  numbers: {fontFamily:"HoopCheckDisplay",fontSize:24,lineHeight:27,fontVariant:["tabular-nums"]},
} satisfies Record<string,TextStyle>;

export function useEditorialType() {
  const ready=useContext(EditorialFontReady);
  return (role:keyof typeof ramp,value:string):TextStyle=>{
    const type=ramp[role];
    if(ready&&(role==="section"||role==="numbers"?supportsHoopCheckDisplay(value):supportsEditorialType(value)))return type;
    return {...type,fontFamily:tokens.type.ui.fontFamily,fontWeight:role==="body"||role==="reading"?"400":role==="label"?"500":"700"};
  };
}
