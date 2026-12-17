import {useState} from "react";
import {Platform,ScrollView,Text,TextInput,View} from "react-native";
import * as Sharing from "expo-sharing";
import {Button} from "../src/primitives";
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
  return <ScrollView testID="hoopcam-private-photo-review" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} style={{backgroundColor:theme.background}} contentContainerStyle={{padding:16,gap:12,paddingBottom:30}}>
    {!suspended?<><BrandHeading accessibilityRole="header">{photoLabel}</BrandHeading>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      <Button secondary disabled={busy||openingCamera} onPress={onRetake}>{cameraEditorText(language,"takePhoto")}</Button>
      <Button secondary disabled={busy||openingCamera} onPress={onChoosePhoto}>{messagingCopy(language).photos}</Button>
      <Button secondary disabled={busy||openingCamera} onPress={onExit}>{ft("Cancel")}</Button>
    </View>
    {cameraError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{cameraError}</Text>:null}
    {canPublish?<TextInput accessibilityLabel={ft("Create a post")} editable={!busy&&!openingCamera} value={caption} onChangeText={onCaption} maxLength={2000} multiline placeholder={ft("What’s on your mind?")} placeholderTextColor={theme.muted} style={{minHeight:60,color:theme.foreground,backgroundColor:theme.input,borderRadius:12,padding:12}}/>:null}</>:null}
    <View pointerEvents={openingCamera?"none":"auto"} accessibilityElementsHidden={openingCamera} importantForAccessibility={openingCamera?"no-hide-descendants":"auto"}><MediaPostComposer key={owner+":"+photo.uri} enabled={!suspended} libraryOnly cameraPhoto={photo} cameraPhotoSuspended={suspended} caption={caption} userId={owner} token={token}
      cameraPhotoCanPublish={canPublish} cameraPhotoShare={share} onBusyChange={setBusy} onPublished={onPublished} onRefresh={()=>{}}/></View>
  </ScrollView>;
}
