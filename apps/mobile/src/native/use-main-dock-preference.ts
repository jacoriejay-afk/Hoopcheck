import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { createDockPreferenceStore } from "./main-dock-preference";
import { readWithDeadline } from "./readDeadline";

const dock = createDockPreferenceStore(
  key => readWithDeadline(() => AsyncStorage.getItem(key)),
  (key, value) => AsyncStorage.setItem(key, value),
);

export function useMainDockPreference(owner: string | null) {
  const subscribe = useCallback((listener: () => void) => dock.subscribe(owner, listener), [owner]);
  const get = useCallback(() => dock.get(owner), [owner]);
  const state = useSyncExternalStore(subscribe, get, get);
  useEffect(() => { if (owner) void dock.load(owner); }, [owner]);
  return { ...state, save: dock.save, reload: dock.load };
}
