import { MAX_VOICE_DURATION_MS, validateAttachment, type AttachmentDescriptor } from "./hoopChatAttachments.ts";

/**
 * SP-4 HoopChat voice messages — recorder/player boundary.
 *
 * Native dependency: **expo-audio** (the Expo SDK 54 standard audio package;
 * expo-av is deprecated and is not in this app). It is declared in
 * apps/mobile/package.json by this change. Recording and playback are
 * device-only: this module defines the exact IO contract the chat screen
 * implements with expo-audio's useAudioRecorder / useAudioPlayer, and owns
 * all validation (duration/size limits, permission and state discipline) so
 * the contract is unit-testable without a device.
 *
 * A finished recording becomes an attachment descriptor with kind 'voice'
 * and flows through hoopChatAttachments.sendAttachmentMessage — same private
 * bucket, same moderation-before-visible path as every attachment.
 */
export const hoopChatVoiceEnabled =
  process.env.EXPO_PUBLIC_HOOPCHAT_VOICE_ENABLED === "true"
  && process.env.EXPO_PUBLIC_HOOPCHAT_ATTACHMENTS_ENABLED === "true";

export type VoiceRecording = {
  /** Local file uri produced by the recorder (expo-audio recording.uri). */
  uri: string;
  mime: string;
  sizeBytes: number;
  durationMs: number;
};

export type VoiceRecorderIO = {
  /** Resolves false when microphone permission is denied. */
  requestPermission: () => Promise<boolean>;
  start: () => Promise<void>;
  /** Stops recording and returns the local file facts. */
  stop: () => Promise<VoiceRecording>;
  discard: () => Promise<void>;
};

export type VoiceSession = {
  startRecording: () => Promise<void>;
  finishRecording: () => Promise<AttachmentDescriptor & { uri: string }>;
  cancelRecording: () => Promise<void>;
  isRecording: () => boolean;
};

export function createVoiceSession(io: VoiceRecorderIO): VoiceSession {
  let recording = false;
  let startedAt = 0;
  return {
    async startRecording() {
      if (!hoopChatVoiceEnabled) throw Error("Voice messages are unavailable in this app version.");
      if (recording) throw Error("Already recording.");
      if (!(await io.requestPermission())) {
        throw Error("Microphone permission is needed to record a voice message.");
      }
      await io.start();
      recording = true;
      startedAt = Date.now();
    },
    async finishRecording() {
      if (!recording) throw Error("No voice recording in progress.");
      recording = false;
      const file = await io.stop();
      if (!file || typeof file.uri !== "string" || !file.uri.startsWith("file://")) {
        throw Error("The recording could not be read. Nothing was sent.");
      }
      // Trust the recorder's duration when present; fall back to wall clock,
      // then enforce the shared limits either way.
      const durationMs = Number.isInteger(file.durationMs) && file.durationMs > 0
        ? file.durationMs : Date.now() - startedAt;
      const descriptor = validateAttachment({
        mime: file.mime || "audio/m4a", sizeBytes: file.sizeBytes, durationMs,
      });
      if (descriptor.kind !== "voice") throw Error("The recording is not a voice file. Nothing was sent.");
      return { ...descriptor, uri: file.uri };
    },
    async cancelRecording() {
      if (!recording) return;
      recording = false;
      await io.discard();
    },
    isRecording: () => recording,
  };
}

export { MAX_VOICE_DURATION_MS };
