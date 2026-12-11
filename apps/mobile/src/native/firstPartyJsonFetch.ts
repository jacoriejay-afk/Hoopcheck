import { fetch as expoFetch } from "expo/fetch";

// First-party bearer JSON clients need only this response surface. Keep
// transport injection for tests; production UI explicitly selects Expo fetch.
// This adapter never changes a URL, follows a redirect, or retries a mutation.
import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";

export const firstPartyJsonFetch: NativeJsonFetch = (url, init) =>
  expoFetch(url, {
    ...init,
    redirect: "error",
    credentials: "omit",
    headers: { ...init.headers, "Cache-Control": "no-store" },
  });
