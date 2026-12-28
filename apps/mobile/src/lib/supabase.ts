import { withDm2IosNotificationCapability } from "../../../../lib/alerts/dm2-web-capability";
import { nativeEnvironment } from "./runtimeEnvironment.ts";
import { createReviewSupabaseFetch, blockedReviewRealtimeTransport } from "./reviewSupabaseFetch";
import "react-native-url-polyfill/auto";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { sessionIdOf } from "../../../../lib/auth/mfa-core";
import { COMMENT_ATTACHMENT_RECEIPT_KEY, createCommentAttachmentReceiptStore } from "../../../../lib/social/comment-attachment-receipts";
import { AppState, Platform } from "react-native";
import AsyncStorage from "./scopedAsyncStorage";
import * as SecureStore from "./scopedSecureStore";
import { createClient, processLock } from "@supabase/supabase-js";
import { createAuthIntents, browserAuthIntentStore, browserAuthActionLock, guardAuthResponses, bindAuthIntents } from "../../../../lib/auth/auth-intents";
import { serializeAuthStorage } from "../../../../lib/auth/serialized-storage";
import { validateSupabaseUrl } from "./supabase-url";
import { readWithDeadline } from "../native/readDeadline";
import { createForegroundAuthStorage } from "./foregroundAuthStorage";

const runtime = nativeEnvironment();
const supabaseUrl = runtime.supabaseUrl;
const supabaseKey = runtime.supabaseKey;

const projectUrl = supabaseUrl?.trim();
const publishableKey = supabaseKey?.trim();

export const supabaseConfigurationError =
  validateSupabaseUrl(projectUrl) ||
  (!publishableKey || publishableKey === "placeholder-publishable-key"
    ? "Supabase publishable key is missing from this build."
    : null);

const effectiveProjectUrl = supabaseConfigurationError ? "https://placeholder.supabase.co" : projectUrl!;
// Match the SDK default explicitly so only the auth session (not the PKCE verifier) is coalesced.
const sessionKey = `sb-${new URL(effectiveProjectUrl).hostname.split(".")[0]}-auth-token`;
const foregroundAuthStorage = createForegroundAuthStorage({
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
}, sessionKey, () => AppState.currentState === "active");
const serializedSecureStorage = serializeAuthStorage(foregroundAuthStorage);
const secureStorage = { ...serializedSecureStorage, getItem: (key: string) => readWithDeadline(() => serializedSecureStorage.getItem(key)) };

const webStorage = {
  getItem: (key: string) => readWithDeadline(() => AsyncStorage.getItem(key)),
  setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
  removeItem: (key: string) => AsyncStorage.removeItem(key),
};

const authIntents = createAuthIntents(Platform.OS === "web" ? browserAuthIntentStore(supabaseConfigurationError ? "https://placeholder.supabase.co" : projectUrl!) : undefined);
const guardedFetch = guardAuthResponses(effectiveProjectUrl, authIntents, runtime.review ? createReviewSupabaseFetch(runtime) : undefined);
const canOpenDm2 = Platform.OS === "ios" && !runtime.review && !supabaseConfigurationError
  && process.env.EXPO_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED === "true"
  && process.env.EXPO_PUBLIC_HOOPCHECK_DM_REQUESTS_ENABLED === "true"
  && process.env.EXPO_PUBLIC_HOOPCHECK_DM_V2_ENABLED === "true";
export const supabase = createClient(
  supabaseConfigurationError ? "https://placeholder.supabase.co" : projectUrl!,
  supabaseConfigurationError ? "placeholder-publishable-key" : publishableKey!,
  {
    global: { fetch: canOpenDm2 ? withDm2IosNotificationCapability(effectiveProjectUrl, guardedFetch) : guardedFetch },
    ...(runtime.review ? {realtime:{transport:blockedReviewRealtimeTransport()}} : {}),
    auth: {
      storage: Platform.OS === "web" ? webStorage : secureStorage,
      storageKey: sessionKey,
      autoRefreshToken: !supabaseConfigurationError,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: "pkce",
      lock: processLock,
    },
  },
);

bindAuthIntents(supabase.auth, authIntents, browserAuthActionLock(supabaseConfigurationError ? "https://placeholder.supabase.co" : projectUrl!));

if (!supabaseConfigurationError && Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    foregroundAuthStorage.invalidate();
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

const commentReceiptStorageKey=COMMENT_ATTACHMENT_RECEIPT_KEY;
const commentReceiptWeb=Platform.OS==="web";
const commentReceiptEnabled=process.env.EXPO_PUBLIC_HOOPFEED_COMMENT_ATTACHMENTS_ENABLED==="true";
export const commentAttachmentReceipts=createCommentAttachmentReceiptStore({
  read:()=>commentReceiptWeb?AsyncStorage.getItem(commentReceiptStorageKey):SecureStore.getItemAsync(commentReceiptStorageKey),
  write:value=>commentReceiptWeb?AsyncStorage.setItem(commentReceiptStorageKey,value):SecureStore.setItemAsync(commentReceiptStorageKey,value),
  remove:()=>commentReceiptWeb?AsyncStorage.removeItem(commentReceiptStorageKey):SecureStore.deleteItemAsync(commentReceiptStorageKey),
  digest:value=>digestStringAsync(CryptoDigestAlgorithm.SHA256,value),
});
if(commentReceiptEnabled){
  supabase.auth.onAuthStateChange((event:string,session:{access_token:string;user:{id:string}}|null)=>{
    const id=session?.access_token?sessionIdOf(session.access_token):null;
    commentAttachmentReceipts.observe(event!=="SIGNED_OUT"&&session&&id?{owner:session.user.id,session:id}:null);
  });
} else commentAttachmentReceipts.observe(null);
