import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { FeedMedia } from "./FeedMedia";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { nativeDirection } from "../src/native/languageCopy";
import { formatNativeNumber } from "../src/native/languageFormat";
import { feedPhotoStep, stepFeedPhoto } from "../src/native/feedPhotoCarousel";

export function FeedPhotoCarousel({ userId, postId, photos, enabled }: {
  userId: string;
  postId: string;
  photos: readonly string[];
  enabled: boolean;
}) {
  const [index, setIndex] = useState(0);
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const rtl = nativeDirection(language) === "rtl";
  const page = useCallback((step: number) => {
    if (enabled) setIndex(current => stepFeedPhoto(current, step, photos.length));
  }, [enabled, photos.length]);
  // Let the parent feed retain vertical scrolling and normal photo taps.
  const swipe = useMemo(() => Gesture.Pan().enabled(enabled)
    .activeOffsetX([-18, 18]).failOffsetY([-12, 12]).maxPointers(1).runOnJS(true)
    .onEnd(({ translationX, translationY }, success) => {
      if (success) page(feedPhotoStep(translationX, translationY, rtl));
    }), [enabled, page, rtl]);
  const reference = photos[index];
  if (!reference) return null;

  const position = formatNativeNumber(language, index + 1) + " / " + formatNativeNumber(language, photos.length);
  const control = { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" } as const;
  return <View testID="feed-photo-carousel">
    <GestureDetector gesture={swipe}>
      <View collapsable={false}>
        <FeedMedia key={reference} userId={userId} postId={postId} reference={reference} enabled={enabled} immersive />
      </View>
    </GestureDetector>
    <View style={{ direction: rtl ? "rtl" : "ltr", flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={nativeFeatureText(language, "Previous photo")}
        disabled={!enabled || index === 0} onPress={() => page(-1)} style={control}>
        <Ionicons accessible={false} name={rtl ? "chevron-forward" : "chevron-back"} size={18} color={enabled && index > 0 ? theme.accentText : theme.muted} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={{ color: theme.muted, textAlign: "center", minWidth: 44 }}>{position}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={nativeFeatureText(language, "Next photo")}
        disabled={!enabled || index === photos.length - 1} onPress={() => page(1)} style={control}>
        <Ionicons accessible={false} name={rtl ? "chevron-back" : "chevron-forward"} size={18} color={enabled && index < photos.length - 1 ? theme.accentText : theme.muted} />
      </Pressable>
    </View>
  </View>;
}
