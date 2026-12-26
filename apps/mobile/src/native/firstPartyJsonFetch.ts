import { reviewClubTransport } from "./reviewAccess";
import type { ReviewClubScope, ReviewContext } from "../../../../lib/auth/apple-review-context";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { requireNativeCapability } from "../lib/reviewCapabilityBoundary";
import { fetch as expoFetch } from "expo/fetch";
import type { ExportMediaFetch } from "./accountExportMedia.ts";
import type { ScopedPhotoReadFetch } from "../../../../lib/team-hq/scoped-group-photo-read.mjs";

// First-party bearer JSON clients need only this response surface. Keep
// transport injection for tests; production UI explicitly selects Expo fetch.
// This adapter never changes a URL, follows a redirect, or retries a mutation.
import type { NativeJsonFetch, NativeTextFormFetch, NativeMediaFetch } from "./firstPartyJsonTypes.ts";

export const firstPartyJsonFetch = (async (url, init) => {
  requireNativeCapability(nativeEnvironment(),"first-party-api");
  return expoFetch(url, {
    ...init,
    redirect: "error",
    credentials: "omit",
    headers: { ...init.headers, "Cache-Control": "no-store" },
  });
}) satisfies NativeJsonFetch;

// Only for the text-only FormData constructed by feedClient. File/Blob upload
// compatibility is independently gated; do not route photo/video here.
export const firstPartyTextFormFetch: NativeTextFormFetch = async (url, init) => {
  requireNativeCapability(nativeEnvironment(),"publication");
  const response = await expoFetch(url, {
    ...init, redirect: "error", credentials: "omit",
    headers: { ...init.headers, "Cache-Control": "no-store" },
  });
  if (response.redirected || response.url !== url || init.signal?.aborted) throw new Error("Publication could not be confirmed. Refresh before retrying.");
  return response;
};

// Expo File parts were verified in the actual iOS multipart fixture. Never
// send React Native's legacy URI descriptor to Expo fetch. Binary video PUTs
// retain their separate file-backed transfer and acceptance boundary.
export const firstPartyMediaFetch: NativeMediaFetch = async (url, init) => {
  requireNativeCapability(nativeEnvironment(),"private-media");
  const target = String(url);
  const response = await expoFetch(target, {
    ...init, redirect: "error", credentials: "omit",
    headers: { ...init.headers, "Cache-Control": "no-store" },
  });
  if (response.redirected || response.url !== target || init.signal?.aborted) throw new Error("Media request could not be confirmed. Refresh before retrying.");
  return response;
};

// Keep the stream intact: the shared scoped reader enforces the byte limit,
// MIME, exact URL and account scope before returning a private data URI.
export const firstPartyPhotoReadFetch: ScopedPhotoReadFetch = async (url, init) => {
  requireNativeCapability(nativeEnvironment(),"private-media");
  return expoFetch(url, { ...init, redirect: "error", credentials: "omit", headers: { ...init.headers, "Cache-Control": "no-store" } });
};

// Retain the consolidated release candidate’s existing public type exports.
export type { NativeJsonRequest, NativeJsonFetch } from "./firstPartyJsonTypes.ts";

// Preserve native binary response methods, but apply the same strict bearer
// transport as the other first-party account export operations.
export const firstPartyExportMediaFetch: ExportMediaFetch = async (url, init) => {
  requireNativeCapability(nativeEnvironment(),"data-export");
  return expoFetch(url, { ...init, redirect: "error", credentials: "omit", headers: { ...init.headers, "Cache-Control": "no-store" } });
};

export function reviewClubJsonFetch(context:ReviewContext,scope:ReviewClubScope,token:string,id:string):NativeJsonFetch {
  if(nativeEnvironment().review!==context)throw Error("Review access unavailable");
  return reviewClubTransport(context,scope,token,id,(url,init)=>expoFetch(url,{...init,redirect:"error",credentials:"omit",headers:{...init.headers,"Cache-Control":"no-store"}}));
}
