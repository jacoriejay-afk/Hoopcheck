import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from '../lib/scopedSecureStore';
import { supabase } from '../lib/supabase';
import { sameAuthSessionToken } from '../../../../lib/auth/mfa-core';
import { registerAdminPush, revokeAdminPush, reconcileAdminPush } from '../../../../lib/admin-ops/push-registration';
import {nativeEnvironment} from '../lib/runtimeEnvironment';
const key='hoopcheck.admin-push.installation.v1';
const projectPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const adminPushSupported=nativeEnvironment().mode === "ordinary" && (Platform.OS==='ios'||Platform.OS==='android')&&process.env.EXPO_PUBLIC_HOOPCHECK_ADMIN_PUSH_NATIVE_ENABLED==='true'&&process.env.EXPO_PUBLIC_HOOPCHECK_ADMIN_PUSH_PROVIDER_ACCEPTED==='true';
let pending:Promise<string>|null=null;
let serial:Promise<unknown>=Promise.resolve();
function exclusive<T>(task:()=>Promise<T>){const next=serial.catch(()=>{}).then(task);serial=next;return next;}
function installation(){return pending??=(async()=>{const old=await getItemAsync(key);if(old)return old;const id=randomUUID();await setItemAsync(key,id,{keychainAccessible:WHEN_UNLOCKED_THIS_DEVICE_ONLY});return id;})().finally(()=>{pending=null;});}
async function session(uid:string,signal:AbortSignal,staff:boolean,anchor?:string){
 if(nativeEnvironment().mode !== 'ordinary')throw Error('Admin push unavailable');
 const first=await supabase.auth.getSession();const s=first.data.session;
 if(signal.aborted||first.error||s?.user.id!==uid||(anchor&&!sameAuthSessionToken(anchor.slice(7),s.access_token)))throw Error('Session changed');
 const actual=await supabase.auth.getUser(s.access_token);
 if(signal.aborted||actual.error||actual.data.user?.id!==uid)throw Error('Account verification failed');
 const header='Bearer '+s.access_token;
 if(staff){const active=await supabase.rpc('confirm_active_account_session').setHeader('Authorization',header).abortSignal(signal);if(active.error||active.data!==true)throw Error('Active session required');const role=await supabase.rpc('is_current_user_admin_or_moderator').setHeader('Authorization',header).abortSignal(signal);if(role.error||role.data!==true)throw Error('Staff access required');}
 const last=await supabase.auth.getSession();if(signal.aborted||last.error||last.data.session?.user.id!==uid||last.data.session.access_token!==s.access_token)throw Error('Session changed');return header;
}
function ports(uid:string,signal:AbortSignal,anchor:string){return {
 verify:async()=>{await session(uid,signal,true,anchor);},
 permission:async(prompt:boolean)=>{const n=await import('expo-notifications');if(signal.aborted)return false;
  if(Platform.OS==='android')await n.setNotificationChannelAsync('hoopcheck-admin',{name:'HoopCheck admin alerts',importance:n.AndroidImportance.HIGH});
  const current=await n.getPermissionsAsync();if(current.status==='granted')return true;
  return prompt&&!signal.aborted&&(await n.requestPermissionsAsync()).status==='granted';},
 token:async()=>{const n=await import('expo-notifications');const projectId=Constants.easConfig?.projectId??Constants.expoConfig?.extra?.eas?.projectId;if(!projectId||!projectPattern.test(projectId))throw Error('Push project unavailable');return (await n.getExpoPushTokenAsync({projectId})).data;},
 rpc:async(id:string,token:string|null,revoke:boolean)=>{const header=await session(uid,signal,!revoke,anchor);const r=await supabase.rpc('hc_my_admin_push_device',{p_installation:id,p_token:token,p_revoke:revoke}).setHeader('Authorization',header).abortSignal(signal);if(r.error)throw Error('Device update unconfirmed');return r.data===true;}
};}
export async function enableAdminPush(uid:string,signal:AbortSignal){if(!adminPushSupported||signal.aborted)throw Error('Admin push unavailable');const anchor=await session(uid,signal,true);return exclusive(async()=>registerAdminPush(ports(uid,signal,anchor),await installation(),signal));}
export async function disableAdminPush(uid:string,signal:AbortSignal){const anchor=await session(uid,signal,false);return exclusive(async()=>{const id=await getItemAsync(key);return id?revokeAdminPush(ports(uid,signal,anchor),id):true;});}
export async function adminPushStatus(uid:string,signal:AbortSignal,anchor?:string){const header=await session(uid,signal,true,anchor);const id=await getItemAsync(key);if(!id)return false;const r=await supabase.rpc('hc_my_admin_push_status',{p_installation:id}).setHeader('Authorization',header).abortSignal(signal);if(r.error||typeof r.data!=='boolean')throw Error('Status unavailable');if(await session(uid,signal,true)!==header||signal.aborted)throw Error('Session changed');return r.data;}
// Reconcile only the current session's explicit registration, serialized with enable/disable.
export async function refreshAdminPush(uid:string,signal:AbortSignal){if(!adminPushSupported||signal.aborted)return;const anchor=await session(uid,signal,true);return exclusive(async()=>{
 if(signal.aborted)return;
 const id=await getItemAsync(key);if(!id||signal.aborted)return;
 return reconcileAdminPush({...ports(uid,signal,anchor),registered:()=>adminPushStatus(uid,signal,anchor)},id,signal);
});}
export async function revokeAdminPushBeforeSignOut(){if(nativeEnvironment().mode !== 'ordinary'||Platform.OS==='web')return;const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),5000);try{const r=await supabase.auth.getSession();const uid=r.data.session?.user.id;if(uid)await Promise.race([disableAdminPush(uid,ctrl.signal),new Promise<void>(resolve=>ctrl.signal.addEventListener('abort',()=>resolve(),{once:true}))]);}catch{/* server session and staff role guards remain authoritative */}finally{clearTimeout(timer);ctrl.abort();}}
