import { Redirect, useLocalSearchParams } from "expo-router";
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
    : <Redirect href={requested?{pathname:"/feed",params:{post:requested}}:"/feed"} />;
}
