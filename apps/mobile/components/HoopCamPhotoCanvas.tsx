import {View,Image} from "react-native";
import {Button} from "../src/primitives";
import type {HoopCamPhotoCanvasProps} from "./HoopCamPhotoCanvas.types";
/** HoopCam is native-only. Keep the browser bundle free of native SVG export. */
export function HoopCamPhotoCanvas({photo,disabled,onCommit}:HoopCamPhotoCanvasProps){
 return <View style={{flex:1}}><Image source={{uri:photo.uri}} resizeMode="contain" style={{flex:1,width:"100%"}}/><Button disabled={disabled} onPress={()=>void onCommit(photo,"next")}>Next</Button></View>;
}
