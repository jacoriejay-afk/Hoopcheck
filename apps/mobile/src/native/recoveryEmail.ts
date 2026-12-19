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


// Carry a selected saved email across a local sign-out. The normal sign-in
// route owns credentials, CAPTCHA and any subsequent authenticator challenge.
let switchEmail = "";

export function rememberSwitchEmail(value: string) {
  switchEmail = value.trim().slice(0, 254);
}

export function takeSwitchEmail() {
  const value = switchEmail;
  switchEmail = "";
  return value;
}
