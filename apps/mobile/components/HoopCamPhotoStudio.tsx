import {useState} from "react";
import {Alert,KeyboardAvoidingView,Platform,Pressable,Text,TextInput,View} from "react-native";
import * as Sharing from "expo-sharing";
import {Ionicons} from "@expo/vector-icons";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {StatusBar} from "expo-status-bar";
import {GlassSurface} from "./GlassSurface";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {messagingCopy} from "../../../lib/mobile-copy/messaging-copy";
import {hoopCamStudioText} from "../../../lib/mobile-copy/hoopcam-studio-copy";
import {cameraEditorText} from "../../../lib/mobile-copy/camera-editor-copy";
import type {Photo} from "../src/native/mediaTypes";
import {MediaPostComposer} from "./MediaPostComposer";


export function HoopCamPhotoStudio({photo,owner,canPublish,token,openingCamera,cameraError,onRetake,onChoosePhoto,onExit,onPublished,caption,onCaption,onSaveDraft,suspended=false,preferStory=false}:{
  photo:Photo;owner:string;canPublish:boolean;token:()=>Promise<string>;openingCamera:boolean;cameraError:string;onRetake:()=>void;onChoosePhoto:()=>void;onExit:()=>void;onPublished:(postId?:string|null)=>void;caption:string;onCaption:(value:string)=>void;onSaveDraft:(photo:Photo)=>Promise<void>;suspended?:boolean;preferStory?:boolean;
}){
  const theme=useEntryTheme(),{language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const [busy,setBusy]=useState(false);
  const insets=useSafeAreaInsets();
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
    <StatusBar style="light"/>
    {!suspended?<View pointerEvents="box-none" style={{position:"absolute",top:insets.top+4,left:8,right:8,zIndex:1,gap:4}}>
      <GlassSurface navigation darkChrome branded style={{borderRadius:22,padding:4}}><View style={{flexDirection:"row",alignItems:"center",gap:4}}>
        <Pressable accessibilityRole="button" accessibilityLabel={ft("Cancel")} disabled={busy||openingCamera} onPress={()=>Alert.alert(hoopCamStudioText(language,"discardTitle"),hoopCamStudioText(language,"discardBody"),[{text:hoopCamStudioText(language,"keepEditing"),style:"cancel"},{text:hoopCamStudioText(language,"discard"),style:"destructive",onPress:onExit}])} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={23} color="#fff"/></Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={{flex:1,minWidth:0,textAlign:"center",color:"#fff",...theme.type.navigationTitle}}>HoopCam · {photoLabel}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={cameraEditorText(language,"takePhoto")} disabled={busy||openingCamera} onPress={onRetake} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="camera-outline" size={23} color={theme.accentText}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={messagingCopy(language).photos} disabled={busy||openingCamera} onPress={onChoosePhoto} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="images-outline" size={23} color={theme.accentText}/></Pressable>
      </View></GlassSurface>
      {cameraError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{cameraError}</Text>:null}
    </View>:null}
    <View style={{flex:1}} pointerEvents={openingCamera?"none":"auto"} accessibilityElementsHidden={openingCamera} importantForAccessibility={openingCamera?"no-hide-descendants":"auto"}><MediaPostComposer key={owner+":"+photo.uri} enabled={!suspended} libraryOnly cameraPhoto={photo} cameraPhotoSuspended={suspended} cameraPhotoPreferStory={preferStory} caption={caption} userId={owner} token={token}
      cameraPhotoSaveDraft={onSaveDraft} cameraPhotoCanPublish={canPublish} cameraPhotoShare={share} cameraPhotoCaptionControl={canPublish?<TextInput accessibilityLabel={ft("Create a post")} editable={!busy&&!openingCamera} value={caption} onChangeText={onCaption} maxLength={2000} multiline placeholder={ft("What’s on your mind?")} placeholderTextColor={theme.muted} style={{minHeight:44,maxHeight:96,color:theme.foreground,backgroundColor:theme.input,borderRadius:12,padding:10}}/>:null} onBusyChange={setBusy} onPublished={onPublished} onRefresh={()=>{}}/></View>
  </KeyboardAvoidingView>;
}
