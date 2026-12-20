import {useEffect,useState} from "react";
import {Pressable,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {SafeAreaView} from "react-native-safe-area-context";
import {AppText as Text} from "./AppText";
import {BrandHeading} from "./BrandHeading";
import {ProfileAvatar} from "./ProfileAvatar";
import {MembershipTierPill} from "./MembershipTierPill";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core";
import {supabase} from "../src/lib/supabase";
import {readWithDeadline} from "../src/native/readDeadline";
import {useEntryTheme} from "../src/theme";

type StudioIdentity = {owner:string;avatar:string|null};
export function CreatorStudioIdentity({owner,name,tier,paid,active,section,onBack}:{
  owner:string;name:string;tier:string;paid:boolean;active:boolean;section:"studio"|"reels";onBack:()=>void;
}) {
  const theme=useEntryTheme();
  const [state,setState]=useState<StudioIdentity|null>(null);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),10000);
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="INITIAL_SESSION")return;
      if(event==="SIGNED_OUT"||session?.user.id!==owner||event==="USER_UPDATED"||event==="TOKEN_REFRESHED"){
        controller.abort();setState(null);
        if(session?.user.id===owner)setRevision(value=>value+1);
      }
    });
    void (async()=>{
      try{
        const before=await readWithDeadline(()=>supabase.auth.getSession()), session=before.data.session;
        if(before.error||session?.user.id!==owner||!session.access_token||controller.signal.aborted)return;
        const token=session.access_token;
        const auth="Bearer "+token;
        const profile=await supabase.from("profiles").select("id,avatar_url,avatar_moderation_status").eq("id",owner)
          .setHeader("Authorization",auth).abortSignal(controller.signal).maybeSingle();
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(controller.signal.aborted||after.error||after.data.session?.user.id!==owner||!sameAuthSessionToken(token,after.data.session.access_token))return;
        if(profile.error||profile.data?.id!==owner){
          console.warn("Creator Studio could not read the verified profile photo.");
          setState({owner,avatar:null});
          return;
        }
        setState({owner,avatar:profile.data.avatar_moderation_status==="approved"&&typeof profile.data.avatar_url==="string"?profile.data.avatar_url:null});
      }catch{
        if(!controller.signal.aborted){
          console.warn("Creator Studio profile photo request did not complete.");
          setState({owner,avatar:null});
        }
      }finally{clearTimeout(deadline);}
    })();
    return()=>{controller.abort();clearTimeout(deadline);subscription.unsubscribe();};
  },[owner,active,revision]);
  const identity=active&&state?.owner===owner?state:null;
  return <SafeAreaView edges={["top","left","right"]} style={{backgroundColor:theme.background,borderBottomWidth:2,borderBottomColor:theme.accent}}>
    <View accessibilityLabel="Creator Studio workspace" style={{backgroundColor:theme.background,paddingHorizontal:theme.spacing.lg,paddingVertical:theme.spacing.xs,gap:theme.spacing.sm,alignItems:"center",flexDirection:"row"}}>
      <Pressable accessibilityRole="button" accessibilityLabel={section==="reels"?"Back to Creator Studio":"Go back"} onPress={onBack} style={({pressed})=>({width:44,minHeight:44,alignItems:"center",justifyContent:"center",borderRadius:theme.radius.control,backgroundColor:pressed?theme.surface:theme.background})}>
        <Ionicons name="chevron-back" size={22} color={theme.foreground}/>
      </Pressable>
      <ProfileAvatar size={36} url={identity?.avatar??null} name={name}/>
      <View style={{flex:1,minWidth:0}}>
        <Text accessibilityRole="header" numberOfLines={1} style={{...theme.type.caption,color:theme.muted}}>{section==="reels"?"Reels workspace":"Creator Studio"}</Text>
        <BrandHeading size="section" tone={theme.foreground} numberOfLines={1}>{name}</BrandHeading>
      </View>
      <MembershipTierPill tier={tier} paid={paid}/>
    </View>
  </SafeAreaView>;
}
