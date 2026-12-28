// Compatibility marker, never authorization. The same literal flags select the
// signed DM2 inbox and the native notification transport.
export const nativeBasicDmEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED === "true";
export const nativeDmRequestsEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_DM_REQUESTS_ENABLED === "true";
export const nativeDm2InboxEnabled = nativeBasicDmEnabled && nativeDmRequestsEnabled &&
  process.env.EXPO_PUBLIC_HOOPCHECK_DM_V2_ENABLED === "true";
export const DM2_NATIVE_CLIENT_INFO = "hoopcheck-native-dm2-v1";

export function withNativeDm2NotificationCapability(projectUrl: string, next: typeof fetch): typeof fetch {
  const origin = new URL(projectUrl).origin;
  return async (input, init) => {
    let url: URL;
    try { url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url); }
    catch { return next(input, init); }
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (url.origin !== origin || url.pathname !== "/rest/v1/notifications" || url.username || url.password || url.hash ||
      !["GET", "HEAD", "PATCH"].includes(method)) return next(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("x-client-info", DM2_NATIVE_CLIENT_INFO);
    const response = await next(input, {...init, headers, redirect: "error"});
    // React Native's transport may not enforce every Fetch redirect mode.
    // Never adopt a reported redirected or different-resource response.
    if (response.redirected) throw Error("Notification transport redirect held.");
    if (response.url) {
      const received = new URL(response.url);
      if (received.origin !== origin || received.pathname !== url.pathname ||
        received.username || received.password || received.hash) throw Error("Notification transport redirect held.");
    }
    return response;
  };
}
