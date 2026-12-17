"use client";

import { createContext, type ReactNode } from "react";
export const SignupMembershipReceipt = createContext<string | null>(null);
export function SignupMembershipReceiptProvider({ receipt, children }: { receipt: string | null; children: ReactNode }) {
  return <SignupMembershipReceipt.Provider value={receipt}>{children}</SignupMembershipReceipt.Provider>;
}
