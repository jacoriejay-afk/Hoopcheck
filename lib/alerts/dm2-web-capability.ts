// Transport compatibility marker for DM2 notifications only.
// Not a credential; server-side recipient/session/MFA/source authorization remains mandatory.
export const DM2_WEB_CLIENT_INFO = "hoopcheck-web-dm2-v1";
export function withDm2WebNotificationCapability(projectUrl: string, next: typeof fetch): typeof fetch {
  return withNotificationCapability(projectUrl, next, DM2_WEB_CLIENT_INFO);
}

export function withDm2IosNotificationCapability(projectUrl: string, next: typeof fetch): typeof fetch {
  return withNotificationCapability(projectUrl, next, "hoopcheck-ios-dm2-v1");
}

function withNotificationCapability(projectUrl: string, next: typeof fetch, marker: string): typeof fetch {
  const origin = new URL(projectUrl).origin;
  return (input, init) => {
    let url: URL;
    try { url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url); }
    catch { return next(input, init); }
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (url.origin !== origin || url.pathname !== "/rest/v1/notifications" || url.username || url.password || url.hash || !["GET","HEAD","PATCH"].includes(method)) return next(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("x-client-info", marker);
    return next(input, {...init, headers});
  };
}
