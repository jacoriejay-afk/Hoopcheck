"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { verified, assertCurrentScope } from "../lib/verified-scope";
import { COMMENT_ATTACHMENT_ACCEPT, commentAttachmentAllowed, commentAttachmentMessage, commentAttachmentOutcome, type CommentAttachmentKind, type CommentAttachmentOutcome } from "../lib/social/comment-attachment";

function EnabledAttachmentComposer({ owner, postId, parentId, text, onText, onCommitted, disabled, children }: {
  owner: string; postId: string; parentId?: string; text: string; onText: (text: string) => void;
  onCommitted: (text: string, parentId?: string) => void; disabled: boolean; children: ReactNode;
}) {
  const [kind, setKind] = useState<CommentAttachmentKind>("photo");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<CommentAttachmentOutcome | null>(null);
  const [attempt, setAttempt] = useState<{ id: string; text: string; parentId?: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const pin = useRef<Awaited<ReturnType<typeof verified>>>(null);
  const parent = useRef(parentId);
  useLayoutEffect(() => { parent.current = parentId; }, [parentId]);
  useEffect(() => {
    const interrupt = () => { if (document.visibilityState !== "visible") request.current?.abort(); };
    document.addEventListener("visibilitychange", interrupt);
    return () => {
      document.removeEventListener("visibilitychange", interrupt);
      request.current?.abort();
    };
  }, []);
  async function submit() {
    if (!file || busy || disabled || !text.trim() || request.current || result === "conflict" ||
        document.visibilityState !== "visible" || (attempt && attempt.parentId !== parentId)) return;
    const payload = attempt ?? { id: crypto.randomUUID(), text: text.trim(), parentId };
    const controller = new AbortController(); request.current = controller; setBusy(true); setMessage("Checking safety…");
    const current = () => !controller.signal.aborted && document.visibilityState === "visible" && parent.current === payload.parentId;
    try {
      const scope = pin.current ?? await verified();
      if (!scope || scope.owner !== owner || !current()) throw new Error();
      await assertCurrentScope(scope);
      if (!current()) throw new Error();
      const form = new FormData();
      form.set("postId", postId); form.set("requestId", payload.id); form.set("text", payload.text);
      form.set("kind", kind); form.set("file", file);
      if (payload.parentId) form.set("parentId", payload.parentId);
      pin.current = scope;
      setAttempt(payload);
      const response = await fetch("/api/hoopfeed/comment-attachment", {
        method: "POST", credentials: "omit", redirect: "error", cache: "no-store",
        body: form, headers: {Authorization: scope.bearer}, signal: controller.signal,
      });
      const outcome = await commentAttachmentOutcome(response);
      await assertCurrentScope(scope);
      if (!current()) throw new Error();
      setResult(outcome); setMessage(commentAttachmentMessage[outcome]);
      if (outcome === "committed" || outcome === "rejected") {
        pin.current = null;
        setAttempt(null); setFile(null);
        if (outcome === "committed") onCommitted(payload.text, payload.parentId);
      }
    } catch { setMessage(commentAttachmentMessage.unavailable); }
    finally { if (request.current === controller) { request.current = null; setBusy(false); } }
  }
  return (
    <div className="hc-feed-comment-attachment">
      {!file ? <div>
        <label>Comment attachment <select aria-label="Comment attachment" value={kind} disabled={disabled}
          onChange={event => setKind(event.target.value as CommentAttachmentKind)}>
          <option value="photo">Photo</option><option value="gif">GIF</option><option value="sticker">Sticker</option>
        </select></label>
        <button type="button" disabled={disabled} onClick={() => input.current?.click()}>Choose file</button>
        <input ref={input} type="file" hidden accept={COMMENT_ATTACHMENT_ACCEPT[kind]} onChange={event => {
          const selected = event.target.files?.[0]; event.target.value = "";
          if (!selected) return;
          if (!commentAttachmentAllowed(kind, selected.type, selected.size)) { setMessage("Choose a supported image under 2 MB."); return; }
          setFile(selected); setResult(null); setMessage("");
        }} />
      </div> : <div>
        <p>{kind === "gif" ? "GIF" : kind === "sticker" ? "Sticker" : "Photo"} selected</p>
        <input aria-label="Write a comment with attachment" value={attempt?.text ?? text} maxLength={1000}
          disabled={busy || !!attempt} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
          onChange={event => onText(event.target.value)} />
        <button type="button" disabled={busy || disabled || !text.trim() || result === "conflict" || (!!attempt && attempt.parentId !== parentId)}
          onClick={() => void submit()}>{busy ? "Checking safety…" : attempt ? "Check again" : "Send with attachment"}</button>
        {!attempt && <button type="button" disabled={busy} onClick={() => { setFile(null); setMessage(""); }}>Remove attachment</button>}
        {attempt && attempt.parentId !== parentId && <p>Return to the original reply before checking this submission.</p>}
      </div>}
      {!!message && <p role="status">{message}</p>}
      {!file && children}
    </div>
  );
}

export function HoopFeedCommentAttachmentComposer({ enabled, ...props }: Parameters<typeof EnabledAttachmentComposer>[0] & { enabled: boolean }) {
  return enabled ? <EnabledAttachmentComposer {...props}/> : <>{props.children}</>;
}
