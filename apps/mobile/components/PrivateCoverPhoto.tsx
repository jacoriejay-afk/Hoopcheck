import {useEffect,useRef,useState} from "react";
import {Image,StyleSheet,Text,View} from "react-native";
import {fetch as expoFetch} from "expo/fetch";
import {ownCoverPhoto} from "../../../lib/auth/profile-cover-photo";
import {supabase} from "../src/lib/supabase";
import {chooseCoverPhoto,expoPhotoBody,type Photo} from "../src/native/mediaSelection";
import {useEntryTheme} from "../src/theme";
import {Button} from "../src/primitives";
import {useActiveScreen} from "../src/native/useActiveScreen";

const enabled=process.env.EXPO_PUBLIC_HOOPCHECK_PRIVATE_COVERS_ENABLED==="true";
export function PrivateCoverPhoto({owner,edit=false,disabled=false,onDraft,onBusy,onSaved}:{owner:string;edit?:boolean;disabled?:boolean;onDraft?:(draft:boolean)=>void;onBusy?:(busy:boolean)=>void;onSaved?:()=>void}){
  const t=useEntryTheme(),active=useActiveScreen();
  const [saved,setSaved]=useState<{owner:string;uri:string|null}|null>(null),[draft,setDraft]=useState<Photo|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const generation=useRef(0),working=useRef(false);
  const change=(operation:"read"|"save"|"remove",blob?:Blob)=>ownCoverPhoto(supabase,owner,process.env.EXPO_PUBLIC_SUPABASE_URL||"",process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"",operation,blob,(url,init)=>expoFetch(url,{...init,credentials:"omit"}));
  useEffect(()=>{const gen=++generation.current;setSaved(null);setDraft(null);setBusy(false);setMessage("");working.current=false;
    if(enabled&&owner&&active)void change("read").then(uri=>{if(gen===generation.current)setSaved({owner,uri});}).catch(()=>{if(gen===generation.current&&edit)setMessage("Cover photo unavailable. Colors remain available.");});
    return()=>{generation.current++;};
  },[owner,active,edit]);
  useEffect(()=>{onDraft?.(Boolean(draft));},[draft,onDraft]);
  useEffect(()=>{onBusy?.(busy);},[busy,onBusy]);
  async function run(kind:"choose"|"save"|"remove"){
    if(working.current||!active||!owner||disabled)return;working.current=true;setBusy(true);setMessage("");const gen=generation.current;
    try{if(kind==="choose"){const photo=await chooseCoverPhoto();if(gen===generation.current&&photo)setDraft(photo);}
      else{const body=kind==="save"&&draft?await expoPhotoBody(draft):undefined;if(gen!==generation.current)return;
      const uri=await change(kind,body);if(gen===generation.current){setSaved({owner,uri});setDraft(null);onSaved?.();setMessage(kind==="save"?"Cover photo saved.":"Cover photo removed.");}}
    }catch(error){if(gen===generation.current)setMessage(error instanceof Error?error.message:"Cover photo unavailable.");}
    finally{if(gen===generation.current){working.current=false;setBusy(false);}}
  }
  if(!enabled||!active||!owner)return null;
  const uri=saved?.owner===owner?saved.uri:null;
  if(!edit)return uri?<Image accessible={false} source={{uri}} resizeMode="cover" style={[StyleSheet.absoluteFill,{width:"100%",height:"100%",borderRadius:t.radius.card}]}/>:null;
  return <View style={{gap:8}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Cover photo (optional)</Text><Text style={{color:t.muted}}>Private to your member account. Remove it to return to your cover color.</Text>{draft||uri?<Image accessibilityLabel="Cover photo preview" source={{uri:draft?.uri||uri||""}} resizeMode="cover" style={{width:"100%",aspectRatio:3,borderRadius:t.radius.card}}/>:null}<Button secondary disabled={busy||disabled} onPress={()=>void run("choose")}>Choose or crop cover photo</Button>{draft?<><Button disabled={busy||disabled} onPress={()=>void run("save")}>Apply cover photo</Button><Button secondary disabled={busy||disabled} onPress={()=>setDraft(null)}>Discard selected photo</Button></>:null}{uri?<Button secondary disabled={busy||disabled} onPress={()=>void run("remove")}>Remove cover photo</Button>:null}{message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}</View>;
}
