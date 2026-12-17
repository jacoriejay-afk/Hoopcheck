export const identitySheetAvailable = false;
export async function presentIdentitySheet(_sessionId: string, _ephemeralKeySecret: string, _current: () => boolean): Promise<"FlowCompleted" | "FlowCanceled" | "FlowFailed"> {
  throw Error("Identity sheet unavailable");
}
