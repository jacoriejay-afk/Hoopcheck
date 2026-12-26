import { useEffect, useState } from "react";
import { Alert, AppState, Platform } from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from "../lib/scopedSecureStore";
import { supabase } from "../lib/supabase";
import { useNetwork } from "./network";
import {adminPushSupported,revokeAdminPushBeforeSignOut} from "./adminPushDevice";
import { readChatPushPreference, syncChatPushDevice } from "./chatPush";
import { verifiedAlertSession, withAlertDeadline } from "./notifications";
import { createFirstValuePushGate, devicePushPreference } from "./firstValueChatPush";
import { createChatPushReceipts, createChatPushRefreshQueue, createChatPushTapHandler, isGenericChatPush, runChatPushRegistration, type ChatPushRegistrationStatus } from "./chatPushLifecycle";

import {nativeEnvironment} from "../lib/runtimeEnvironment";
const accepted = nativeEnvironment().mode === "ordinary" && process.env.EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_NATIVE_ENABLED === "true" &&
  process.env.EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED === "true";
export const chatPushDeviceSettingsAvailable = accepted && (Platform.OS === "ios" || Platform.OS === "android");
const firstValueKey = "hoopcheck.chat-push.first-value.v1";
const firstValueGate = createFirstValuePushGate({
  read: () => getItemAsync(firstValueKey),
  write: stage => setItemAsync(firstValueKey, stage, { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
});
const projectPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const installKey = "hoopcheck.chat-push.installation.v1";
let pendingInstallation: Promise<string> | null = null;
function installation() {
  pendingInstallation ??= (async () => {
    const existing = await getItemAsync(installKey);
    if (existing) return existing;
    const id = randomUUID();
    await setItemAsync(installKey, id, { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    return id;
  })().finally(() => { pendingInstallation = null; });
  return pendingInstallation;
}

let suspendRegistration: (() => () => void) | null = null;
let firstValueOffer: ((owner: string) => void) | null = null;
export function offerChatPushAfterFirstValue(owner: string) {
  firstValueOffer?.(owner);
}

let refreshRegistration: {owner:string;sync:(prompt?:boolean,explicit?:boolean)=>Promise<ChatPushRegistrationStatus>} | null = null;
export function refreshNativeChatPush(owner:string,prompt = false,explicit = prompt): Promise<ChatPushRegistrationStatus> {
  const registration=refreshRegistration;
  return registration?.owner===owner ? registration.sync(prompt, explicit) : Promise.resolve("deferred");
}
const subscribers = new Set<(owner: string) => void>();
export function subscribeChatPushRefresh(refresh: (owner: string) => void) {
  subscribers.add(refresh);
  return () => { subscribers.delete(refresh); };
}

export async function revokeNativeChatPushBeforeSignOut() {
  if (nativeEnvironment().mode !== "ordinary" || Platform.OS === "web") return undefined;
  const resume = suspendRegistration?.();
  if(adminPushSupported)await revokeAdminPushBeforeSignOut();
  if (!accepted) return resume;
  await withAlertDeadline(async signal => {
    const id = await getItemAsync(installKey);
    const result = await supabase.auth.getSession();
    const owner = result.data.session?.user.id;
    if (id && owner && !result.error && !signal.aborted) await syncChatPushDevice(supabase, owner, id, null, signal);
  }).catch(() => {
    // Proceed with sign-out. The server also binds registrations to the live Auth session.
  });
  return resume;
}

export function NativeChatPush({ owner }: { owner: string | null }) {
  const router = useRouter();
  const { offline } = useNetwork();
  const [registrationRevision, setRegistrationRevision] = useState(0);
  useEffect(() => {
    const platform = Platform.OS;
    if (!accepted || !owner || offline || (platform !== "ios" && platform !== "android")) return;
    const ownerId = owner;
    const controller = new AbortController();
    const scope = controller.signal;
    const received = createChatPushReceipts();
    function bounded<T>(task: (signal: AbortSignal) => Promise<T>) {
      return withAlertDeadline(async timeout => {
        const local = new AbortController();
        const abort = () => local.abort();
        if (scope.aborted || timeout.aborted) abort();
        scope.addEventListener("abort", abort, { once: true });
        timeout.addEventListener("abort", abort, { once: true });
        try { return await task(local.signal); }
        finally {
          scope.removeEventListener("abort", abort);
          timeout.removeEventListener("abort", abort);
        }
      });
    }
    let dispose = () => {};
    let mounted = true;
    const suspend = () => {
      controller.abort();
      dispose();
      return () => { if (mounted) setRegistrationRevision(revision => revision + 1); };
    };
    suspendRegistration = suspend;

    // Loading is guarded for previously installed native binaries, which lack
    // notifications. A missing module leaves the app and in-app Alerts usable.
    void import("expo-notifications").then(async notifications => {
      if (scope.aborted) return;
      const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
      if (!projectId || !projectPattern.test(projectId)) return;

      const isForeground = () => AppState.currentState === "active" || AppState.currentState === null;
      const sync = createChatPushRefreshQueue((prompt, explicit) => bounded<ChatPushRegistrationStatus>(async signal => {
          // Automatic reconciliation still waits for the first-value gate.
          // An explicit owner-bound settings choice need not wait for a DM.
          if (signal.aborted || !isForeground() || (!prompt && !explicit && !await firstValueGate.hasFirstValue()) || signal.aborted || !isForeground()) return "deferred";
          return await runChatPushRegistration({
            preference: devicePushPreference(s=>readChatPushPreference(supabase, ownerId, null, s),firstValueGate,prompt||explicit,
              ()=>!scope.aborted&&AppState.currentState==="active"),
            async permission() {
              // Android 13 requires a channel before permission and token lookup.
              // The reconciliation helper calls this only after a confirmed opt-in.
              if (platform === "android") {
                await notifications.setNotificationChannelAsync("hoopchat", {
                  name: "HoopChat", importance: notifications.AndroidImportance.DEFAULT,
                });
              }
              if (signal.aborted) return { granted: false, canAskAgain: false };
              return notifications.getPermissionsAsync();
            },
            async requestPermission() {
              const allowed = () => !signal.aborted && AppState.currentState === "active";
              if (!await firstValueGate.reserveRequest(allowed) || !allowed()) return { granted: false, canAskAgain: false };
              return notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: false } });
            },
            async token() {
              return (await notifications.getExpoPushTokenAsync({ projectId })).data;
            },
            async sync(token, s) {
              const id = await installation();
              if (!s.aborted) await syncChatPushDevice(supabase, ownerId, id, token ? { platform, token } : null, s);
            },
          }, prompt, signal);
        }).catch<ChatPushRegistrationStatus>(error => scope.aborted ? "interrupted" : error instanceof Error && error.message === "Alerts are taking too long. Try again." ? "timed_out" : "deferred"),scope);

      const checkPreference=()=>bounded(signal => readChatPushPreference(supabase, ownerId, null, signal));
      const receive = async (notice: import("expo-notifications").Notification) => {
        if (scope.aborted || !received(notice.request.identifier, notice.request.content.data)) return;
        try {
          const permitted = await checkPreference();
          if (permitted && !scope.aborted && isForeground()) subscribers.forEach(refresh => refresh(ownerId));
        } catch { /* Revalidate from the inbox when network or identity is unavailable. */ }
      };
      const tap=createChatPushTapHandler({
        check:checkPreference,
        navigate:()=>{router.push({pathname:"/notifications",params:{tab:"chat"}});},
        async acknowledge(id){
          // Do not consume another feature's OS response, or a newer push that
          // arrived while the caller's preference was being verified.
          const latest=notifications.getLastNotificationResponse?.();
          if(latest?.actionIdentifier===notifications.DEFAULT_ACTION_IDENTIFIER&&
             latest.notification.request.identifier===id&&isGenericChatPush(id,latest.notification.request.content.data)){
            await notifications.clearLastNotificationResponseAsync();
          }
        },
      },scope);
      const response = (reply: import("expo-notifications").NotificationResponse) => {
        if (reply.actionIdentifier === notifications.DEFAULT_ACTION_IDENTIFIER){
          void tap(reply.notification.request.identifier,reply.notification.request.content.data);
        }
      };
      const replay=()=>{
        const last=notifications.getLastNotificationResponse?.();
        if(last&&!scope.aborted)response(last);
      };
      const offer = (actionOwner: string) => {
        if (actionOwner !== ownerId || scope.aborted || AppState.currentState !== "active") return;
        void bounded(async signal => {
          const allowed = () => !signal.aborted && !scope.aborted && AppState.currentState === "active";
          const verified = await verifiedAlertSession(supabase, signal, ownerId);
          const permission = await notifications.getPermissionsAsync();
          if (!allowed()) return;
          const preferred = await readChatPushPreference(supabase, ownerId, null, signal);
          const current = await verifiedAlertSession(supabase, signal, ownerId);
          if (current.bearer !== verified.bearer || !await firstValueGate.reserveOffer(allowed) || !allowed()) return;
          if (permission.granted && preferred) { sync(); return; }
          if (!permission.granted && !permission.canAskAgain) return; // Explicit device Settings is the only recovery.
          Alert.alert("HoopChat notifications", "Get a quiet alert when there’s new HoopChat activity. Message text stays in the app.", [
            { text: "Not now", style: "cancel" },
            { text: "Allow alerts", onPress: () => {
              if (scope.aborted || AppState.currentState !== "active") return;
              void bounded(async choiceSignal => {
                await readChatPushPreference(supabase, ownerId, true, choiceSignal);
                if (!choiceSignal.aborted && !scope.aborted && AppState.currentState === "active") sync(true);
              }).catch(() => {
                if (!scope.aborted && AppState.currentState === "active") {
                  Alert.alert("Couldn’t turn on alerts", "Try again in Settings → Alerts.");
                }
              });
            } },
          ], { cancelable: true });
        }).catch(() => {
          if (!scope.aborted) console.warn("HoopChat notification offer deferred.");
        });
      };
      firstValueOffer = offer;
      const registration={owner:ownerId,sync};
      refreshRegistration = registration;
      const changes = AppState.addEventListener("change", state => { if (state === "active") {sync();replay();} });
      const token = notifications.addPushTokenListener(() => sync());
      const foreground = notifications.addNotificationReceivedListener(notice => { if (isForeground()) void receive(notice); });
      const taps = notifications.addNotificationResponseReceivedListener(response);
      dispose = () => {
        if (refreshRegistration === registration) refreshRegistration = null;
        if (firstValueOffer === offer) firstValueOffer = null;
        changes.remove(); token.remove(); foreground.remove(); taps.remove();
      };
      sync();
      replay();
    }).catch(() => {});
    return () => {
      mounted = false;
      if (suspendRegistration === suspend) suspendRegistration = null;
      controller.abort();
      dispose();
    };
  }, [owner, offline, router, registrationRevision]);
  return null;
}
