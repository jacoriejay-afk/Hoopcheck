import { guardNativeDeviceAction } from "../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../src/native/useForegroundHomeResetProtection";
import { attachmentReceiptOutcome } from "../../../lib/social/comment-attachment-receipts";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Platform, Pressable, Text, TextInput, View, type TextStyle } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { randomUUID } from "expo-crypto";
import { File as ExpoFile } from "expo-file-system";
import { createAttachmentRetryVault, useAttachmentRetry } from "../../../lib/social/comment-attachment-retry";
import { commentAttachmentReceipts, supabase } from "../src/lib/supabase";
import { sessionIdOf, sameAuthSessionToken } from "../../../lib/auth/mfa-core";
import { commentAttachmentAllowed, commentAttachmentMessage, commentAttachmentOutcome, type CommentAttachmentKind, type CommentAttachmentOutcome } from "../../../lib/social/comment-attachment";
import { firstPartyMediaFetch } from "../src/native/firstPartyJsonFetch";

const retry = createAttachmentRetryVault<ExpoFile | File>();
let watchingAuth = false;
function watchAttachmentAuth() {
  if(watchingAuth)return;
  watchingAuth=true;
  supabase.auth.onAuthStateChange((event: string,session: {access_token:string;user:{id:string}} | null)=>{
    const id=session?.access_token?sessionIdOf(session.access_token):null;
    retry.setIdentity(event!=="SIGNED_OUT"&&session&&id?{owner:session.user.id,session:id}:null);
  });
}

async function verifiedAttachmentSession(owner:string,token:()=>Promise<string>) {
  const auth=await token(), session=sessionIdOf(auth);
  if(!session)return null;
  const proof=await supabase.auth.getUser(auth);
  if(proof.error||proof.data.user?.id!==owner||!sameAuthSessionToken(auth,await token()))return null;
  return {auth,session};
}

function EnabledAttachmentComposer({ origin, owner, postId, parentId, text, onText, onCommitted, onRecovered, active, token, disabled, children, foreground, muted, accent }: {
  origin: string; owner:string; postId: string; parentId?: string; text: string; onText: (value: string) => void;
  onCommitted: (text: string, parentId?: string) => void; onRecovered: () => void; active: () => boolean; token: () => Promise<string>;
  disabled: boolean; children: ReactNode; foreground: string; muted: string; accent: string;
}) {
  const [picked,setSelection] = useState<{ kind: CommentAttachmentKind; file: ExpoFile | File } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CommentAttachmentOutcome | null>(null);
  const {attempt,scope:retryScope,associate,recovering,restore}=useAttachmentRetry(retry,owner,postId,async()=>{
    const scope=await verifiedAttachmentSession(owner,token);
    return active()&&scope?{owner,session:scope.session}:null;
  });
  useSyncExternalStore(commentAttachmentReceipts.subscribe,commentAttachmentReceipts.revision,()=>0);
  const restartReceipt=commentAttachmentReceipts.peek(retryScope,postId);
  const checkingRestore=recovering||(!retryScope&&commentAttachmentReceipts.hasOwnerPost(owner,postId));
  const awaitingReceipt=!!restartReceipt&&!attempt;
 useForegroundHomeResetProtection(Boolean(picked||busy||attempt||awaitingReceipt));
  const selection=attempt??picked;
  const [preview,setPreview]=useState<string|null>(null);
  const selectedFile=selection?.file;
  useEffect(()=>{
    if(!selectedFile){setPreview(null);return;}
    if(selectedFile instanceof ExpoFile){setPreview(selectedFile.uri);return;}
    if(Platform.OS!=="web")return;
    const url=URL.createObjectURL(selectedFile);
    setPreview(url);
    return()=>URL.revokeObjectURL(url);
  },[selectedFile]);
  const caption=attempt?.text??text;
  const attachmentText=caption.trim()||(selection?.kind==="gif"?"GIF":selection?.kind==="sticker"?"Sticker":"Photo");
  const request = useRef<AbortController | null>(null);
  const picking = useRef(false);
  const mounted = useRef(false);
  const parent = useRef(parentId);
  useLayoutEffect(() => { parent.current = parentId; }, [parentId]);
  useEffect(() => {
    mounted.current = true;
    watchAttachmentAuth();
    const sub = AppState.addEventListener("change", state => { if (state !== "active") request.current?.abort(); });
    return () => { mounted.current = false; sub.remove(); request.current?.abort(); };
  }, []);
  async function pick(kind: CommentAttachmentKind) {
    if (busy || disabled || picking.current || !active()) return;
    picking.current = true;
    try {
      // The document picker preserves animated GIF bytes on iOS.
      let file: ExpoFile | File | undefined;
      if (kind === "gif") {
        const chosen = await guardNativeDeviceAction(()=>DocumentPicker.getDocumentAsync({ type: "image/gif", copyToCacheDirectory: true }));
        if (chosen.canceled || !mounted.current || !active()) return;
        const asset = chosen.assets[0];
        file = Platform.OS === "web" ? asset?.file : asset?.uri ? new ExpoFile(asset.uri) : undefined;
      } else {
        const chosen = await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1,
          preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current }));
        if (chosen.canceled || !mounted.current || !active()) return;
        const asset = chosen.assets[0];
        file = Platform.OS === "web" ? asset?.file : asset?.uri ? new ExpoFile(asset.uri) : undefined;
      }
      if (!file || !commentAttachmentAllowed(kind, file.type, file.size)) {
        setMessage("Choose a supported image under 2 MB."); return;
      }
      setSelection({kind,file}); setResult(null); setMessage("");
    } catch { if (mounted.current && active()) setMessage("The media picker could not open."); }
    finally { picking.current = false; }
  }
  async function submit() {
    if (!selection || busy || disabled || request.current || !active() ||
        (Platform.OS !== "web" && AppState.currentState !== "active") || result === "conflict" || awaitingReceipt) return;
    const payload = attempt ?? { id: randomUUID(), text: attachmentText, parentId, kind: selection.kind, file: selection.file };
    const controller = new AbortController(); request.current = controller; setBusy(true); setMessage("Checking safety…");
    const timeout=setTimeout(()=>controller.abort(),30_000);
    const current = () => mounted.current && active() && !controller.signal.aborted &&
      (!!attempt || parent.current === payload.parentId) && (Platform.OS === "web" || AppState.currentState === "active");
    try {
      if (!commentAttachmentAllowed(payload.kind, payload.file.type, payload.file.size)) throw new Error();
      const target = new URL(origin);
      if (target.protocol !== "https:" || target.username || target.password || target.search || target.hash || target.pathname !== "/") throw new Error();
      target.pathname = "/api/hoopfeed/comment-attachment";
      const verified=await verifiedAttachmentSession(owner,token);
      if (!current() || !verified || (attempt&&attempt.session!==verified.session)) throw new Error();
      const {auth,session}=verified;
      const exactScope={owner,session,postId};
      const saved=retry.get(exactScope);
      associate(exactScope);
      if(saved&&saved.id!==payload.id){setMessage("A previous comment is awaiting confirmation. Check it before starting another.");return;}
      if(attempt&&!saved)throw new Error();
      const form = new FormData();
      form.append("postId", postId); form.append("requestId", payload.id); form.append("text", payload.text);
      form.append("kind", payload.kind); form.append("file", payload.file as unknown as Blob, payload.file.name);
      if (payload.parentId) form.append("parentId", payload.parentId);
      if(!retry.claim(exactScope,payload))throw new Error();
      setSelection(null);
      const receipt={id:payload.id,postId,parentId:payload.parentId??null};
      if(!await commentAttachmentReceipts.remember(exactScope,receipt)){
        const earlier=commentAttachmentReceipts.peek(exactScope,postId);
        if(earlier&&earlier.id!==receipt.id)retry.finish(exactScope,payload.id);
        throw new Error("Restart recovery was not saved");
      }
      if(!current()||retry.get(exactScope)?.id!==payload.id)throw new Error();
      const response = await firstPartyMediaFetch(target.toString(), { method: "POST", redirect: "error", cache: "no-store",
        body: form, headers: {Authorization: "Bearer " + auth}, signal: controller.signal });
      const outcome = await commentAttachmentOutcome(response);
      if (!current() || !sameAuthSessionToken(auth, await token()) || !current() || retry.get(exactScope)?.id!==payload.id) throw new Error();
      setResult(outcome); setMessage(commentAttachmentMessage[outcome]);
      if (outcome === "committed" || outcome === "rejected") {
        await commentAttachmentReceipts.forget(exactScope,receipt);
        retry.finish(exactScope,payload.id);
        if (!current()) return;
        if (outcome === "committed") onCommitted(payload.text, payload.parentId);
      }
    } catch { if (mounted.current && active()) setMessage(commentAttachmentMessage.unavailable); }
    finally { clearTimeout(timeout); if (request.current === controller) { request.current = null; if (mounted.current) setBusy(false); } }
  }
  async function checkRestartReceipt() {
    if(!restartReceipt||!retryScope||!awaitingReceipt||busy||disabled||request.current||!active()||
      (Platform.OS!=="web"&&AppState.currentState!=="active"))return;
    const controller=new AbortController();request.current=controller;setBusy(true);
    const timeout=setTimeout(()=>controller.abort(),12_000);
    const current=()=>mounted.current&&active()&&!controller.signal.aborted&&(Platform.OS==="web"||AppState.currentState==="active");
    try {
      const verified=await verifiedAttachmentSession(owner,token);
      if(!current()||verified?.session!==retryScope.session)throw new Error();
      const {auth}=verified;
      const target=new URL(origin);
      if(target.protocol!=="https:"||target.username||target.password||target.search||target.hash||target.pathname!=="/")throw new Error();
      target.pathname="/api/hoopfeed/comment-attachment/receipt";
      const response=await firstPartyMediaFetch(target.toString(),{method:"POST",redirect:"error",cache:"no-store",
        headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({postId:restartReceipt.postId,parentId:restartReceipt.parentId,requestId:restartReceipt.id})});
      const outcome=await attachmentReceiptOutcome(response);
      if(!current()||!sameAuthSessionToken(auth,await token())||!current())throw new Error();
      if(outcome==="committed"){
        await commentAttachmentReceipts.forget(retryScope,restartReceipt);
        if(!current())return;
        setMessage("Comment published.");onRecovered();return;
      }
      setMessage(outcome==="pending"?"Safety review is still pending. Check again later.":"Could not confirm this submission. Check the comments before starting another.");
    }catch{if(mounted.current&&active())setMessage("Could not confirm this submission. Check the comments before starting another.");}
    finally{clearTimeout(timeout);if(request.current===controller){request.current=null;if(mounted.current)setBusy(false);}}
  }
  const control = {minHeight:44,minWidth:44,paddingHorizontal:12,justifyContent:"center",borderRadius:18} as const;
  const label: TextStyle = {color:accent,fontWeight:"700"};
  return <View testID="feed-comment-attachment" style={{gap:8}}>
    {checkingRestore?<Pressable accessibilityRole="button" style={control} onPress={restore}><Text style={label}>Restore pending attachment</Text></Pressable>:awaitingReceipt?<Pressable accessibilityRole="button" style={control} disabled={busy||disabled} onPress={()=>void checkRestartReceipt()}><Text style={label}>{busy?"Checking status…":"Check attachment status"}</Text></Pressable>:!selection ? <View accessibilityLabel="Comment attachments" style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {([["photo","Photo"],["gif","GIF"],["sticker","Sticker"]] as const).map(([kind,name]) =>
        <Pressable key={kind} accessibilityRole="button" accessibilityLabel={"Attach "+name} disabled={disabled} style={{...control,flexDirection:"row",alignItems:"center",gap:6,borderWidth:1,borderColor:muted}} onPress={()=>void pick(kind)}><Ionicons accessible={false} name={kind==="photo"?"image-outline":kind==="gif"?"film-outline":"happy-outline"} size={18} color={accent}/><Text style={label}>{name}</Text></Pressable>)}
    </View> : <View style={{gap:8,alignSelf:"stretch",borderWidth:1,borderColor:muted,borderRadius:18,padding:10}}>
      {preview?<Image source={{uri:preview}} accessibilityLabel="Selected comment attachment" contentFit="contain" cachePolicy="none" style={{width:"100%",maxWidth:320,height:140,alignSelf:"flex-start",borderRadius:12}}/>:null}
      <Text accessibilityLiveRegion="polite" style={{color:foreground,fontWeight:"600"}}>{selection.kind === "gif" ? "GIF" : selection.kind === "sticker" ? "Sticker" : "Photo"} selected</Text>
      <TextInput accessibilityLabel="Write a comment with attachment" editable={!busy&&!attempt} maxLength={1000}
        value={caption} onChangeText={onText} placeholder="Add a caption (optional)" placeholderTextColor={muted} style={{color:foreground,minHeight:48,padding:8}} />
      <Pressable accessibilityRole="button" style={control} disabled={busy || disabled || result === "conflict"} onPress={()=>void submit()}>
        <Text style={label}>{busy ? "Checking safety…" : attempt ? "Check again" : "Send with attachment"}</Text>
      </Pressable>
      {!attempt && <Pressable accessibilityRole="button" style={control} disabled={busy} onPress={()=>{setSelection(null);setMessage("");}}><Text style={{color:muted}}>Remove attachment</Text></Pressable>}
      {attempt && <Text style={{color:muted}}>{attempt.parentId ? "Your original reply" : "Your original comment"} is awaiting confirmation.</Text>}
    </View>}
    {!!message && <Text accessibilityLiveRegion="polite" style={{color:foreground}}>{message}</Text>}
    {!checkingRestore && !awaitingReceipt && !selection && children}
  </View>;
}

export function FeedCommentAttachmentComposer({ enabled, ...props }: Parameters<typeof EnabledAttachmentComposer>[0] & { enabled: boolean }) {
  return enabled ? <EnabledAttachmentComposer {...props}/> : <>{props.children}</>;
}
