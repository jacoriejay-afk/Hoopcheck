import { createNativeRuntimeLatch } from "./runtimeEnvironmentCore.ts";

// All reads are literal Expo env accesses so Metro still embeds the same
// configured values. Preserve raw strings; validated callers keep their own
// trims/fallback rules. No review configuration or selection is exposed from
// the actual embedded app entry yet. A future approved bootstrap must resolve
// the isolated path BEFORE the router imports any account/network singleton.
const runtime = createNativeRuntimeLatch({
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  apiOrigin: process.env.EXPO_PUBLIC_HOOPCHECK_API_URL,
});
// The custom pre-router entry loads this module before any route singleton.
// A future approved context selection must occur before this immutable read.
runtime.read();
export const nativeEnvironment = runtime.read;
