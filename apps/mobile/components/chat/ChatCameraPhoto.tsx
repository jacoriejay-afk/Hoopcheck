import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import {useState} from "react";
import {Platform} from "react-native";
import {HoopCheckCamera} from "../HoopCheckCamera";
import {Button} from "../../src/primitives";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {cameraEditorText} from "../../../../lib/mobile-copy/camera-editor-copy";
import {nativeCameraEnabled} from "../../src/native/cameraCapture";
import type {Photo} from "../../src/native/mediaTypes";

/** Mount only inside the verified accepted conversation scope. Capture never
 * publishes; the thread owns the resulting private JPEG preview and send. */
export function ChatCameraPhoto({disabled,onPhoto}:{disabled:boolean;onPhoto:(photo:Photo)=>boolean}){
  const {language}=useNativeLanguage();
  const [open,setOpen]=useState(false);
 useForegroundHomeResetProtection(open);
  if(!nativeCameraEnabled||Platform.OS==="web")return null;
  return <>
    <Button secondary disabled={disabled} onPress={()=>setOpen(true)}>{cameraEditorText(language,"takePhoto")}</Button>
    {open&&!disabled?<HoopCheckCamera photoOnly onClose={()=>setOpen(false)} onCapture={capture=>{
      if(disabled||capture.kind!=="photo"||!onPhoto(capture.photo))return false;
      setOpen(false);return true;
    }}/>:null}
  </>;
}
