import { useEffect, useState } from "react";
import { Image, Modal, Pressable, Text, View } from "react-native";
import { Button } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { supabase } from "../../src/lib/supabase";
import { imagePreviewDecision } from "../../src/native/hoopChatAttachments";

/**
 * History rendering for one message's image attachment: an approved image
 * renders the preview; a pending/rejected/removed image renders ONLY the
 * gated placeholder label (no signed URL is ever requested for it);
 * non-image attachments render nothing here and keep the caller's existing
 * descriptor label treatment.
 */
export function MessageImageAttachment({ attachment, viewerId }: {
  attachment: Parameters<typeof imagePreviewDecision>[0];
  viewerId: string;
}) {
  const theme = useEntryTheme();
  const decision = imagePreviewDecision(attachment, viewerId);
  if (decision.type === "preview") return <AttachmentImagePreview path={decision.path} label="Photo attachment" />;
  if (decision.type === "gated") return <Text style={{ color: theme.muted, fontSize: 12 }}>{decision.label}</Text>;
  return null;
}

/**
 * SP-4 image attachment preview — thumbnail → full view.
 *
 * Callers must gate this component behind imagePreviewDecision /
 * moderatorImagePreviewDecision (hoopChatAttachments.ts): it is only ever
 * mounted for an image the viewer is allowed to see (approved in history,
 * or pending inside the moderator queue). It fetches a short-lived signed
 * URL for the private bucket object — the same pattern VoicePlaybackButton
 * uses for voice messages — and the raw storage path never leaves the app.
 */
export function AttachmentImagePreview({ path, label }: { path: string; label: string }) {
  const theme = useEntryTheme();
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => { setSource(null); setFailed(false); setFull(false); }, [path]);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { data, error } = await supabase.storage.from("hoopchat-attachments")
          .createSignedUrl(path, 120);
        if (error || !data?.signedUrl) throw Error("unavailable");
        if (live) setSource(data.signedUrl);
      } catch { if (live) setFailed(true); }
    })();
    return () => { live = false; };
  }, [path]);
  if (failed) return <Text style={{ color: theme.muted, fontSize: 12 }}>Photo unavailable.</Text>;
  if (!source) return <Text style={{ color: theme.muted, fontSize: 12 }}>Loading photo…</Text>;
  return <View style={{ gap: 6 }}>
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${label} — open full view`}
      onPress={() => setFull(true)} style={{ alignSelf: "flex-start" }}>
      <Image source={{ uri: source }} accessibilityLabel={label}
        style={{ width: 180, height: 180, borderRadius: theme.radius.card, backgroundColor: theme.chip }} />
    </Pressable>
    <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)}>
      <View style={{ flex: 1, backgroundColor: theme.background, padding: 16, gap: 12, justifyContent: "center" }}>
        <Image source={{ uri: source }} accessibilityLabel={label} resizeMode="contain"
          style={{ flex: 1, borderRadius: theme.radius.card, backgroundColor: theme.chip }} />
        <Button secondary onPress={() => setFull(false)}>Close photo</Button>
      </View>
    </Modal>
  </View>;
}
