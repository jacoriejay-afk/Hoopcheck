import { nativeLanguageCopy, type NativeLanguage } from "./languageCopy.ts";

export function isNativeLanguage(value:unknown):value is NativeLanguage{
  return typeof value==="string"&&Object.hasOwn(nativeLanguageCopy,value);
}

/** Null means the verified account has never picked a language, not an error. */
export function readStoredAccountLanguage(value:unknown):NativeLanguage|null{
  if(value===null||value===undefined)return null;
  if(!isNativeLanguage(value))throw Error("Language preference could not be verified.");
  return value;
}

export function ownerDisplayLanguage(owner:string|null,snapshot:{owner:string;language:NativeLanguage}|null,guest:NativeLanguage):NativeLanguage{
  // A display preference does not grant access. The already confirmed
  // language can stay on screen for the same visible owner during MFA refresh.
  return owner&&snapshot?.owner===owner?snapshot.language:guest;
}
