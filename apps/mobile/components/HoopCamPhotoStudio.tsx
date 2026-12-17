import {useState} from "react";
import {KeyboardAvoidingView,Platform,Pressable,Text,TextInput,View} from "react-native";
import * as Sharing from "expo-sharing";
import {Ionicons} from "@expo/vector-icons";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {messagingCopy} from "../../../lib/mobile-copy/messaging-copy";
import {cameraEditorText} from "../../../lib/mobile-copy/camera-editor-copy";
import type {Photo} from "../src/native/mediaTypes";
import {MediaPostComposer} from "./MediaPostComposer";
import {BrandHeading} from "./BrandHeading";

export function HoopCamPhotoStudio({photo,owner,canPublish,token,openingCamera,cameraError,onRetake,onChoosePhoto,onExit,onPublished,caption,onCaption,suspended=false}:{
  photo:Photo;owner:string;canPublish:boolean;token:()=>Promise<string>;openingCamera:boolean;cameraError:string;onRetake:()=>void;onChoosePhoto:()=>void;onExit:()=>void;onPublished:(postId?:string|null)=>void;caption:string;onCaption:(value:string)=>void;suspended?:boolean;
}){
  const theme=useEntryTheme(),{language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const [busy,setBusy]=useState(false);
  const photoLabel=cameraEditorText(language,"photo");
  async function share(current:Photo){
    // The composer passes its reviewed edit, not the source photo. Revalidate
    // before offering the OS share sheet; never select a recipient or auto-post.
    await token();
    if(!await Sharing.isAvailableAsync())throw Error(cameraEditorText(language,"captureRetry"));
    await token();
    await Sharing.shareAsync(current.uri,{mimeType:"image/jpeg",UTI:"public.jpeg"});
  }
  return <KeyboardAvoidingView testID="hoopcam-private-photo-review" behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,backgroundColor:theme.background}}>
    {!suspended?<View style={{paddingHorizontal:12,paddingTop:4,gap:4}}><View style={{flexDirection:"row",alignItems:"center",gap:6}}>
      <Pressable accessibilityRole="button" accessibilityLabel={ft("Cancel")} disabled={busy||openingCamera} onPress={onExit} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={25} color={theme.foreground}/></Pressable>
      <View style={{flex:1,minWidth:0}}><BrandHeading accessibilityRole="header">{photoLabel}</BrandHeading></View>
      <Pressable accessibilityRole="button" accessibilityLabel={cameraEditorText(language,"takePhoto")} disabled={busy||openingCamera} onPress={onRetake} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="camera-outline" size={25} color={theme.foreground}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={messagingCopy(language).photos} disabled={busy||openingCamera} onPress={onChoosePhoto} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="images-outline" size={24} color={theme.foreground}/></Pressable>
    </View>
    {cameraError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{cameraError}</Text>:null}
    </View>:null}
    <View style={{flex:1}} pointerEvents={openingCamera?"none":"auto"} accessibilityElementsHidden={openingCamera} importantForAccessibility={openingCamera?"no-hide-descendants":"auto"}><MediaPostComposer key={owner+":"+photo.uri} enabled={!suspended} libraryOnly cameraPhoto={photo} cameraPhotoSuspended={suspended} caption={caption} userId={owner} token={token}
      cameraPhotoCanPublish={canPublish} cameraPhotoShare={share} cameraPhotoCaptionControl={canPublish?<TextInput accessibilityLabel={ft("Create a post")} editable={!busy&&!openingCamera} value={caption} onChangeText={onCaption} maxLength={2000} multiline placeholder={ft("What’s on your mind?")} placeholderTextColor={theme.muted} style={{minHeight:44,maxHeight:96,color:theme.foreground,backgroundColor:theme.input,borderRadius:12,padding:10}}/>:null} onBusyChange={setBusy} onPublished={onPublished} onRefresh={()=>{}}/></View>
  </KeyboardAvoidingView>;
}
