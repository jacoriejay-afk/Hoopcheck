type State = {
  owner: string | null;
  lastReadyOwner: string | null;
  securityPhase: string;
  checking: boolean;
  offline: boolean;
  ready: boolean;
};

/** A remembered accent is presentation only; it never grants camera access. */
export function hoopCamDockState({ owner, lastReadyOwner, securityPhase, checking, offline, ready }: State) {
  if (!owner || offline || securityPhase === "challenge" || securityPhase === "error") return { busy: false, accent: false };
  const busy = checking || securityPhase === "loading";
  return { busy, accent: busy ? lastReadyOwner === owner : ready && securityPhase === "ready" };
}
