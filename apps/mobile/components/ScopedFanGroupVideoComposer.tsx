import { guardNativeFileAccess } from "../src/native/reviewRawEffects";
import { useEffect, useRef, useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";
import { File } from "expo-file-system";
import * as Crypto from "expo-crypto";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { chooseVideo, type Video } from "../src/native/mediaSelection";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { scopedMembershipAuthTransition, type GroupMembership } from "../../../lib/team-hq/scoped-group-membership.mjs";
import { validSubmissionText } from "../../../lib/team-hq/scoped-group-submission.mjs";
import { discardScopedGroupVideo, maxScopedVideoBytes, submitScopedGroupVideo, type ScopedVideoAttempt } from "../../../lib/team-hq/scoped-group-video.mjs";

const enabled = process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_VIDEO_ACCEPTED === "true";

export default function ScopedFanGroupVideoComposer({ membership }: { membership: GroupMembership }) {
  const theme = useEntryTheme();
  const [video, setVideo] = useState<Video | null>(null);
  const [caption, setCaption] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState<ScopedVideoAttempt | null>(null);
  const owner = useRef(membership.userId);
  const pending = useRef<AbortController | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const transition = scopedMembershipAuthTransition(event, owner.current, session?.user.id);
      owner.current = transition.owner;
      if (!transition.reset) return;
      generation.current++;
      pending.current?.abort();
      pending.current = null;
      setVideo(null);
      setCaption("");
      setMessage("");
      setBusy(false);
      setUncertain(null);

    });
    return () => { generation.current++; pending.current?.abort(); pending.current = null; subscription.unsubscribe(); };
  }, []);

  async function pickVideo() {
    if (busy || !!uncertain || Platform.OS === "web") return;
    const epoch = generation.current;
    setBusy(true);
    setMessage("");
    try {
      const selected = await chooseVideo();
      if (!selected || epoch !== generation.current) return;
      if (selected.type !== "video/mp4" || (selected.durationMs ?? 0) > 60000) {
        setMessage("Choose an MP4 up to 60 seconds and 50 MB.");
        return;
      }
      setVideo(selected);
    } catch (error) {
      if (epoch === generation.current) setMessage(error instanceof Error ? error.message : "The video library is unavailable.");
    } finally {
      if (epoch === generation.current) setBusy(false);
    }
  }

  async function getSession() {
    const { data, error } = await supabase.auth.getSession();
    return !error && data.session ? { userId: data.session.user.id, token: data.session.access_token } : null;
  }

  async function discard() {
    if (!uncertain || !membership.member || owner.current !== membership.userId || pending.current) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      await awaitAbortable(() => discardScopedGroupVideo({
        ...uncertain, membership, getSession, origin: process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online", signal: controller.signal,
      }), controller.signal, "Discard could not be confirmed.");
      if (pending.current !== controller) return;
      setUncertain(null);
      setMessage("Upload discarded. You can try again with the selected video.");
    } catch {
      if (pending.current === controller) setMessage("Discard could not be confirmed. If processing has started, the video will follow the normal review process.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  async function submit() {
    if (!enabled || !membership.member || owner.current !== membership.userId || pending.current || uncertain || !video || !validSubmissionText(caption)) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    let attempt: ScopedVideoAttempt | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(Error("Video upload timed out.")); }, 120000);
        }),
        (async () => {
          const bytes = await guardNativeFileAccess(()=>new File(video.uri)).arrayBuffer();
          if (bytes.byteLength !== video.size || bytes.byteLength > maxScopedVideoBytes) throw Error("Invalid MP4 size");
          const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes));
          if (controller.signal.aborted) throw Error("Canceled");
          const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
          attempt = { requestId: Crypto.randomUUID(), caption: caption.trim(), byteCount: bytes.byteLength, sha256 };
          await submitScopedGroupVideo({
            ...attempt, membership, bytes, origin: process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online",
            signal: controller.signal,
            getSession,
            upload: async (bucket, path, token, body, signal) => {
              if (signal.aborted) return null;
              const { data, error } = await supabase.storage.from(bucket).uploadToSignedUrl(path, token, body, { contentType: "video/mp4", upsert: false, cacheControl: "0" });
              return error ? null : data;
            },
          });
        })(),
      ]);
      if (pending.current !== controller) return;
      setVideo(null);
      setCaption("");

      setMessage("Video source uploaded. The group has not received a published post.");
    } catch {
      if (pending.current !== controller) return;
      setUncertain(attempt);
      setMessage(attempt ? "Video upload could not be confirmed. You can discard this attempt if processing has not started." : "Video could not be prepared. Choose an MP4 and try again.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  if (!enabled || !membership.member) return null;
  if (Platform.OS === "web") return null;
  return <View style={{gap:theme.spacing.sm}}>
    <Button secondary disabled={busy || !!uncertain} onPress={() => void pickVideo()}>{video ? "Change video" : "Choose MP4 video"}</Button>
    {video && <Text style={{color:theme.foreground}}>{(video.size / 1048576).toFixed(1)} MB selected</Text>}
    <TextInput accessibilityLabel="Video caption" value={caption} maxLength={2000} editable={!busy && !uncertain} onChangeText={setCaption} style={{minHeight:44,color:theme.foreground}} />
    <Button secondary disabled={busy || !!uncertain || !video || !validSubmissionText(caption)} onPress={() => void submit()}>{busy && !uncertain ? "Uploading…" : "Upload video for review"}</Button>
    {uncertain && <Button secondary disabled={busy} onPress={() => void discard()}>{busy ? "Discarding…" : "Discard unconfirmed upload"}</Button>}
    <Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{message}</Text>
  </View>;
}
