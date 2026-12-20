import {Ionicons} from "@expo/vector-icons";
import {Pressable,StyleSheet,View,Text,useWindowDimensions} from "react-native";
import {useRouter} from "expo-router";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useProfileFeed} from "../../../lib/social/use-profile-feed";
import {FeedMedia} from "./FeedMedia";
import {useHaptics} from "../src/native/haptics";
import {feedInteractionText} from "../../../lib/mobile-copy/feed-interaction-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {ContentLoadingPlaceholder} from "./ContentLoadingPlaceholder";
import {BrandHeading} from "./BrandHeading";
import {Button} from "../src/primitives";
import {withProfilePinsFirst} from "../../../lib/hoopfeed/profile-pins";

export function NativeProfilePosts({viewerId,profileId,active=true}:{viewerId:string;profileId:string;active?:boolean}) {
  const theme=useEntryTheme(),router=useRouter(),haptic=useHaptics();
  const {width,fontScale}=useWindowDimensions(),{language}=useNativeLanguage();
  const ft=(value:string)=>nativeFeatureText(language,value);
  const grid=width/fontScale>=350;
  const feed=useProfileFeed(supabase,viewerId,profileId,active);
  return <View style={{gap:10,paddingVertical:8}}>
    <View style={{flexDirection:grid?"row":"column",alignItems:grid?"center":"stretch",justifyContent:"space-between",gap:8}}>
      <BrandHeading accessibilityRole="header" size="section" style={{flexShrink:1,minWidth:0}}>{feedInteractionText(language,"posts")}</BrandHeading>
      {viewerId===profileId?<Pressable accessibilityRole="link" onPress={()=>router.push({pathname:"/feed",params:{compose:"1"}})} style={{minHeight:44,minWidth:0,maxWidth:"100%",alignSelf:grid?"auto":"flex-start",justifyContent:"center"}}><View style={{flexDirection:"row",alignItems:"center",gap:4,paddingHorizontal:10,minHeight:44,borderRadius:theme.radius.control,backgroundColor:theme.accentSurface}}><Ionicons accessible={false} name="add" color={theme.accentText} size={18}/><Text style={{color:theme.accentText,fontWeight:"700",flexShrink:1}}>{ft("Create post")}</Text></View></Pressable>:null}
    </View>
    {feed.loading?<ContentLoadingPlaceholder variant="feed" label={ft("Loading posts…")}/>:feed.failed?<Button secondary onPress={feed.retry}>{ft("Retry posts")}</Button>:<>
      {!feed.posts.length?<Text style={{color:theme.muted}}>{ft("No visible posts on this page.")}</Text>:null}
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {withProfilePinsFirst(feed.posts).map(post=>{
        const photo=post.image_urls?.[0]||post.image_url;
        const caption=post.body?.trim()|| (photo?"Photo":post.video_url?"Video":"HoopFeed post");
        return <View key={post.id} style={{flexBasis:grid?"48%":"100%",flexGrow:1,maxWidth:grid?"50%":"100%",minWidth:0,borderRadius:theme.radius.card,borderCurve:"continuous",overflow:"hidden",backgroundColor:theme.surface,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
          {photo?<FeedMedia userId={viewerId} postId={post.id} reference={photo} enabled={active}/>:null}
          <Pressable accessibilityRole="link" accessibilityLabel={"Open post: "+caption} onPress={()=>{haptic("tab");router.push({pathname:"/feed",params:{post:post.id,focus:"1"}});}} style={({pressed})=>({opacity:pressed?.72:1,padding:12,minHeight:photo?52:112,gap:8,justifyContent:"space-between"})}>
            {!photo?<Ionicons name={post.video_url?"play-circle-outline":"chatbubble-outline"} size={24} color={theme.accentText}/>:null}
            {post.is_pinned===true?<Text style={{color:theme.accentText,fontSize:12,fontWeight:"700"}}>{ft("Pinned")}</Text>:null}
            <Text numberOfLines={3} style={{color:theme.foreground,fontWeight:"600"}}>{caption}</Text>
            <View style={{flexDirection:"row",alignItems:"center",gap:5}}><Text style={{color:theme.accentText,fontSize:12,fontWeight:"700",flexShrink:1}}>{ft("Open post")}</Text><Ionicons accessible={false} name="chevron-forward" color={theme.accentText} size={13}/></View>
          </Pressable>
        </View>;
      })}
      </View>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{feed.isOlder?<Button secondary onPress={feed.latest}>{ft("Latest posts")}</Button>:null}{feed.hasNext?<Button secondary onPress={feed.older}>{ft("Older posts")}</Button>:null}</View>
    </>}
  </View>;
}
