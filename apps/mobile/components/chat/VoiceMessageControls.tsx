import { guardNativeDeviceAction, guardNativeFileAccess } from "../../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  useAudioRecorder, useAudioRecorderState, useAudioPlayer, useAudioPlayerStatus, RecordingPresets,
  requestRecordingPermissionsAsync, setAudioModeAsync,
} from "expo-audio";
import { File } from "expo-file-system";
import { Button } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { supabase } from "../../src/lib/supabase";
import { createVoiceSession } from "../../src/native/hoopChatVoice";
import type { AttachmentDescriptor } from "../../src/native/hoopChatAttachments";

/**
 * SP-4 voice messages — device controls over the hoopChatVoice boundary.
 * Recording uses expo-audio (SDK 54 standard; named in hoopChatVoice.ts).
 * The finished recording is handed to the chat screen, which uploads it
 * through the shared attachment path (private bucket, moderation pending).
 * Playback fetches a short-lived signed URL for the private object; the raw
 * storage path never leaves the app.
 */
export function VoiceMessageControls({ disabled, onSend, onError, labels }: {
  disabled?: boolean;
  labels?: {record:string;stop:string};
  onSend: (descriptor: AttachmentDescriptor, uri: string) => void;
  onError: (message: string) => void;
}) {
  const theme = useEntryTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder);
 useForegroundHomeResetProtection(state.isRecording);
  const sessionRef = useRef(createVoiceSession({
    requestPermission: async () => (await guardNativeDeviceAction(()=>requestRecordingPermissionsAsync())).granted,
    start: async () => {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    },
    stop: async () => {
      // Read the live recorder before stop resets native timing. The callback
      // is stored once in the session and must not capture initial React state.
      const durationMs = Math.round(recorder.getStatus().durationMillis);
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw Error("The recording could not be read. Nothing was sent.");
      const info = guardNativeFileAccess(()=>new File(uri));
      return {
        uri,
        mime: "audio/m4a",
        sizeBytes: typeof info.size === "number" ? info.size : 0,
        durationMs,
      };
    },
    discard: async () => {
      try { await recorder.stop(); } catch { /* already stopped */ }
      try { if(recorder.uri?.startsWith("file://")) { const uri=recorder.uri;const file=guardNativeFileAccess(()=>new File(uri));if(file.exists)file.delete(); } } catch { /* Temporary local cache cleanup. */ }
      try { await setAudioModeAsync({allowsRecording:false}); } catch { /* OS will release recorder on unmount. */ }
    },
  }));

  useEffect(() => () => {
    if (sessionRef.current.isRecording()) void sessionRef.current.cancelRecording().catch(() => {});
  }, []);

  async function toggle() {
    try {
      if (sessionRef.current.isRecording()) {
        const descriptor = await sessionRef.current.finishRecording();
        onSend(descriptor, descriptor.uri);
      } else {
        await sessionRef.current.startRecording();
      }
    } catch (failure) {
      onError(failure instanceof Error ? failure.message : "Voice message failed.");
    }
  }

  return <View style={{ gap: 4 }}>
    <Button secondary disabled={disabled} onPress={() => void toggle()}>
      {state.isRecording ? labels?.stop ?? "Stop & send voice message" : labels?.record ?? "Record voice message"}
    </Button>
    {state.isRecording
      ? <Text style={{ color: theme.muted, fontSize: 12 }}>
          {labels?null:"Recording… "}{Math.floor((state.durationMillis ?? 0) / 1000)}s{labels?null:" · up to 5 minutes"}
        </Text>
      : null}
  </View>;
}

export function VoicePlaybackButton({ path, label }: { path: string; label: string }) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const player = useAudioPlayer(source ? { uri: source } : null);
  const status = useAudioPlayerStatus(player);
  useEffect(() => { setSource(null); setFailed(false); }, [path]);
  async function play() {
    try {
      if (!source) {
        const { data, error } = await supabase.storage.from("hoopchat-attachments")
          .createSignedUrl(path, 120);
        if (error || !data?.signedUrl) throw Error("unavailable");
        setSource(data.signedUrl);
        return;
      }
      if (status.playing) player.pause();
      else {
        if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - .1)) await player.seekTo(0);
        player.play();
      }
    } catch { setFailed(true); }
  }
  useEffect(() => { if (source) player.play(); }, [source]); // eslint-disable-line react-hooks/exhaustive-deps
  if (failed) return <Text style={{ fontSize: 12 }}>Voice message unavailable.</Text>;
  return <Button secondary onPress={() => void play()}>{status.playing ? "Pause voice message" : label}</Button>;
}
