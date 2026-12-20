import AsyncStorage from "@react-native-async-storage/async-storage";
import {createPublicCacheWrites} from "./publicCacheWrites";

const prefix = "hoopcheck:public-cache:v1:";
export const maxCacheAge = 24 * 60 * 60 * 1000;
const maxBytes = 64 * 1024;
const cacheWrites=createPublicCacheWrites(AsyncStorage,prefix);
type Entry<T> = { savedAt: number; data: T };
export async function readCache<T>(key: string): Promise<Entry<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(prefix + key);
    if (!raw || raw.length > maxBytes) return null;
    const entry = JSON.parse(raw) as Entry<T>;
    if (!Number.isFinite(entry.savedAt) || Date.now() < entry.savedAt || Date.now() - entry.savedAt > maxCacheAge) return null;
    return entry;
  } catch { return null; }
}
export async function writeCache<T>(key: string, data: T) {
  try {
    const value = JSON.stringify({ savedAt: Date.now(), data });
    if (value.length > maxBytes) return;
    await cacheWrites.write(key,value);
  } catch { /* Storage failure must not fail a successful request. */ }
}
export async function clearPublicCache() {
  await cacheWrites.clear();
}

// Earlier player directory reads used the legacy public cache even though
// their rows depend on live role, blocking and profile visibility.
export async function clearLegacyPlayerDirectoryCache(){
  await cacheWrites.clear(key=>key.includes(":players:privacy-v3:"));
}
