import { ScrollView } from "react-native";
import { BrandHeading } from "../components/BrandHeading";
import { AppText as Text } from "../components/AppText";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { reelViewerText } from "../../../lib/mobile-copy/reel-viewer-copy";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { reelRouteSelection } from "../../../lib/hoopreels/share-link";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { FeedScreen } from "./feed";
export default function ReelsScreen() {
  const {post}=useLocalSearchParams<{post?:string|string[]}>();
  const selection=reelRouteSelection(Array.isArray(post)?post:post===undefined?[]:[post]);
  if(selection.kind==="invalid") return <Redirect href="/feed" />;
  const requested=selection.kind==="post"?selection.id:null;
  return nativeCuratedReelsEnabled
    ? <FeedScreen key={requested??"catalog"} initialReels requestedReel={requested} />
    : <ReelsUnavailable />;
}

/** Public, status-only pause: never mounts Feed or starts catalog/media reads. */
function ReelsUnavailable(){
  const router=useRouter(),theme=useEntryTheme(),{language}=useNativeLanguage();
  return <ScrollView testID="hoopreels-rollout-hold" style={{flex:1,backgroundColor:theme.background}}
    contentContainerStyle={{flexGrow:1,justifyContent:"center",alignItems:"center",gap:16,padding:24,paddingBottom:112}}>
    <BrandHeading accessibilityRole="header">HoopReels</BrandHeading>
    <Text accessibilityLiveRegion="polite" style={{color:theme.muted,textAlign:"center"}}>HoopReels playback isn’t available in this build yet.</Text>
    <Button secondary onPress={()=>{if(router.canGoBack())router.back();else router.replace("/feed");}}>{router.canGoBack()?"Back":reelViewerText(language,"openFeed")}</Button>
  </ScrollView>;
}
