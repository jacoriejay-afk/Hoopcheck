import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { readWithDeadline } from "../src/native/readDeadline";
import { attachmentLabel, moderatorImagePreviewDecision } from "../src/native/hoopChatAttachments";
import {
  hoopChatAttachmentModerationEnabled, moderateAttachment, readAttachmentModerationQueue,
  type ModerationDecision, type PendingAttachment,
} from "../src/native/hoopChatModeration";
import { AttachmentImagePreview } from "./chat/AttachmentImagePreview";

/**
 * SP-4 moderator queue for HoopChat attachments — rendered inside the
 * AdminSafetyCenter (Settings), where moderators already work. Flag-gated
 * (hoopChatAttachmentModerationEnabled, default off) and role-gated: the
 * component renders nothing unless the session re-verifies as the same
 * signed-in user AND public.is_current_user_admin_or_moderator() is true,
 * mirroring AdminSafetyCenter's verification discipline. The data path is
 * hoopChatModeration.ts: pending-only RLS reads plus the
 * moderate_hoopchat_attachment RPC for decisions.
 */
export function HoopChatAttachmentModeration({ uid }: { uid: string }) {
  const t = useEntryTheme();
  const [verified, setVerified] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [queue, setQueue] = useState<PendingAttachment[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const lock = useRef(false);
  const sessionGeneration=useRef(0);
  const mutation=useRef<AbortController|null>(null);
  const alive = useRef(false);
  useEffect(() => {
    alive.current=true;
    const {data}=supabase.auth.onAuthStateChange((event)=>{
      if(event==="INITIAL_SESSION")return;
      sessionGeneration.current++;mutation.current?.abort();mutation.current=null;lock.current=false;
      setVerified(false);setQueue(null);setNotice("");setBusy(false);setRevision(v=>v+1);
    });
    return()=>{alive.current=false;sessionGeneration.current++;mutation.current?.abort();mutation.current=null;lock.current=false;data.subscription.unsubscribe();};
  },[uid]);

  useEffect(() => {
    if (!hoopChatAttachmentModerationEnabled) return;
    let live = true;
    const generation=sessionGeneration.current;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    setVerified(false); setQueue(null); setError("");
    async function load() {
      try {
        const session = await readWithDeadline(() => supabase.auth.getSession());
        if (session.error || !session.data.session || session.data.session.user.id !== uid || !live || generation!==sessionGeneration.current || controller.signal.aborted) return;
        const token = session.data.session.access_token;
        const header = "Bearer " + token;
        const actual = await readWithDeadline(() => supabase.auth.getUser(token));
        if (actual.error || actual.data.user?.id !== uid || !actual.data.user.email_confirmed_at || !live || generation!==sessionGeneration.current || controller.signal.aborted) return;
        const role = await supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization", header).abortSignal(controller.signal);
        if (role.error || role.data !== true || !live || generation!==sessionGeneration.current || controller.signal.aborted) return;
        setVerified(true);
        if (!expanded) return;
        const rows = await readAttachmentModerationQueue(supabase, header, controller.signal);
        const after = await readWithDeadline(() => supabase.auth.getSession());
        if (!live || generation!==sessionGeneration.current || controller.signal.aborted || after.error || after.data.session?.user.id !== uid || after.data.session.access_token!==token) return;
        setQueue(rows);
      } catch {
        if (live&&generation===sessionGeneration.current) { setQueue(null); setError("Chat attachment queue could not load. Try again."); }
      } finally { clearTimeout(deadline); }
    }
    void load();
    return () => { live = false; clearTimeout(deadline); controller.abort(); };
  }, [uid, expanded, revision]);

  async function decide(item: PendingAttachment, decision: ModerationDecision) {
    if (lock.current || !verified || busy || !queue?.some(row => row.id === item.id)) return;
    lock.current = true; setBusy(true); setNotice(""); setError("");
    const controller = new AbortController();mutation.current=controller;
    const generation=sessionGeneration.current;
    const deadline = setTimeout(() => controller.abort(), 15000);
    const current=()=>alive.current&&generation===sessionGeneration.current&&mutation.current===controller&&!controller.signal.aborted;
    try {
      const before = await readWithDeadline(() => supabase.auth.getSession());
      if (before.error || !before.data.session || before.data.session.user.id !== uid || !current()) throw Error("Verify access.");
      const header = "Bearer " + before.data.session.access_token;
      const role = await supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization", header).abortSignal(controller.signal);
      if (role.error || role.data !== true || !current()) throw Error("Staff access not verified.");
      const result = await moderateAttachment(supabase, item.id, decision, header, controller.signal);
      const after=await readWithDeadline(()=>supabase.auth.getSession());
      if(!current()||after.error||after.data.session?.user.id!==uid||after.data.session.access_token!==before.data.session.access_token)throw Error("Verify access.");
      setNotice(result.moderationStatus === "approved"
        ? "Attachment approved. It is now visible to the conversation recipient."
        : "Attachment rejected. It will not be shown to the conversation recipient.");
      setQueue(rows => (rows ?? []).filter(row => row.id !== item.id));
    } catch {
      if(alive.current&&generation===sessionGeneration.current&&mutation.current===controller){setQueue(null);setNotice("Moderation action could not be confirmed. Refresh the queue before retrying.");}
    } finally {
      clearTimeout(deadline);if(mutation.current===controller){mutation.current=null;lock.current=false;if(alive.current)setBusy(false);}
    }
  }

  if (!hoopChatAttachmentModerationEnabled || !verified) return null;
  return <View style={{ gap: 8 }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} disabled={busy}
      onPress={() => setExpanded(v => !v)}
      style={{ minHeight: 48, justifyContent: "center", borderBottomWidth: 1, borderColor: t.border }}>
      <Text style={{ color: t.foreground, fontWeight: "700" }}>HoopChat attachment moderation</Text>
    </Pressable>
    {expanded ? <>
      <Text style={{ color: t.muted }}>Private chat attachments awaiting review. Approving makes the attachment visible to the conversation recipient; rejecting keeps it hidden. Review the attachment itself before deciding.</Text>
      {error ? <Text accessibilityRole="alert" style={{ color: t.foreground }}>{error}</Text>
        : !queue ? <Text accessibilityRole="progressbar" style={{ color: t.muted }}>Checking pending attachments…</Text>
        : queue.length === 0 ? <Text style={{ color: t.muted }}>No chat attachments are awaiting moderation.</Text>
        : queue.map(item => {
          const preview = moderatorImagePreviewDecision({
            attachment_kind: item.attachmentKind, attachment_mime: item.attachmentMime,
            attachment_path: item.attachmentPath, moderation_status: item.moderationStatus,
            sender_id: item.senderId, attachment_duration_ms: item.attachmentDurationMs,
          });
          const label = attachmentLabel({
            attachment_kind: item.attachmentKind, attachment_duration_ms: item.attachmentDurationMs,
            moderation_status: item.moderationStatus, sender_id: item.senderId,
          }, uid) ?? "Attachment · in review";
          return <View key={item.id} style={{ gap: 6, borderWidth: 1, borderColor: t.border, borderRadius: t.radius.card, padding: 12 }}>
            <Text style={{ color: t.foreground, fontWeight: "700" }}>{label}</Text>
            <Text style={{ color: t.muted, fontSize: 12 }}>{item.attachmentMime} · {(item.attachmentSizeBytes / 1024).toFixed(1)} KB · {new Date(item.createdAt).toLocaleString()}</Text>
            {item.body ? <Text selectable style={{ color: t.foreground }}>{item.body}</Text> : null}
            {preview.type === "preview" ? <AttachmentImagePreview path={preview.path} label="Pending photo attachment" /> : null}
            <View style={{ flexDirection: "row", gap: 16 }}>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void decide(item, "approved")} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ color: t.accent, fontWeight: "700" }}>Approve</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void decide(item, "rejected")} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ color: t.foreground, fontWeight: "700" }}>Reject</Text>
              </Pressable>
            </View>
          </View>;
        })}
      {notice ? <Text accessibilityRole="alert" style={{ color: t.foreground }}>{notice}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => setRevision(v => v + 1)} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: t.accent }}>Refresh attachment queue</Text>
      </Pressable>
    </> : null}
  </View>;
}
