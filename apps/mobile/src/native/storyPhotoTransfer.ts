import { guardNativeFileAccess } from "./reviewRawEffects.ts";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { requireNativeCapability } from "../lib/reviewCapabilityBoundary";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core";
import { supabase } from "../lib/supabase";
import { authorizedFeedMediaGrant } from "./feedClient";
import { firstPartyJsonFetch } from "./firstPartyJsonFetch";
import { readFeedPhotoInMemory } from "./feedPhotoMemory";
import { awaitAbortable } from "./awaitAbortable";
import type { OwnStoryPhoto } from "./storyPhotoHandoff";
import { resolveStoryPhoto } from "./storyPhotoReference";

const origin = nativeEnvironment().apiOrigin?.trim() || "https://hoopcheck.online";
const maxStoryBytes = 750_000;

export async function prepareStoryPhoto(photo: OwnStoryPhoto, signal: AbortSignal, active: () => boolean) {
  requireNativeCapability(nativeEnvironment(),"private-media");
  const current = () => !signal.aborted && active() && photo.expiresAt > Date.now();
  if (!current() || !resolveStoryPhoto(photo.owner, photo.reference, [photo.reference])) throw Error("This Story is no longer available.");
  const before = await awaitAbortable(() => supabase.auth.getSession(), signal, "Photo access could not be verified.");
  if (!current() || before.error || before.data.session?.user.id !== photo.owner) throw Error("Verify your account to open this photo.");
  const token = before.data.session.access_token;
  const grant = await authorizedFeedMediaGrant(origin, nativeEnvironment().supabaseUrl || "", token, photo.id,
    photo.reference, signal, firstPartyJsonFetch);
  if (!current()) throw Error("This Story is no longer available.");
  const blob = await readFeedPhotoInMemory(grant.uri, signal, async url => {
    const response = await expoFetch(url, {
      signal, credentials: "omit", redirect: "error", headers: { "Cache-Control": "no-store" },
    });
    if (response.url !== url) {
      await response.body?.cancel();
      throw Error("Photo access changed.");
    }
    return response;
  }, maxStoryBytes);
  const bytes = await blob.arrayBuffer();
  const jpeg = new Uint8Array(bytes);
  if (blob.type !== "image/jpeg" || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) throw Error("This Story photo could not be opened.");

  const after = await awaitAbortable(() => supabase.auth.getSession(), signal, "Photo access could not be verified.");
  if (!current() || after.error || after.data.session?.user.id !== photo.owner
    || !sameAuthSessionToken(token, after.data.session.access_token) || !grant.expiresAt || grant.expiresAt <= Date.now()) {
    throw Error("Photo access changed. Open the Story again.");
  }
  return bytes;
}

export function storyPhotoFile(bytes: ArrayBuffer) {
  const file = guardNativeFileAccess(()=>new File(Paths.cache, "hoopcheck-story-" + randomUUID() + ".jpg"));
  function dispose() {
    try { if (file.exists) file.delete(); }
    catch { console.warn("Could not clear the temporary Story photo."); }
  }
  try {
    file.create();
    file.write(new Uint8Array(bytes));
    return { uri: file.uri, dispose };
  } catch (failure) {
    dispose();
    throw failure;
  }
}
