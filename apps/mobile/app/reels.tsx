import { Redirect } from "expo-router";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { FeedScreen } from "./feed";
export default function ReelsScreen() {
  return nativeCuratedReelsEnabled ? <FeedScreen initialReels /> : <Redirect href="/feed" />;
}
