# Alive & Fast D — Interaction integrity
- JS-only delta (OTA-capable only on a runtime already compatible with its native dependencies; stacked candidate still includes A's native change). No publication.
- Checks use an owner/feed-scoped row subscription. A tap displays pending state and changes the row snapshot before network I/O; unrelated row snapshots remain untouched. The server still verifies identity, permission and totals; older page reads cannot overwrite a newer mutation. If an acknowledgment is lost, roll back and verify by readback rather than retrying a potentially committed mutation.
- Comments show a sender-only moderation preview and preserve the draft on failure. Only authorized confirmations enter the published count, reply tree and actions.
- Follow and game pick controls preview intent and wait for server readback. A group join shows pending feedback without granting channel/post visibility until confirmation.
- Media frames preserve their layout through authorization, loading, error and decode; images retain their full content inside a stable ratio.
- Physical acceptance still requires a native Profiler capture while tapping Check and a throttled-network feed recording. Tests and Expo Web cannot substitute for these.
