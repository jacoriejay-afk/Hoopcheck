import { Text, View } from "react-native";
import { useEntryTheme } from "../src/theme";

// SOCIAL-1 (native): profile statistics placeholder — data wiring lands
// with the verified counts helper; renders nothing until counts exist.
export function SocialProfileStats({ userId }: { userId: string }) {
  const theme = useEntryTheme();
  void userId;
  void theme;
  return null;
}
