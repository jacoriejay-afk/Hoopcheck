import {useState} from "react";
import {Image,ScrollView,Text,TextInput,View} from "react-native";
import * as Sharing from "expo-sharing";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {cameraEditorText} from "../../../lib/mobile-copy/camera-editor-copy";
import type {Photo} from "../src/native/mediaTypes";
import {MediaPostComposer} from "./MediaPostComposer";
import {BrandHeading} from "./BrandHeading";

export function HoopCamPhotoStudio({photo,owner,canPublish,token,onRetake,onExit,onPublished}:{
  photo:Photo;owner:string;canPublish:boolean;token:()=>Promise<string>;onRetake:()=>void;onExit:()=>void;onPublished:()=>void;
}){
  const theme=useEntryTheme(),{language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const [caption,setCaption]=useState(""),[saving,setSaving]=useState(false),[posting,setPosting]=useState(false),[message,setMessage]=useState("");
  const photoLabel=cameraEditorText(language,"photo");
  async function share(){
    if(saving||posting)return;
    setMessage("");setSaving(true);
    try{
      // Revalidate the caller before offering an OS share sheet. The app
      // neither chooses a recipient nor uploads the original.
      await token();
      if(!await Sharing.isAvailableAsync())throw Error(ft("Try again"));
      await token();
      await Sharing.shareAsync(photo.uri,{mimeType:"image/jpeg",UTI:"public.jpeg"});
    }catch{setMessage(cameraEditorText(language,"captureRetry"));}
    finally{setSaving(false);}
  }
  return <ScrollView testID="hoopcam-private-photo-review" keyboardShouldPersistTaps="handled" style={{backgroundColor:theme.background}} contentContainerStyle={{padding:16,gap:12,paddingBottom:30}}>
    <BrandHeading accessibilityRole="header">{photoLabel}</BrandHeading>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      <Button secondary disabled={posting||saving} onPress={onRetake}>{cameraEditorText(language,"takePhoto")}</Button>
      <Button secondary disabled={posting||saving} onPress={()=>void share()}>{ft("Share")}</Button>
      <Button secondary disabled={posting||saving} onPress={onExit}>{ft("Cancel")}</Button>
    </View>
    {message?<Text accessibilityRole="alert" style={{color:theme.accentText}}>{message}</Text>:null}
    {canPublish?<View style={{gap:7}}>
      <TextInput accessibilityLabel={ft("Create a post")} editable={!posting} value={caption} onChangeText={setCaption} maxLength={2000} multiline placeholder={ft("What’s on your mind?")} placeholderTextColor={theme.muted} style={{minHeight:60,color:theme.foreground,backgroundColor:theme.input,borderRadius:12,padding:12}}/>
      <MediaPostComposer key={owner+":"+photo.uri} enabled={!saving} libraryOnly cameraPhoto={photo} caption={caption} userId={owner} token={token} onBusyChange={setPosting} onPublished={onPublished} onRefresh={()=>{}}/>
    </View>:<Image alt={photoLabel} accessibilityLabel={photoLabel} source={{uri:photo.uri}} resizeMode="contain" style={{width:"100%",height:340,borderRadius:16,backgroundColor:theme.surface}}/>}
  </ScrollView>;
}
