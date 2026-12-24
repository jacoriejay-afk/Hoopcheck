import * as SecureStore from "expo-secure-store";
import { nativeEnvironment } from "./runtimeEnvironment.ts";
import { nativeScopedStorageKey } from "./runtimeEnvironmentCore.ts";
const keyFor=(key:string)=>nativeScopedStorageKey(nativeEnvironment(),key,true);
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY=SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY;
export const isAvailableAsync=()=>SecureStore.isAvailableAsync();
export const getItemAsync=(key:string,options?:SecureStore.SecureStoreOptions)=>SecureStore.getItemAsync(keyFor(key),options);
export const setItemAsync=(key:string,value:string,options?:SecureStore.SecureStoreOptions)=>SecureStore.setItemAsync(keyFor(key),value,options);
export const deleteItemAsync=(key:string,options?:SecureStore.SecureStoreOptions)=>SecureStore.deleteItemAsync(keyFor(key),options);
