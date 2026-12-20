import {useEffect,useState} from "react";
import {View} from "react-native";
import {AppText as Text} from "./AppText";
import {BrandHeading} from "./BrandHeading";
import {ProfileAvatar} from "./ProfileAvatar";
import {PublicPremiumProfileBadge} from "./PremiumProfileBadges";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core";
import {supabase} from "../src/lib/supabase";
import {readWithDeadline} from "../src/native/readDeadline";
import {verifiedSocialCount} from "../src/native/socialProfileStats";
import {studioOrange} from "../src/native/creatorStudioPhaseOne";
import {useEntryTheme} from "../src/theme";

type StudioIdentity = {owner: string; avatar: string|null; handle: string|null; followers: number|null};
export function CreatorStudioIdentity({owner,name,role,tier,paid,active,compact}:{
  owner:string;name:string;role:string;tier:string;paid:boolean;active:boolean;compact:boolean;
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
        const [identity,followers]=await Promise.allSettled([
          supabase.from("profiles").select("id,username,avatar_url,avatar_moderation_status").eq("id",owner)
            .setHeader("Authorization",auth).abortSignal(controller.signal).maybeSingle(),
          role==="player"?supabase.rpc("get_follow_count",{p_target_type:"player",p_target_id:owner})
            .setHeader("Authorization",auth).abortSignal(controller.signal):Promise.resolve(null),
        ]);
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(controller.signal.aborted||after.error||after.data.session?.user.id!==owner||!sameAuthSessionToken(token,after.data.session.access_token))return;
        const profile=identity.status==="fulfilled"&&!identity.value.error&&identity.value.data?.id===owner?identity.value.data:null;
        setState({owner,handle:typeof profile?.username==="string"&&/^[a-z0-9_]{3,20}$/i.test(profile.username)?profile.username:null,
          avatar:profile?.avatar_moderation_status==="approved"&&typeof profile.avatar_url==="string"?profile.avatar_url:null,
          followers:followers.status==="fulfilled"&&followers.value&&!followers.value.error?verifiedSocialCount(followers.value.data):null});
      }catch{
        if(!controller.signal.aborted)setState(null);
      }finally{clearTimeout(deadline);}
    })();
    return()=>{controller.abort();clearTimeout(deadline);subscription.unsubscribe();};
  },[owner,role,active,revision]);
  const identity=active&&state?.owner===owner?state:null;
  const ink=theme.dark?"#FFFFFF":"#111111", background=theme.dark?"#111111":"#FFFFFF";
  return <View accessibilityLabel="Creator Studio identity" style={{backgroundColor:background,borderBottomWidth:2,borderColor:studioOrange,
    paddingHorizontal:theme.spacing.lg,paddingVertical:compact?theme.spacing.sm:theme.spacing.md,gap:theme.spacing.sm,
    alignItems:compact?"center":"flex-start",flexDirection:compact?"row":"column"}}>
    <ProfileAvatar size={compact?40:64} url={identity?.avatar??null} name={name} identityPending={active&&!identity} />
    <View style={{flexShrink:1,minWidth:0,gap:compact?2:5}}>
      <BrandHeading accessibilityRole="header" size={compact?"section":"hero"} tone={ink} numberOfLines={2}>{name}</BrandHeading>
      {identity?.handle?<Text style={{...theme.type.ui,color:ink}}>@{identity.handle}</Text>:null}
      <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:theme.spacing.sm}}>
        <Text accessibilityLabel="Current membership" style={{...theme.type.ui,color:ink,fontWeight:"800"}}>{paid&&tier==="premium"?"Premium":paid&&tier==="pro"?"Pro":"Free"}</Text>
        {paid&&tier==="premium"?<PublicPremiumProfileBadge viewer={owner} profileId={owner} active={active}/>:null}
      </View>
      {identity&&identity.followers!==null?<View accessibilityLabel={identity.followers+" followers"} style={{alignItems:"flex-start",gap:3}}>
        <BrandHeading size={compact?"section":"page"} tone={ink}>{identity.followers.toLocaleString()}</BrandHeading>
        <Text style={{...theme.type.ui,color:ink}}>Followers</Text>
      </View>:null}
    </View>
  </View>;
}
