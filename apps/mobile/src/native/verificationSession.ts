import { readStableMfaSession, sameVerifiedSession } from "../../../../lib/auth/mfa-core.ts";
import { awaitAbortable } from "./awaitAbortable.ts";

type Client = Parameters<typeof readStableMfaSession>[0];
type StatusCheck<T> = (token: string, signal: AbortSignal) => Promise<T>;
export async function checkSessionBoundVerification<T>(client: Client, owner: string, signal: AbortSignal, check: StatusCheck<T>): Promise<T> {
  const read = <V,>(work: () => Promise<V>) => awaitAbortable(work, signal, "Verification check canceled");
  const before = await read(() => readStableMfaSession(client, owner));
  if (before.assurance.required) throw Error("Security verification required");
  const result = await read(() => check(before.token, signal));
  const after = await read(() => readStableMfaSession(client, owner));
  if (!sameVerifiedSession(before, after) || after.assurance.required) throw Error("Session changed");
  if (signal.aborted) throw Error("Verification check canceled");
  return result;
}
