import { Image, NativeModules } from "react-native";
import { presentIdentityVerificationSheet } from "@stripe/stripe-identity-react-native";

export const identitySheetAvailable = Boolean(NativeModules.StripeIdentityReactNative);
let presenting = false;
export async function presentIdentitySheet(sessionId: string, ephemeralKeySecret: string, current: () => boolean) {
  if (!identitySheetAvailable || presenting || !current()) throw Error("Identity sheet unavailable");
  presenting = true;
  try {
    return (await presentIdentityVerificationSheet({
      sessionId, ephemeralKeySecret, brandLogo: Image.resolveAssetSource(require("../../assets/hoopcheck-mark.png")),
    })).status;
  } finally {
    presenting = false;
  }
}
