import {Ionicons} from "@expo/vector-icons";
import {Pressable,View,Text,useWindowDimensions} from "react-native";
import {useRouter} from "expo-router";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useProfileFeed} from "../../../lib/use-profile-feed";
import {FeedMedia} from "./FeedMedia";
import {useHaptics} from "../src/native/haptics";
import {feedInteractionText} from "../../../lib/mobile-copy/feed-interaction-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {Button} from "../src/primitives";

export function NativeProfilePosts({viewerId,profileId}:{viewerId:string;profileId:string}) {
  const theme=useEntryTheme(),router=useRouter(),haptic=useHaptics();
  const {width,fontScale}=useWindowDimensions(),{language}=useNativeLanguage();
  const ft=(value:string)=>nativeFeatureText(language,value);
  const grid=width/fontScale>=350;
  const feed=useProfileFeed(supabase,viewerId,profileId);
  return <View style={{gap:10,paddingVertical:8}}>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
      <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{feedInteractionText(language,"posts")}</Text>
      {viewerId===profileId?<Pressable accessibilityRole="link" onPress={()=>router.push({pathname:"/feed",params:{compose:"1"}})} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{ft("Create post")}</Text></Pressable>:null}
    </View>
    {feed.loading?<Text style={{color:theme.muted}}>{ft("Loading posts…")}</Text>:feed.failed?<Button secondary onPress={feed.retry}>{ft("Retry posts")}</Button>:<>
      {!feed.posts.length?<Text style={{color:theme.muted}}>{ft("No visible posts on this page.")}</Text>:null}
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {feed.posts.map(post=>{
        const photo=post.image_urls?.[0]||post.image_url;
        const caption=post.body?.trim()|| (photo?"Photo":post.video_url?"Video":"HoopFeed post");
        return <View key={post.id} style={{flexBasis:grid?"48%":"100%",flexGrow:1,minWidth:0,borderRadius:12,overflow:"hidden",backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border}}>
          {photo?<FeedMedia userId={viewerId} postId={post.id} reference={photo} enabled/>:null}
          <Pressable accessibilityRole="link" accessibilityLabel={"Open post: "+caption} onPress={()=>{haptic("tab");router.push({pathname:"/feed",params:{post:post.id,focus:"1"}});}} style={({pressed})=>({opacity:pressed?.72:1,padding:12,minHeight:photo?52:112,gap:8,justifyContent:"space-between"})}>
            {!photo?<Ionicons name={post.video_url?"play-circle-outline":"chatbubble-outline"} size={24} color={theme.accentText}/>:null}
            <Text numberOfLines={3} style={{color:theme.foreground,fontWeight:"600"}}>{caption}</Text>
            <Text style={{color:theme.accentText,fontSize:12,fontWeight:"700"}}>{ft("Open post")}</Text>
          </Pressable>
        </View>;
      })}
      </View>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{feed.isOlder?<Button secondary onPress={feed.latest}>{ft("Latest posts")}</Button>:null}{feed.hasNext?<Button secondary onPress={feed.older}>{ft("Older posts")}</Button>:null}</View>
    </>}
  </View>;
}
