import * as SecureStore from "../lib/scopedSecureStore";
import {createPlayRecoveryJournal} from "./playRecoveryJournal";
const key="hoopcheck.play.sandbox.recovery.v1";
// No storage is accessed at import time. This singleton uses Android Keystore
// backed encrypted storage; never falls back to AsyncStorage or logs data.
export const playRecoveryJournal=createPlayRecoveryJournal({
 async read(){if(!await SecureStore.isAvailableAsync())throw Error("Recovery unavailable");return SecureStore.getItemAsync(key);},
 async write(value){if(!await SecureStore.isAvailableAsync())throw Error("Recovery unavailable");await SecureStore.setItemAsync(key,value);},
 async remove(){if(!await SecureStore.isAvailableAsync())throw Error("Recovery unavailable");await SecureStore.deleteItemAsync(key);}
});
const productionKey="hoopcheck.play.production.recovery.v1";
// Production journal: separate SecureStore key and environment scope, so a
// sandbox recovery marker can never be read as production evidence (the
// journal parser rejects cross-environment markers).
export const playProductionRecoveryJournal=createPlayRecoveryJournal({
 async read(){if(!await SecureStore.isAvailableAsync())throw Error("Recovery unavailable");return SecureStore.getItemAsync(productionKey);},
 async write(value){if(!await SecureStore.isAvailableAsync())throw Error("Recovery unavailable");await SecureStore.setItemAsync(productionKey,value);},
 async remove(){if(!await SecureStore.isAvailableAsync())throw Error("Recovery unavailable");await SecureStore.deleteItemAsync(productionKey);}
},"production");
