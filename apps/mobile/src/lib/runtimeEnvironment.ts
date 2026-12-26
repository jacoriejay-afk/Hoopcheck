import { createNativeRuntimeLatch } from "./runtimeEnvironmentCore.ts";

// Never accept endpoints, credentials or project choices from links, input or
// remote responses. Build-pinned public review values must be independently
// matched by the existing isolated-context validation. Default stays ordinary.
const reviewConfig = process.env.EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_ENTRY_ENABLED === "true" ? {
  database: process.env.EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_SUPABASE_URL,
  api: process.env.EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_API_ORIGIN,
  approvedApi: process.env.EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN,
  publishableKey: process.env.EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_PUBLISHABLE_KEY,
  approvedPublishableKey: process.env.EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_APPROVED_PUBLISHABLE_KEY,
} : undefined;
const runtime = createNativeRuntimeLatch({
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  apiOrigin: process.env.EXPO_PUBLIC_HOOPCHECK_API_URL,
},reviewConfig);
export const nativeEnvironment = runtime.read;
export const reviewEntryAvailable = runtime.reviewEntryAvailable;
export const selectPinnedReviewEnvironment = runtime.selectReviewBeforeImport;
