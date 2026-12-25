import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode, type SetStateAction } from "react";
import { AppState, Platform } from "react-native";
import * as SecureStore from "../lib/scopedSecureStore";
import { supabase } from "../lib/supabase";
import { createDraftStore, type DraftStorage } from "./draftStore";
const Context = createContext<ReturnType<typeof createDraftStore> | null>(null);
// Drafts persist per owner in SecureStore (mirroring the feed comment
// drafts), so they survive process death and the after-window Home reset.
// Web keeps the memory-only store; SecureStore is native-only.
const draftPersistence: DraftStorage | undefined = Platform.OS === "web" ? undefined : {
  read: key => SecureStore.getItemAsync(key, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  write: (key, value) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  remove: key => SecureStore.deleteItemAsync(key, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};
export function NativeDraftProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => createDraftStore(draftPersistence), []);
  useEffect(() => {
    // Session identity only partitions drafts; this never grants feature access.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => store.switchUser(session?.user.id ?? null));
    const app=Platform.OS==="web"?null:AppState.addEventListener("change",state=>{if(state==="inactive"||state==="background")void store.flush();});
    return () => { app?.remove();data.subscription.unsubscribe(); store.switchUser(null); };
  }, [store]);
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useNativeDraft(key: string, userId: string | undefined) {
  const store = useContext(Context);
  if (!store) throw new Error("Native draft provider is missing");
  const read = useCallback(() => store.read(userId, key), [store, userId, key]);
  const value = useSyncExternalStore(store.subscribe, read, () => "");
  const set = useCallback((next: SetStateAction<string>) => { store.write(userId, key, typeof next === "function" ? next(store.read(userId, key)) : next); }, [store, userId, key]);
  return [value, set] as const;
}

/** Add a forwarding draft only to an empty, account-scoped destination. */
export function useNativeForwardDraft(){
 const store=useContext(Context);
 if(!store)throw new Error("Native draft provider is missing");
 return useCallback((uid:string,thread:string,body:string)=>{
   const key="contact:chat:"+thread;
   if(store.read(uid,key).trim())return false;
   return store.write(uid,key,body);
 },[store]);
}

/** Transfer only into an empty draft for the current account. Never publishes. */
export function useNativeArenaFeedDraft(){
 const store=useContext(Context);
 if(!store)throw new Error("Native draft provider is missing");
 return useCallback((uid:string,body:string)=>{
  const key="feed:post:"+uid;
  if(!body.trim()||body.length>2000||store.read(uid,key).trim())return false;
  return store.write(uid,key,body);
 },[store]);
}

/** Only locally entered unsent text. No outbox entries, messages, or media. */
export function useNativeThreadDraftAccess(owner:string){
  const store=useContext(Context);
  if(!store)throw new Error("Native draft provider is missing");
  return useMemo(()=>({subscribe:store.subscribe,read:(id:string)=>store.read(owner,"private:dm:"+id),write:(id:string,body:string)=>store.write(owner,"private:dm:"+id,body)}),[store,owner]);
}
