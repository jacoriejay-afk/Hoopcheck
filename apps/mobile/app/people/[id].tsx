import {Image} from "expo-image";
import {useEffect,useState} from "react";
import {Stack,useLocalSearchParams,useRouter} from "expo-router";
import {ScrollView,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {AppText as Text} from "../../components/AppText";
import {BrandHeading} from "../../components/BrandHeading";
import {NativeFollowRequestAction} from "../../components/NativeFollowRequestAction";
import {Button} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {supabase} from "../../src/lib/supabase";
import {nativeEnvironment} from "../../src/lib/runtimeEnvironment";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {useNetwork} from "../../src/native/network";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {formatNativeNumber} from "../../src/native/languageFormat";
import {nativeFollowPrivacyEnabled} from "../../src/native/followPrivacyClient";
import {nativeDirection} from "../../src/native/languageCopy";
import {peopleText} from "../../../../lib/mobile-copy/people-copy";
import {followPrivacyText} from "../../../../lib/mobile-copy/follow-privacy-copy";
import {personLabel} from "../../../../lib/social/people-contract";
import {usePersonCard} from "../../../../lib/social/use-people";
import {RouteErrorBoundary} from "../../components/RouteErrorBoundary";
export default function SocialPersonScreen(){
 const {id:routeId}=useLocalSearchParams<{id:string}>(),id=typeof routeId==="string"?routeId:"";
 const {account}=useNativeAccount(),owner=account?.user.id,theme=useEntryTheme(),router=useRouter(),{language}=useNativeLanguage(),{offline}=useNetwork();
 const active=useActiveScreen(),enabled=process.env.EXPO_PUBLIC_HOOPCHECK_PEOPLE_DISCOVERY_ENABLED==="true";
 const {result,loading,refresh}=usePersonCard(supabase,owner,id,enabled&&active&&!offline,nativeEnvironment().supabaseUrl);
 const label=peopleText(language,"profile"),card=result?.status==="ok"?result:null;
 const [followBusy,setFollowBusy]=useState(false);
 useEffect(()=>setFollowBusy(false),[owner,id]);
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:theme.background,direction:nativeDirection(language)}}>
  <Stack.Screen options={{title:label}}/>
  <ScrollView contentContainerStyle={{padding:theme.spacing.lg,gap:12,alignSelf:"center",width:"100%",maxWidth:700}}>
   {loading?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{followPrivacyText(language,"loading")}</Text>:!card?<View style={{gap:12}}><Text accessibilityRole="alert" style={{color:theme.muted}}>{followPrivacyText(language,"unavailable")}</Text>{enabled&&owner&&!offline?<Button secondary onPress={refresh}>{followPrivacyText(language,"retry")}</Button>:null}</View>:
   <View style={{gap:12,padding:theme.spacing.lg,borderWidth:1,borderColor:theme.border,borderRadius:16,backgroundColor:theme.surface}}>
    <View style={{flexDirection:"row",alignItems:"center",gap:12}}>
     {card.person.avatar?<Image source={{uri:card.person.avatar}} cachePolicy="none" contentFit="cover" transition={0} style={{width:72,height:72,borderRadius:36}} accessible={false}/>:null}
     <View style={{flex:1,minWidth:0,gap:4}}>
      <BrandHeading accessibilityRole="header" size="page" numberOfLines={2}>{personLabel(card.person)}</BrandHeading>
      {card.person.username&&card.person.name?<Text style={{color:theme.muted}}>@{card.person.username}</Text>:null}
      <Text style={{color:theme.foreground}}>{peopleText(language,card.person.role)}</Text>
     </View>
    </View>
    <View style={{flexDirection:"row",gap:12,flexWrap:"wrap"}}>
     {card.follow_view?.posts_count!=null?<Text style={{color:theme.muted}}>{formatNativeNumber(language,card.follow_view.posts_count)} {followPrivacyText(language,"posts")}</Text>:null}
     {card.follow_view?.followers_count!=null?<Text style={{color:theme.muted}}>{formatNativeNumber(language,card.follow_view.followers_count)} {followPrivacyText(language,"followers")}</Text>:null}
     {card.follow_view?.following_count!=null?<Text style={{color:theme.muted}}>{formatNativeNumber(language,card.follow_view.following_count)} {followPrivacyText(language,"following")}</Text>:null}
    </View>
    {owner&&owner!==id&&nativeFollowPrivacyEnabled&&card.follow_view?<NativeFollowRequestAction key={owner+":"+id} owner={owner} target={id} receipt={card.follow_view} onInvalidate={()=>setFollowBusy(true)} onRefresh={()=>{setFollowBusy(false);refresh();}}/>:null}
    {card.locked?<Text style={{color:theme.muted}}>{card.mode==="private"&&card.follow_view?.relationship!=="following"?followPrivacyText(language,"lockNote"):peopleText(language,"restricted")}</Text>:null}
    {card.player_directory&&!followBusy?<Button secondary onPress={()=>router.push({pathname:"/players/[id]",params:{id}})}>{peopleText(language,"playerDirectory")}</Button>:null}
   </View>}
  </ScrollView>
 </SafeAreaView>;
}
export {RouteErrorBoundary as ErrorBoundary};
