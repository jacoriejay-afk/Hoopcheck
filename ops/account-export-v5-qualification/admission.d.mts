// Type-only contract for the existing fixed-enum, zero-network admission.mjs.
export const REF: "oibsppyngtbfaitlxlvl";
export const ORIGIN: "https://oibsppyngtbfaitlxlvl.supabase.co";

export type KeyContractResult =
  | "shape" | "algorithm" | "issuer" | "project" | "role" | "expiry" | "pass";

export function keyContract(key: unknown, role: unknown): KeyContractResult;

export type AdmissionGate = "pass" | "held";

export function admission(
  env: Readonly<Record<string, string | undefined>>,
  options?: { diagnostic?: boolean },
): {
  context: AdmissionGate;
  flags: AdmissionGate;
  service: KeyContractResult;
  anon: KeyContractResult;
  unexpected: AdmissionGate;
};

export type ReserveFailure =
  | "route" | "authorization" | "busy" | "timeout" | "database" | "transport" | "other";

export function reserveFailure(status: unknown, code: unknown): ReserveFailure;
