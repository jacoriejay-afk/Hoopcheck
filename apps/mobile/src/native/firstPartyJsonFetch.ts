import { fetch as expoFetch } from "expo/fetch";

// First-party bearer JSON clients need only this response surface. Keep
// transport injection for tests; production UI explicitly selects Expo fetch.
// This adapter never changes a URL, follows a redirect, or retries a mutation.
export type NativeJsonRequest = {
  method?: string;
  headers: Record<string, string>;
  cache: "no-store";
  redirect: "error";
  signal?: AbortSignal;
  body?: string;
};
export type NativeJsonFetch = (url: string, init: NativeJsonRequest) =>
  Promise<Pick<Response, "ok" | "status" | "url" | "redirected" | "json">>;

export const firstPartyJsonFetch: NativeJsonFetch = (url, init) =>
  expoFetch(url, {
    ...init,
    redirect: "error",
    credentials: "omit",
    headers: { ...init.headers, "Cache-Control": "no-store" },
  });
