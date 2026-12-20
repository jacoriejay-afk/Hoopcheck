import {useEffect,useRef,useState} from "react";
import {View,Text} from "react-native";
import {supabase} from "../src/lib/supabase";
import {readAuthorizedPlayer} from "../src/native/playerProfilePrefetch";
import {type PlayerViewer} from "../src/native/playerProfiles";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useHaptics} from "../src/native/haptics";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {offerChatPushAfterFirstValue} from "../src/native/nativeChatPush";

/** Native entry to the existing web follow relationship, never a new follow store. */
export function NativePlayerFollow({viewer,profileId,onChange}:{viewer:PlayerViewer;profileId:string;onChange:()=>void}) {
  const theme=useEntryTheme(),haptic=useHaptics(),{language}=useNativeLanguage();
  const [following,setFollowing]=useState<boolean|null>(null);
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false),[revision,setRevision]=useState(0);
  const generation=useRef(0),lock=useRef(false);
  const scope=JSON.stringify([viewer.id,viewer.accountType,profileId]);
  async function session(){
    const result=await supabase.auth.getSession();
    if(result.error||result.data.session?.user.id!==viewer.id||!result.data.session.access_token)throw Error("Account changed");
    return result.data.session.access_token;
  }
  async function query(token:string,signal:AbortSignal){
    const result=await supabase.from("follow_relationships").select("id")
      .eq("follower_id",viewer.id).eq("target_type","player").eq("target_id",profileId)
      .setHeader("Authorization","Bearer "+token).abortSignal(signal).maybeSingle();
    if(result.error)throw result.error;
    return Boolean(result.data);
  }
  useEffect(()=>{
    const current=++generation.current,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    setFollowing(null);setFailed(false);
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
      if(event!=="INITIAL_SESSION"){generation.current++;controller.abort();setFollowing(null);setRevision(n=>n+1);}
    });
    void (async()=>{
      const token=await session(),value=await query(token,controller.signal);
      if(current!==generation.current||controller.signal.aborted||await session()!==token)return;
      setFollowing(value);
    })().catch(()=>{if(current===generation.current)setFailed(true);}).finally(()=>clearTimeout(timer));
    return ()=>{generation.current++;controller.abort();clearTimeout(timer);subscription.unsubscribe();};
  },[scope,revision]);
  async function toggle(){
    if(lock.current||following===null||viewer.id===profileId)return;
    lock.current=true;setBusy(true);setFailed(false);haptic("tab");
    const current=generation.current,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const token=await session();
      // Reauthorize the exact player and current block status at the write boundary.
      if(!await readAuthorizedPlayer(viewer,profileId)||await session()!==token||generation.current!==current||controller.signal.aborted)throw Error("Profile unavailable");
      const existing=await query(token,controller.signal);
      if(generation.current!==current||controller.signal.aborted||await session()!==token)throw Error("Account changed");
      const result=existing?await supabase.from("follow_relationships").delete().eq("follower_id",viewer.id).eq("target_type","player").eq("target_id",profileId).setHeader("Authorization","Bearer "+token).abortSignal(controller.signal):
        await supabase.from("follow_relationships").insert({follower_id:viewer.id,target_type:"player",target_id:profileId,notify_reviews:true,notify_ratings:true,notify_updates:true}).setHeader("Authorization","Bearer "+token).abortSignal(controller.signal);
      if(result.error)throw result.error;
      const verified=await query(token,controller.signal);
      if(generation.current!==current||controller.signal.aborted||await session()!==token)return;
      setFollowing(verified);onChange();
      if(verified===existing)setFailed(true);
      if(verified&&!existing)offerChatPushAfterFirstValue(viewer.id);
    }catch{if(generation.current===current)setFailed(true);}
    finally{clearTimeout(timer);lock.current=false;setBusy(false);}
  }
  if(following===null&&!failed)return null;
  return <View style={{gap:4}}>
    <Button secondary={following===true} disabled={busy} onPress={()=>following===null?setRevision(n=>n+1):void toggle()}>
      {nativeFeatureText(language,following===null?"Retry":following?"Following":"Follow")}
    </Button>
    {failed?<Text accessibilityRole="alert" style={{color:theme.muted,fontSize:12}}>Follow status could not be confirmed. Try again.</Text>:null}
  </View>;
}
