// A single in-memory handoff from sign-in to recovery. No password, URL parameter,
// persistent storage or analytics is involved.
let recoveryEmail = "";

export function rememberRecoveryEmail(value: string) {
  recoveryEmail = value.trim().slice(0, 254);
}

export function takeRecoveryEmail() {
  const value = recoveryEmail;
  recoveryEmail = "";
  return value;
}
