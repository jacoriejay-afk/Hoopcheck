import { useCallback, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

// All mounted visual surfaces observe a single OS listener. Focus remains local
// to the route, and the initial foreground semantics remain unchanged.
const subscribers = new Set<() => void>();
const initialForeground = () => AppState.currentState !== "background" && AppState.currentState !== "inactive";
let foreground = initialForeground();
let subscription: ReturnType<typeof AppState.addEventListener> | undefined;
function subscribeForeground(notify: () => void) {
  subscribers.add(notify);
  if (!subscription) {
    foreground = initialForeground();
    subscription = AppState.addEventListener("change", state => {
      const next = state === "active";
      if (next === foreground) return;
      foreground = next;
      subscribers.forEach(listener => listener());
    });
  }
  return () => {
    subscribers.delete(notify);
    if (subscribers.size === 0) {
      subscription?.remove();
      subscription = undefined;
    }
  };
}
const readForeground = () => subscription ? foreground : initialForeground();
const serverForeground = () => false;

export function useAppForeground() {
  return useSyncExternalStore(subscribeForeground, readForeground, serverForeground);
}

export function useActiveScreen() {
  const [focused, setFocused] = useState(false);
  const foreground = useAppForeground();
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  return focused && foreground;
}
