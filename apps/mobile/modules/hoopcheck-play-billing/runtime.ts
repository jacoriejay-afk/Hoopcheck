import {requireOptionalNativeModule} from "expo-modules-core";
import {Platform} from "react-native";
export type PlayBillingScope="signed_sandbox"|"production";
type NativeRuntime={
 isAccepted(scope:PlayBillingScope):boolean;
 launchReviewed(scope:PlayBillingScope,product:string,plan:string,price:string,currency:string,account:string,expires:number,replacement:{oldProduct:string;oldToken:string;mode:string}|null):Promise<unknown>;
 restoreReviewed(scope:PlayBillingScope,account:string):Promise<unknown>;
 getStorefrontCountry():Promise<unknown>;
 invalidateScope():void;
 addListener(event:"onPlayPurchaseChanged",listener:()=>void):{remove():void};
};
export const playRuntimeNative=Platform.OS==="android"?requireOptionalNativeModule<NativeRuntime>("HoopcheckPlayRuntime"):null;
