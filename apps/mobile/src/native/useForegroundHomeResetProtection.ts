import {useCallback} from "react";
import {useFocusEffect} from "expo-router";
import {suspendForegroundHomeReset} from "./foregroundReturn";
/** Navigation focus, not AppState: an active unsaved operation stays guarded
 * throughout backgrounding, and releases when its owning screen blurs. */
export function useForegroundHomeResetProtection(protect:boolean){
  useFocusEffect(useCallback(()=>protect?suspendForegroundHomeReset():undefined,[protect]));
}
