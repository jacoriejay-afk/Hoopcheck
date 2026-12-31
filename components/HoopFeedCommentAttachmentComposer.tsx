"use client";
import { attachmentReceiptOutcome } from "../lib/social/comment-attachment-receipts";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { sessionIdOf } from "../lib/auth/mfa-core";
import { commentAttachmentReceipts, supabase } from "../lib/supabase";
import { createAttachmentRetryVault, useAttachmentRetry } from "../lib/social/comment-attachment-retry";
import { verified, assertCurrentScope } from "../lib/verified-scope";
import { COMMENT_ATTACHMENT_ACCEPT, commentAttachmentAllowed, commentAttachmentMessage, commentAttachmentOutcome, type CommentAttachmentKind, type CommentAttachmentOutcome } from "../lib/social/comment-attachment";

const retry = createAttachmentRetryVault<File>();
let watchingAuth = false;
function watchAttachmentAuth() {
  if(watchingAuth)return;
  watchingAuth=true;
  supabase.auth.onAuthStateChange((event: string,session: {access_token:string;user:{id:string}} | null)=>{
    const id=session?.access_token?sessionIdOf(session.access_token):null;
    retry.setIdentity(event!=="SIGNED_OUT"&&session&&id?{owner:session.user.id,session:id}:null);
  });
}
async function verifiedAttachmentIdentity() {
  const scope=await verified();
  const session=scope?sessionIdOf(scope.bearer.slice("Bearer ".length)):null;
  return scope&&session?{owner:scope.owner,session}:null;
}

function EnabledAttachmentComposer({ owner, postId, parentId, text, onText, onCommitted, onRecovered, disabled, children }: {
  owner: string; postId: string; parentId?: string; text: string; onText: (text: string) => void;
  onCommitted: (text: string, parentId?: string) => void; onRecovered: () => void; disabled: boolean; children: ReactNode;
}) {
  const [kind, setKind] = useState<CommentAttachmentKind>("photo");
  const [pickedFile, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<CommentAttachmentOutcome | null>(null);
  const {attempt,scope:retryScope,associate,recovering,restore}=useAttachmentRetry(retry,owner,postId,verifiedAttachmentIdentity);
  useSyncExternalStore(commentAttachmentReceipts.subscribe,commentAttachmentReceipts.revision,()=>0);
  const restartReceipt=commentAttachmentReceipts.peek(retryScope,postId);
  const checkingRestore=recovering||(!retryScope&&commentAttachmentReceipts.hasOwnerPost(owner,postId));
  const awaitingReceipt=!!restartReceipt&&!attempt;
  const file=attempt?.file??pickedFile;
  const attachmentKind=attempt?.kind??kind;
  const caption=attempt?.text??text;
  const [preview,setPreview]=useState<string|null>(null);
  useEffect(()=>{
    if(!file)return;
    const url=URL.createObjectURL(file);
    setPreview(url);
    return()=>{URL.revokeObjectURL(url);setPreview(null);};
  },[file]);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const parent = useRef(parentId);
  useLayoutEffect(() => { parent.current = parentId; }, [parentId]);
  useEffect(() => {
    mounted.current=true;
    watchAttachmentAuth();
    const interrupt = () => { if (document.visibilityState !== "visible") request.current?.abort(); };
    document.addEventListener("visibilitychange", interrupt);
    return () => {
      mounted.current=false;
      document.removeEventListener("visibilitychange", interrupt);
      request.current?.abort();
    };
  }, []);
  async function submit() {
    if (!file || busy || disabled || !caption.trim() || request.current || result === "conflict" || awaitingReceipt ||
        document.visibilityState !== "visible") return;
    const payload = attempt ?? { id: crypto.randomUUID(), text: caption.trim(), parentId, kind: attachmentKind, file };
    const controller = new AbortController(); request.current = controller; setBusy(true); setMessage("Checking safety…");
    const timeout=setTimeout(()=>controller.abort(),30_000);
    const current = () => !controller.signal.aborted && document.visibilityState === "visible" &&
      (!!attempt || parent.current === payload.parentId);
    try {
      const scope = await verified();
      const session=scope?sessionIdOf(scope.bearer.slice("Bearer ".length)):null;
      if (!scope || scope.owner !== owner || !session || !current() || (attempt && attempt.session!==session)) throw new Error();
      await assertCurrentScope(scope);
      if (!current()) throw new Error();
      const exactScope={owner,session,postId};
      const saved=retry.get(exactScope);
      associate(exactScope);
      if(saved&&saved.id!==payload.id){setMessage("A previous comment is awaiting confirmation. Check it before starting another.");return;}
      if(attempt&&!saved)throw new Error();
      if(!commentAttachmentAllowed(payload.kind,payload.file.type,payload.file.size))throw new Error();
      const form = new FormData();
      form.set("postId", postId); form.set("requestId", payload.id); form.set("text", payload.text);
      form.set("kind", payload.kind); form.set("file", payload.file);
      if (payload.parentId) form.set("parentId", payload.parentId);
      if(!retry.claim(exactScope,payload))throw new Error();
      setFile(null);
      const receipt={id:payload.id,postId,parentId:payload.parentId??null};
      if(!await commentAttachmentReceipts.remember(exactScope,receipt)){
        const earlier=commentAttachmentReceipts.peek(exactScope,postId);
        if(earlier&&earlier.id!==receipt.id)retry.finish(exactScope,payload.id);
        throw new Error("Restart recovery was not saved");
      }
      if(!current()||retry.get(exactScope)?.id!==payload.id)throw new Error();
      const response = await fetch("/api/hoopfeed/comment-attachment", {
        method: "POST", credentials: "omit", redirect: "error", cache: "no-store",
        body: form, headers: {Authorization: scope.bearer}, signal: controller.signal,
      });
      const outcome = await commentAttachmentOutcome(response);
      await assertCurrentScope(scope);
      if (!current() || retry.get(exactScope)?.id!==payload.id) throw new Error();
      setResult(outcome); setMessage(commentAttachmentMessage[outcome]);
      if (outcome === "committed" || outcome === "rejected") {
        await commentAttachmentReceipts.forget(exactScope,receipt);
        retry.finish(exactScope,payload.id);
        if (!current()) return;
        if (outcome === "committed") onCommitted(payload.text, payload.parentId);
      }
    } catch { if(mounted.current)setMessage(commentAttachmentMessage.unavailable); }
    finally { clearTimeout(timeout); if (request.current === controller) { request.current = null; if(mounted.current)setBusy(false); } }
  }
  async function checkRestartReceipt() {
    if(!restartReceipt||!retryScope||!awaitingReceipt||busy||disabled||request.current||document.visibilityState!=="visible")return;
    const controller=new AbortController();request.current=controller;setBusy(true);
    const timeout=setTimeout(()=>controller.abort(),12_000);
    const current=()=>mounted.current&&!controller.signal.aborted&&document.visibilityState==="visible";
    try {
      const auth=await verified();
      if(!auth||auth.owner!==owner||sessionIdOf(auth.bearer.slice("Bearer ".length))!==retryScope.session||!current())throw new Error();
      await assertCurrentScope(auth);
      if(!current())throw new Error();
      const response=await fetch("/api/hoopfeed/comment-attachment/receipt",{method:"POST",redirect:"error",cache:"no-store",
        credentials:"omit",headers:{Authorization:auth.bearer,"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({postId:restartReceipt.postId,parentId:restartReceipt.parentId,requestId:restartReceipt.id})});
      const outcome=await attachmentReceiptOutcome(response);
      await assertCurrentScope(auth);
      if(!current())throw new Error();
      if(outcome==="committed"){
        await commentAttachmentReceipts.forget(retryScope,restartReceipt);
        if(!current())return;
        setMessage("Comment published.");onRecovered();return;
      }
      setMessage(outcome==="pending"?"Safety review is still pending. Check again later.":"Could not confirm this submission. Check the comments before starting another.");
    }catch{if(mounted.current)setMessage("Could not confirm this submission. Check the comments before starting another.");}
    finally{clearTimeout(timeout);if(request.current===controller){request.current=null;if(mounted.current)setBusy(false);}}
  }
  return (
    <div className="hc-feed-comment-attachment">
      {checkingRestore?<button type="button" onClick={restore}>Restore pending attachment</button>:awaitingReceipt?<button type="button" disabled={busy||disabled} onClick={()=>void checkRestartReceipt()}>{busy?"Checking status…":"Check attachment status"}</button>:!file ? <div>
        <div role="group" aria-label="Comment attachment" style={{display:"flex",flexWrap:"wrap",gap:6,alignItems:"center"}}>
          {([["photo","Photo"],["gif","GIF"],["sticker","Sticker"]] as const).map(([value,label])=>
            <button key={value} type="button" disabled={disabled} aria-pressed={kind===value}
              style={{borderRadius:20,minHeight:40,padding:"0 12px",border:"1px solid currentColor",
                fontWeight:kind===value?700:400,opacity:kind===value?1:0.75}}
              onClick={()=>setKind(value)}>{label}</button>)}
          <button type="button" disabled={disabled} style={{minHeight:40,borderRadius:20,padding:"0 12px"}} onClick={() => input.current?.click()}>Choose {kind==="gif"?"GIF":kind}</button>
        </div>
        <small>Supported images up to 2 MB.</small>
        <input ref={input} type="file" hidden accept={COMMENT_ATTACHMENT_ACCEPT[kind]} onChange={event => {
          const selected = event.target.files?.[0]; event.target.value = "";
          if (!selected) return;
          if (!commentAttachmentAllowed(kind, selected.type, selected.size)) { setMessage("Choose a supported image under 2 MB."); return; }
          setFile(selected); setResult(null); setMessage("");
        }} />
      </div> : <div style={{border:"1px solid currentColor",borderRadius:18,padding:12,display:"grid",gap:8,justifyItems:"start"}}>
        {preview && <img src={preview} alt="Selected comment attachment" style={{display:"block",maxWidth:"100%",width:240,height:140,objectFit:"contain",borderRadius:12}}/>}
        <p>{attachmentKind === "gif" ? "GIF" : attachmentKind === "sticker" ? "Sticker" : "Photo"} selected</p>
        <input aria-label="Write a comment with attachment" value={caption} maxLength={1000}
          disabled={busy || !!attempt} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
          onChange={event => onText(event.target.value)} />
        <button type="button" disabled={busy || disabled || !caption.trim() || result === "conflict"}
          onClick={() => void submit()}>{busy ? "Checking safety…" : attempt ? "Check again" : "Send with attachment"}</button>
        {!attempt && <button type="button" disabled={busy} onClick={() => { setFile(null); setMessage(""); }}>Remove attachment</button>}
        {attempt && <p>{attempt.parentId ? "Your original reply" : "Your original comment"} is awaiting confirmation.</p>}
      </div>}
      {!!message && <p role="status">{message}</p>}
      {!checkingRestore && !awaitingReceipt && !file && children}
    </div>
  );
}

export function HoopFeedCommentAttachmentComposer({ enabled, ...props }: Parameters<typeof EnabledAttachmentComposer>[0] & { enabled: boolean }) {
  return enabled ? <EnabledAttachmentComposer {...props}/> : <>{props.children}</>;
}
