import { guardNativeRawHttp } from "../../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import { nativeEnvironment } from "../../src/lib/runtimeEnvironment";
import { accountDeletionText } from "../../../../lib/mobile-copy/account-deletion-copy";
import { BrandHeading } from "../../components/BrandHeading";
import { nativeDirection } from "../../src/native/languageCopy";
import { privacySettingsText } from "../../../../lib/mobile-copy/privacy-settings-copy";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../../src/native/featureCopy";
import { decodeDeletionReceipt } from "../../src/native/deletionReceipt";
import { formatNativeDate } from "../../src/native/languageFormat";
import { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { useRouter } from "expo-router";
import { Button, Input } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { supabase } from "../../src/lib/supabase";
import { useNativeAccount } from "../../src/native/useNativeAccount";

export default function DeleteAccount() {
  const { account, loading } = useNativeAccount();
  const {language}=useNativeLanguage();
  const theme = useEntryTheme();
  if (!account) return <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{padding:24,direction:nativeDirection(language)}}>
    <Text style={{ color: theme.foreground }}>{privacySettingsText(language,loading?"verifying":"verifyNotice")}</Text>
  </ScrollView>;
  return <DeletionForm key={account.user.id} owner={account.user.id} />;
}

function DeletionForm({ owner }: { owner: string }) {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const copy=(key:Parameters<typeof accountDeletionText>[1])=>accountDeletionText(language,key);
  const theme = useEntryTheme(), router = useRouter();
  const [mode, setMode] = useState<"as_soon_as_possible" | "after_30_days">("as_soon_as_possible");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
 useForegroundHomeResetProtection(busy);
  const [message, setMessage] = useState<"reauth"|"cancelled"|"recorded"|"unconfirmed"|null>(null);
  const [reference,setReference]=useState<string|null>(null);
  const submitting = useRef(false);
  const enabled = nativeEnvironment().mode === "ordinary" && process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED === "true";
  type RequestRecord = { id: string; status: string; scheduled_for: string };
  const [request, setRequest] = useState<RequestRecord | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const alive = useRef(false);
  const sequence = useRef(0);
  async function ownToken() {
    const before = await supabase.auth.getSession();
    const token = before.data.session?.access_token;
    if (before.error || !token || before.data.session?.user.id !== owner) throw Error("Your account changed. Sign in again.");
    const verified = await supabase.auth.getUser(token);
    const current = await supabase.auth.getSession();
    if (verified.error || verified.data.user?.id !== owner || current.error || current.data.session?.user.id !== owner || !alive.current) throw Error("Verify your account again.");
    return token;
  }
  async function ownRequest(path: string, init?: RequestInit) {
    if(nativeEnvironment().mode!=="ordinary")throw Error("Isolated account deletion is unavailable.");
    const token = await ownToken();
    const origin = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim(), key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
    if (!origin || !key) throw Error("Service unavailable.");
    const url = new URL(origin);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw Error("Invalid service configuration.");
    const destination = new URL(path,url);
    if (destination.origin !== url.origin) throw Error("Invalid request.");
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(),15000);
    try {
      const response = await guardNativeRawHttp(()=>fetch(destination.href,{...init,cache:"no-store",redirect:"error",signal:ctrl.signal,
        headers:{Authorization:"Bearer "+token,apikey:key,"Content-Type":"application/json"}}));
      if(!response.ok) throw Error(response.status===403?"Sign in again and verify your authenticator if enabled.":"Request could not be confirmed.");
      const body: unknown = await response.json();
      const after = await supabase.auth.getSession();
      if(!alive.current||after.error||after.data.session?.user.id!==owner)throw Error("Your account changed.");
      return body;
    } finally {clearTimeout(timer);}
  }
  async function refreshStatus() {
    const revision=++sequence.current;
    if(alive.current){setStatusLoading(true);setStatusError(false);}
    try {
      const params=new URLSearchParams({select:"id,status,scheduled_for",user_id:"eq."+owner,status:"in.(pending,processing,failed)",order:"requested_at.desc",limit:"1"});
      const result=await ownRequest("/rest/v1/account_deletion_requests?"+params.toString());
      if(!Array.isArray(result)||result.length>1)throw Error("Unexpected request status.");
      const row=result[0];
      if(row&&(!/^[0-9a-f-]{36}$/i.test(row.id)||!["pending","processing","failed"].includes(row.status)||typeof row.scheduled_for!=="string"||!Number.isFinite(Date.parse(row.scheduled_for))))throw Error("Unexpected request status.");
      if(alive.current&&revision===sequence.current)setRequest(row??null);
    }catch{if(alive.current&&revision===sequence.current){setRequest(null);setStatusError(true);}}
    finally{if(alive.current&&revision===sequence.current)setStatusLoading(false);}
  }
  useEffect(()=>{
    alive.current=true;
    if(enabled)void refreshStatus();
    return()=>{alive.current=false;sequence.current++;};
    // The keyed form remounts on account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[owner,enabled]);
  async function cancelRequest() {
    if(!enabled||submitting.current||request?.status!=="pending")return;
    submitting.current=true;setBusy(true);setMessage(null);setReference(null);
    try{
      const result=await ownRequest("/rest/v1/rpc/cancel_verified_account_deletion_request",{method:"POST",body:JSON.stringify({p_request:request.id})});
      if(result!==true)throw Error("This request can no longer be cancelled. Refresh its status.");
      if(alive.current)setMessage("cancelled");
    }catch{if(alive.current)setMessage("unconfirmed");}
    finally{if(alive.current){await refreshStatus();setBusy(false);}submitting.current=false;}
  }
  async function submit() {
    if (!enabled || submitting.current || statusLoading || statusError || (request && request.status !== "pending") || confirmation !== "DELETE") return;
    submitting.current = true; setBusy(true); setMessage(null);setReference(null);
    try {
      const before = await supabase.auth.getSession();
      const token = before.data.session?.access_token;
      if (before.error || !token || before.data.session?.user.id !== owner) throw Error("Your account changed. Sign in again.");
      const verified = await supabase.auth.getUser(token);
      const current = await supabase.auth.getSession();
      if (verified.error || verified.data.user?.id !== owner || current.error || current.data.session?.user.id !== owner) throw Error("Verify your account again.");
      const url = new URL(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online");
      if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw Error("Invalid service configuration.");
      url.pathname = "/api/account/deletion-request";
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
      try {
        const result = await guardNativeRawHttp(()=>fetch(url.href, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "DELETE", mode }), signal: controller.signal, redirect: "error" }));
        const response: unknown = await result.json().catch(() => null);
        const after = await supabase.auth.getSession();
        if (!alive.current || after.error || after.data.session?.user.id !== owner) return;
        const receipt = decodeDeletionReceipt(result.status,response);
        if (result.status === 403) {
          setMessage("reauth");
          return;
        }
        if (!receipt) throw Error("Deletion request not confirmed");
        setConfirmation("");
        setReference(receipt.requestId);
        setMessage("recorded");
        await refreshStatus();
      } finally { clearTimeout(timer); }
    } catch {
      if (alive.current) {
        setConfirmation("");
        setMessage("unconfirmed");
        await refreshStatus();
      }
    }
    finally { submitting.current = false; if(alive.current)setBusy(false); }
  }
  return <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ direction:nativeDirection(language),padding: 20, paddingBottom: 100, gap: 14 }} keyboardShouldPersistTaps="handled">
    <BrandHeading accessibilityRole="header" size="page">{ft("Delete account")}</BrandHeading>
    <Text style={{ color: theme.foreground }}>{copy("retention")}</Text>
    <Text style={{ color: theme.muted }}>{ft("Deleting your account does not automatically stop an Apple subscription. Manage your subscriptions separately to prevent future charges.")}</Text>
    <Button secondary onPress={() => router.push("/membership")}>{ft("Manage membership")}</Button>
    {enabled ? <>
      {statusLoading ? <Text style={{color:theme.muted}}>{privacySettingsText(language,"loading")}</Text> : statusError ? <Text style={{color:theme.muted}}>{privacySettingsText(language,"loadError")}</Text> : request ? <View style={{gap:8}}>
        <Text style={{color:theme.foreground,fontWeight:"700"}}>{request.status==="processing"?privacySettingsText(language,"in_progress"):copy(request.status==="pending"?"pending":"failed")}</Text>
        <Text style={{color:theme.muted}}>{copy("scheduled")}</Text>
        <Text style={{color:theme.muted}}>{formatNativeDate(language,request.scheduled_for,{dateStyle:"medium",timeStyle:"short"})}</Text>
        {request.status==="pending" ? <Button secondary disabled={busy} onPress={()=>void cancelRequest()}>{ft("Cancel pending deletion request")}</Button> : null}
      </View> : <Text style={{color:theme.muted}}>{copy("noRequest")}</Text>}
      <Button secondary disabled={busy||statusLoading} onPress={()=>void refreshStatus()}>{ft("Refresh request status")}</Button>
      <Text style={{ color: theme.foreground, fontWeight: "700" }}>{ft("When should processing begin?")}</Text>
      <Button secondary disabled={busy} onPress={() => setMode("as_soon_as_possible")}>{mode === "as_soon_as_possible" ? "✓ " : ""}{ft("As soon as possible")}</Button>
      <Button secondary disabled={busy} onPress={() => setMode("after_30_days")}>{mode === "after_30_days" ? "✓ " : ""}{ft("After 30 days")}</Button>
      <Input accessibilityLabel={ft("Type DELETE to confirm")} placeholder={ft("Type DELETE to confirm")} autoCapitalize="characters" autoCorrect={false} style={{writingDirection:"ltr",textAlign:"left"}} value={confirmation} onChangeText={setConfirmation} editable={!busy} />
      <Button disabled={busy || statusLoading || statusError || Boolean(request && request.status !== "pending") || confirmation !== "DELETE"} onPress={() => void submit()}>{busy ? ft("Loading…") : ft("Request account deletion")}</Button>
    </> : <View style={{gap:12}}><Text style={{ color: theme.muted }}>{copy("held")}</Text><Button secondary onPress={() => router.push({pathname:"/account/privacy-center",params:{request:"deletion"}})}>{copy("review")}</Button></View>}
    {message ? <Text accessibilityRole="alert" style={{ color: theme.foreground }}>{message==="unconfirmed"?privacySettingsText(language,"unconfirmed"):copy(message)}</Text> : null}
    {reference?<Text selectable style={{color:theme.muted,writingDirection:"ltr"}}>{reference}</Text>:null}
  </ScrollView>;
}
