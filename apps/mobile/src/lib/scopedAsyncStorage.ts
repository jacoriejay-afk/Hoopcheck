import AsyncStorage from "@react-native-async-storage/async-storage";
import { nativeEnvironment } from "./runtimeEnvironment.ts";
import { nativeScopedStorageKey, reviewStoragePrefix } from "./runtimeEnvironmentCore.ts";
const keyFor=(key:string)=>nativeScopedStorageKey(nativeEnvironment(),key,false);
// Existing callers use only these three methods; deliberately do not expose
// a raw-storage clear or unscoped bulk operation that could cross contexts.
export default Object.freeze({
  getItem:(key:string)=>AsyncStorage.getItem(keyFor(key)),
  setItem:(key:string,value:string)=>AsyncStorage.setItem(keyFor(key),value),
  removeItem:(key:string)=>AsyncStorage.removeItem(keyFor(key)),
  multiRemove:(keys:readonly string[])=>AsyncStorage.multiRemove(keys.map(keyFor)),
  getAllKeys:async()=>{
    const runtime=nativeEnvironment();
    const keys=await AsyncStorage.getAllKeys();
    if(runtime.mode==="ordinary")return keys.filter(key=>!key.startsWith(reviewStoragePrefix));
    if(!runtime.review)throw Error("Review storage context unavailable.");
    const prefix=runtime.review.storageNamespace+":";
    return keys.filter(key=>key.startsWith(prefix)).map(key=>key.slice(prefix.length));
  },
});
