import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { signupMembershipCookie } from "../../../lib/billing/signup-membership-offer";
import { SignupMembershipReceiptProvider } from "./SignupMembershipReceipt";

export default async function SignupCompleteLayout({ children }: { children: ReactNode }) {
  const receipt = (await cookies()).get(signupMembershipCookie)?.value ?? null;
  return <SignupMembershipReceiptProvider receipt={receipt}>{children}</SignupMembershipReceiptProvider>;
}
