import { fetch as expoFetch } from "expo/fetch";

// First-party bearer JSON clients need only this response surface. Keep
// transport injection for tests; production UI explicitly selects Expo fetch.
// This adapter never changes a URL, follows a redirect, or retries a mutation.
import type { NativeJsonFetch, NativeTextFormFetch } from "./firstPartyJsonTypes.ts";

export const firstPartyJsonFetch: NativeJsonFetch = (url, init) =>
  expoFetch(url, {
    ...init,
    redirect: "error",
    credentials: "omit",
    headers: { ...init.headers, "Cache-Control": "no-store" },
  });

// Only for the text-only FormData constructed by feedClient. File/Blob upload
// compatibility is independently gated; do not route photo/video here.
export const firstPartyTextFormFetch: NativeTextFormFetch = async (url, init) => {
  const response = await expoFetch(url, {
    ...init, redirect: "error", credentials: "omit",
    headers: { ...init.headers, "Cache-Control": "no-store" },
  });
  if (response.redirected || response.url !== url || init.signal?.aborted) throw new Error("Publication could not be confirmed. Refresh before retrying.");
  return response;
};
