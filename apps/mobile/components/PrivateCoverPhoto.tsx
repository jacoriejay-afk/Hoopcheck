import { guardNativeRawHttp } from "../src/native/reviewRawEffects";
import {nativeEnvironment} from "../src/lib/runtimeEnvironment";
import {useEffect,useRef,useState} from "react";
import {Image,StyleSheet,Text,View} from "react-native";
import {fetch as expoFetch} from "expo/fetch";
import {ownCoverPhoto} from "../../../lib/auth/profile-cover-photo";
import {supabase} from "../src/lib/supabase";
import {centerCrop,chooseCoverPhotoSource,expoPhotoBody,preparePhoto,type CoverPhotoSource,type CropAnchor} from "../src/native/mediaSelection";
import {discardCameraFile} from "../src/native/cameraCapture";
import {useEntryTheme} from "../src/theme";
import {Button} from "../src/primitives";
import {useActiveScreen} from "../src/native/useActiveScreen";

const enabled=nativeEnvironment().mode==="ordinary"&&process.env.EXPO_PUBLIC_HOOPCHECK_PRIVATE_COVERS_ENABLED==="true";
export function PrivateCoverPhoto({owner,edit=false,visible=true,disabled=false,onDraft,onBusy,onSaved}:{owner:string;edit?:boolean;visible?:boolean;disabled?:boolean;onDraft?:(draft:boolean)=>void;onBusy?:(busy:boolean)=>void;onSaved?:()=>void}){
  const t=useEntryTheme(),active=useActiveScreen();
  const [saved,setSaved]=useState<{owner:string;uri:string|null}|null>(null),[draft,setDraft]=useState<CoverPhotoSource|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const [anchor,setAnchor]=useState<CropAnchor>({x:.5,y:.5}),[previewWidth,setPreviewWidth]=useState(0);
  const generation=useRef(0),working=useRef(false);
  const cropDrag=useRef<{x:number;y:number;anchor:CropAnchor}|null>(null);
  const change=(operation:"read"|"save"|"remove",blob?:Blob)=>ownCoverPhoto(supabase,owner,process.env.EXPO_PUBLIC_SUPABASE_URL||"",process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"",operation,blob,(url,init)=>guardNativeRawHttp(()=>expoFetch(url,{...init,credentials:"omit"})));
  useEffect(()=>{generation.current++;setSaved(previous=>previous?.owner===owner?previous:null);setDraft(null);setBusy(false);setMessage("");working.current=false;
    return()=>{generation.current++;};
  },[owner,edit]);
  // A system photo picker briefly makes the app inactive. Never reset a draft
  // or invalidate the selection just because that native modal is visible.
  useEffect(()=>{if(!enabled||!owner||!active||!visible||working.current)return;
    const gen=generation.current;let live=true;
    void change("read").then(uri=>{if(live&&gen===generation.current&&!working.current)setSaved({owner,uri});}).catch(()=>{if(live&&gen===generation.current&&!working.current&&edit)setMessage("Cover photo unavailable. Colors remain available.");});
    return()=>{live=false;};
  },[owner,active,edit,visible]);
  useEffect(()=>{const {data}=supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||session?.user.id!==owner){generation.current++;working.current=false;setSaved(null);setDraft(null);setBusy(false);}});return()=>data.subscription.unsubscribe();},[owner]);
  useEffect(()=>{onDraft?.(Boolean(draft));},[draft,onDraft]);
  useEffect(()=>{onBusy?.(busy);},[busy,onBusy]);
  async function run(kind:"choose"|"save"|"remove"){
    if(working.current||!active||!owner||disabled)return;working.current=true;setBusy(true);setMessage("");const gen=generation.current;
    let temporary:string|undefined;
    try{if(kind==="choose"){const photo=await chooseCoverPhotoSource();const session=await supabase.auth.getSession();if(!session.error&&session.data.session?.user.id===owner&&gen===generation.current&&photo){setAnchor({x:.5,y:.5});setDraft(photo);}}
      else{
        if(kind==="save"&&!draft)return;
        const cropped=kind==="save"&&draft?await preparePhoto(draft,false,false,"cover",anchor):undefined;
        if(cropped&&cropped.uri!==draft?.uri)temporary=cropped.uri;
        if(gen!==generation.current)return;
        const body=cropped?await expoPhotoBody(cropped):undefined;if(gen!==generation.current)return;
      const uri=await change(kind,body);if(gen===generation.current){setSaved({owner,uri});setDraft(null);onSaved?.();setMessage(kind==="save"?"Cover photo saved.":"Cover photo removed.");}}
    }catch(error){if(gen===generation.current)setMessage(error instanceof Error?error.message:"Cover photo unavailable.");}
    finally{if(temporary)discardCameraFile(temporary);if(gen===generation.current){working.current=false;setBusy(false);}}
  }
  if(!enabled||!owner||(!active&&edit))return null;
  const uri=saved?.owner===owner?saved.uri:null;
  if(!edit)return uri?<Image accessible={false} source={{uri}} resizeMode="cover" style={StyleSheet.absoluteFill}/>:null;
  const crop=draft?centerCrop(draft.width,draft.height,"cover",anchor):null;
  const scale=crop?previewWidth/crop.width:0;
  const reposition=(axis:"x"|"y",delta:number)=>setAnchor(previous=>({...previous,[axis]:Math.max(0,Math.min(1,previous[axis]+delta))}));
  return <View style={{gap:8}}>
    <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Cover photo</Text>
    <Text style={{color:t.muted}}>Private cover · drag to position your photo.</Text>
    {draft&&crop?<View accessibilityLabel="Drag to position cover photo" onLayout={event=>setPreviewWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={()=>!busy&&!disabled&&scale>0}
      onResponderGrant={event=>{cropDrag.current={x:event.nativeEvent.pageX,y:event.nativeEvent.pageY,anchor};}}
      onResponderMove={event=>{const start=cropDrag.current;if(!start||!crop||!draft||scale<=0)return;const clamp=(v:number)=>Math.max(0,Math.min(1,v));setAnchor({x:draft.width>crop.width?clamp(start.anchor.x-(event.nativeEvent.pageX-start.x)/(scale*(draft.width-crop.width))):start.anchor.x,y:draft.height>crop.height?clamp(start.anchor.y-(event.nativeEvent.pageY-start.y)/(scale*(draft.height-crop.height))):start.anchor.y});}}
      onResponderRelease={()=>{cropDrag.current=null;}} onResponderTerminate={()=>{cropDrag.current=null;}}
      style={{width:"100%",aspectRatio:3,borderRadius:t.radius.card,overflow:"hidden",direction:"ltr",backgroundColor:t.surface}}>
      {scale>0?<Image accessibilityLabel="Cover photo preview" source={{uri:draft.uri}} resizeMode="contain"
        style={{position:"absolute",left:-crop.originX*scale,top:-crop.originY*scale,width:draft.width*scale,height:draft.height*scale}}/>:null}
    </View>:uri?<Image accessibilityLabel="Cover photo preview" source={{uri}} resizeMode="cover" style={{width:"100%",aspectRatio:3,borderRadius:t.radius.card}}/>:null}
    {draft&&crop?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {draft.width>crop.width?<><Button secondary disabled={busy||disabled||anchor.x<=0} onPress={()=>reposition("x",-.25)}>Crop left</Button><Button secondary disabled={busy||disabled||anchor.x>=1} onPress={()=>reposition("x",.25)}>Crop right</Button></>:null}
      {draft.height>crop.height?<><Button secondary disabled={busy||disabled||anchor.y<=0} onPress={()=>reposition("y",-.25)}>Crop higher</Button><Button secondary disabled={busy||disabled||anchor.y>=1} onPress={()=>reposition("y",.25)}>Crop lower</Button></>:null}
    </View>:null}
    <Button secondary disabled={busy||disabled} onPress={()=>void run("choose")}>{uri?"Change photo":"Choose photo"}</Button>
    {draft?<><Button disabled={busy||disabled} onPress={()=>void run("save")}>Apply photo</Button><Button secondary disabled={busy||disabled} onPress={()=>setDraft(null)}>Cancel selection</Button></>:null}
    {uri?<Button secondary disabled={busy||disabled} onPress={()=>void run("remove")}>Remove cover photo</Button>:null}
    {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
  </View>;
}
