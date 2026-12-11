// Server release flags for the SP-3 / SP-4 / AT-3 social surfaces.
// Every flag defaults OFF; a surface exists only when its env var is
// exactly "true". Client (EXPO_PUBLIC_*) flags mirror these names in
// apps/mobile/src/native, and SP-3 membership additionally requires the
// hoop_group_identity_config database row (migration-verified gate).

export function groupUuidIdentityEnabled(): boolean {
  return process.env.HOOPCHECK_GROUP_UUID_IDENTITY_ENABLED === "true";
}

export function hoopChatTypingEnabled(): boolean {
  return process.env.HOOPCHECK_HOOPCHAT_TYPING_ENABLED === "true";
}

export function hoopChatAttachmentsEnabled(): boolean {
  return process.env.HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED === "true";
}

export function hoopChatVoiceEnabled(): boolean {
  return process.env.HOOPCHECK_HOOPCHAT_VOICE_ENABLED === "true"
    && hoopChatAttachmentsEnabled();
}

export function passportShareLinksEnabled(): boolean {
  return process.env.HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED === "true";
}
