import { readStableMfaSession, sameVerifiedSession } from "../../../../lib/auth/mfa-core.ts";
import { awaitAbortable } from "./awaitAbortable.ts";

type Client = Parameters<typeof readStableMfaSession>[0];
type StatusCheck<T> = (token: string, signal: AbortSignal) => Promise<T>;
export async function checkSessionBoundVerification<T>(client: Client, owner: string, signal: AbortSignal, check: StatusCheck<T>): Promise<T> {
  const read = <V,>(work: () => Promise<V>) => awaitAbortable(work, signal, "Verification check canceled");
  const before = await read(() => readStableMfaSession(client, owner));
  if (before.assurance.required) throw Error("Security verification required");
  let session = before;
  for (let attempt = 0; attempt < 2; attempt++) {
    const status = await read(() => check(session.token, signal)).then(
      value => ({ok: true as const, value}),
      error => ({ok: false as const, error})
    );
    if (signal.aborted) throw Error("Verification check canceled");
    const after = await read(() => readStableMfaSession(client, owner));
    if (!sameVerifiedSession(before, after) || after.assurance.required) throw Error("Session changed");
    if (after.token === session.token) {
      if (!status.ok) throw status.error;
      return status.value;
    }
    session = after;
  }
  throw Error("Security session changed during verification. Try again.");
}

// Launch is a mutation. Do not repeat it automatically on token rotation.
export async function prepareSessionBoundIdentity<T>(client: Client, owner: string, signal: AbortSignal, launch: StatusCheck<T>): Promise<T> {
  const read = <V,>(work: () => Promise<V>) => awaitAbortable(work, signal, "Verification canceled");
  const before = await read(() => readStableMfaSession(client, owner));
  if (before.assurance.required) throw Error("Security verification required");
  const ticket = await read(() => launch(before.token, signal));
  const after = await read(() => readStableMfaSession(client, owner));
  if (signal.aborted || after.assurance.required || !sameVerifiedSession(before, after)) throw Error("Session changed");
  return ticket;
}
