const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const tokenPattern = /^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{16,256}\]$/;
type Ports = {
  verify: () => Promise<void>;
  permission: (prompt:boolean) => Promise<boolean>;
  token: () => Promise<string>;
  rpc: (installation:string,token:string|null,revoke:boolean) => Promise<boolean>;
};
/** Registration is explicitly requested, never inferred from chat preferences. */
export async function registerAdminPush(ports:Ports, installation:string, signal:AbortSignal) {
  const check=()=>{if(signal.aborted)throw Error('Registration cancelled');};
  if(!uuid.test(installation))throw Error('Invalid installation');
  check();await ports.verify();check();
  if(!await ports.permission(true))return 'permission_denied' as const;
  check();const token=await ports.token();check();
  if(!tokenPattern.test(token))throw Error('Invalid push destination');
  await ports.verify();check();
  if(!await ports.rpc(installation,token,false))throw Error('Registration unconfirmed');
  check();return 'registered' as const;
}
export async function revokeAdminPush(ports:Pick<Ports,'rpc'>,installation:string) {
  if(!uuid.test(installation))throw Error('Invalid installation');
  if(!await ports.rpc(installation,null,true))throw Error('Revocation unconfirmed');
  return true;
}

/** Refresh only an existing, verified opt-in. Never prompt or create a new opt-in. */
export async function reconcileAdminPush(ports:Ports & { registered:()=>Promise<boolean> }, installation:string, signal:AbortSignal) {
  const check=()=>{if(signal.aborted)throw Error('Registration cancelled');};
  if(!uuid.test(installation))throw Error('Invalid installation');
  check();await ports.verify();check();
  const registered=await ports.registered();check();
  if(!registered)return 'not_registered' as const;
  const allowed=await ports.permission(false);check();
  if(!allowed){await revokeAdminPush(ports,installation);check();return 'revoked' as const;}
  const token=await ports.token();check();
  if(!tokenPattern.test(token))throw Error('Invalid push destination');
  await ports.verify();check();
  const stillRegistered=await ports.registered();check();
  if(!stillRegistered)return 'not_registered' as const;
  if(!await ports.rpc(installation,token,false))throw Error('Registration unconfirmed');
  check();return 'registered' as const;
}
