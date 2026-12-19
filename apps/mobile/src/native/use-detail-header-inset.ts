import { useHeaderHeight } from "@react-navigation/elements";
import { Platform } from "react-native";

/** Each opted-in detail screen reserves the stack's measured header, including safe area. */
export function useDetailHeaderInset() {
  const height = useHeaderHeight();
  return Platform.OS === "ios" ? height : 0;
}
