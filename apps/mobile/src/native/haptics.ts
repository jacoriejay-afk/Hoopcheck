import { useCallback } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { useDevicePreferences } from "./preferences";

export type Feedback = "check" | "tab" | "save" | "refresh" | "publication" | "posted" | "commented" | "reviewSubmitted" | "predictionWon" | "error";

function emitFeedback(result: Feedback) {
  const ios = Platform.OS === "ios";
  switch (result) {
    case "tab":
      return ios ? Haptics.selectionAsync() : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case "check":
      return Haptics.impactAsync(ios ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
    case "save":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case "refresh":
      return ios ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid) : undefined;
    case "publication":
      return ios ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : undefined;
    case "error":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    case "reviewSubmitted":
    case "predictionWon":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case "posted":
    case "commented":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }
}

export function useHaptics() {
  const { preferences } = useDevicePreferences();
  return useCallback((result: Feedback) => {
    if (!preferences.haptics || Platform.OS === "web") return;
    // A disabled Taptic Engine must never change the outcome of a user action.
    void emitFeedback(result)?.catch(() => {});
  }, [preferences.haptics]);
}
