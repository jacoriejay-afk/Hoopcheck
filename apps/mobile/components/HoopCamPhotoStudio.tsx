import {useState} from "react";
import {Alert,KeyboardAvoidingView,Platform,Pressable,Text,TextInput,View} from "react-native";
import * as Sharing from "expo-sharing";
import {File} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {useRouter} from "expo-router";
import {cameraChatPhotoHandoff,MAX_CAMERA_CHAT_PHOTO_BYTES} from "../src/native/cameraChatPhotoHandoff";
import {isCameraCacheFile} from "../src/native/cameraCapture";
import {hoopChatAttachmentsEnabled} from "../src/native/hoopChatAttachments";
import {Ionicons} from "@expo/vector-icons";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {StatusBar} from "expo-status-bar";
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
  const insets=useSafeAreaInsets(),router=useRouter();
  const floatingButton={width:44,height:44,borderRadius:22,backgroundColor:"rgba(12,12,14,.82)",alignItems:"center",justifyContent:"center"} as const;
  async function share(current:Photo){
    // The composer passes its reviewed edit, not the source photo. Revalidate
    // before offering the OS share sheet; never select a recipient or auto-post.
    await token();
    if(!await Sharing.isAvailableAsync())throw Error(cameraEditorText(language,"captureRetry"));
    await token();
    await Sharing.shareAsync(current.uri,{mimeType:"image/jpeg",UTI:"public.jpeg"});
  }
  async function sendToChat(current:Photo,isCurrent:()=>boolean){
    if(!hoopChatAttachmentsEnabled||!isCurrent()||!isCameraCacheFile(current.uri)
      ||current.type!=="image/jpeg"||!Number.isSafeInteger(current.size)||current.size<4
      ||current.size>MAX_CAMERA_CHAT_PHOTO_BYTES)
      throw Error(ft("This photo can’t be attached to HoopChat."));
    const bearer=await token();
    if(!isCurrent())return;
    const file=new File(current.uri);
    if(file.size!==current.size)throw Error(ft("This photo can’t be attached to HoopChat."));
    const bytes=await file.arrayBuffer();
    if(!isCurrent()||await token()!==bearer||!isCurrent())return;
    const ticket=randomUUID();
    if(bytes.byteLength!==current.size||!cameraChatPhotoHandoff.stage(owner,ticket,bytes))
      throw Error(ft("This photo can’t be attached to HoopChat."));
    try{router.push({pathname:"/messages",params:{cameraPhoto:ticket}});}
    catch(error){cameraChatPhotoHandoff.clear(ticket,owner);throw error;}
  }
  return <KeyboardAvoidingView testID="hoopcam-private-photo-review" behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,backgroundColor:"#090909"}}>
    <StatusBar style="light"/>
    {!suspended?<View pointerEvents="box-none" style={{position:"absolute",top:insets.top+4,left:8,right:8,zIndex:1,gap:4}}>
      <View pointerEvents="box-none" style={{flexDirection:"row",alignItems:"center",gap:6}}>
        <Pressable accessibilityRole="button" accessibilityLabel={ft("Cancel")} disabled={busy||openingCamera} onPress={()=>Alert.alert(hoopCamStudioText(language,"discardTitle"),hoopCamStudioText(language,"discardBody"),[{text:hoopCamStudioText(language,"keepEditing"),style:"cancel"},{text:hoopCamStudioText(language,"discard"),style:"destructive",onPress:onExit}])} style={floatingButton}><Ionicons name="close" size={23} color="#fff"/></Pressable>
        <View pointerEvents="none" style={{flex:1}}/>
        <Pressable accessibilityRole="button" accessibilityLabel={cameraEditorText(language,"takePhoto")} disabled={busy||openingCamera} onPress={onRetake} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="camera-outline" size={23} color="#FFF"/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={messagingCopy(language).photos} disabled={busy||openingCamera} onPress={onChoosePhoto} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="images-outline" size={23} color="#FFF"/></Pressable>
      </View>
      {cameraError?<Text accessibilityRole="alert" style={{color:"#FFF",backgroundColor:"#19191B",padding:8,borderRadius:8}}>{cameraError}</Text>:null}
    </View>:null}
    <View style={{flex:1}} pointerEvents={openingCamera?"none":"auto"} accessibilityElementsHidden={openingCamera} importantForAccessibility={openingCamera?"no-hide-descendants":"auto"}><MediaPostComposer key={owner+":"+photo.uri} enabled={!suspended} libraryOnly cameraPhoto={photo} cameraPhotoSuspended={suspended} cameraPhotoPreferStory={preferStory} caption={caption} userId={owner} token={token}
      cameraPhotoSaveDraft={onSaveDraft} cameraPhotoCanPublish={canPublish} cameraPhotoShare={share} cameraPhotoSend={hoopChatAttachmentsEnabled&&Platform.OS!=="web"?sendToChat:undefined} cameraPhotoCaptionControl={canPublish?<TextInput accessibilityLabel={ft("Create a post")} editable={!busy&&!openingCamera} value={caption} onChangeText={onCaption} maxLength={2000} multiline placeholder={ft("What’s on your mind?")} placeholderTextColor={theme.muted} style={{minHeight:44,maxHeight:96,color:theme.foreground,backgroundColor:theme.input,borderRadius:12,padding:10}}/>:null} onBusyChange={setBusy} onPublished={onPublished} onRefresh={()=>{}}/></View>
  </KeyboardAvoidingView>;
}
