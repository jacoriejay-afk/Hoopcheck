import { Redirect, useLocalSearchParams } from "expo-router";
import { requestedReelId } from "../../../lib/hoopreels/share-link";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { FeedScreen } from "./feed";
export default function ReelsScreen() {
  const {post}=useLocalSearchParams<{post?:string|string[]}>();
  const requested=requestedReelId(Array.isArray(post)?post:post?[post]:[]);
  return nativeCuratedReelsEnabled
    ? <FeedScreen key={requested??"catalog"} initialReels requestedReel={requested} />
    : <Redirect href={requested?{pathname:"/feed",params:{post:requested}}:"/feed"} />;
}
