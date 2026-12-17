import { Image, NativeModules } from "react-native";
import { presentIdentityVerificationSheet } from "@stripe/stripe-identity-react-native";

export const identitySheetAvailable = Boolean(NativeModules.StripeIdentityReactNative);
let presenting = false;
export async function presentIdentitySheet(sessionId: string, ephemeralKeySecret: string, current: () => boolean) {
  if (!identitySheetAvailable || presenting || !current()) throw Error("Identity sheet unavailable");
  presenting = true;
  try {
    return (await presentIdentityVerificationSheet({
      sessionId, ephemeralKeySecret,
      // Metro requires a static bundled asset reference for the native Stripe logo.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      brandLogo: Image.resolveAssetSource(require("../../assets/hoopcheck-mark.png")),
    })).status;
  } finally {
    presenting = false;
  }
}
