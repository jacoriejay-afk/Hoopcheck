// Shared structural transport contract. No Expo/runtime dependency.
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

export type NativeTextFormRequest = Omit<NativeJsonRequest, "body"> & { body: FormData };
export type NativeTextFormFetch = (url: string, init: NativeTextFormRequest) =>
  Promise<Pick<Response, "ok" | "status" | "url" | "redirected" | "json">>;

// Photo multipart and first-party reservation/cleanup JSON only. No binary PUT.
export type NativeMediaFetch = (url: string | URL, init: Omit<NativeJsonRequest, "body"> & { body?: string | FormData }) =>
  Promise<Pick<Response, "ok" | "status" | "url" | "redirected" | "json">>;
