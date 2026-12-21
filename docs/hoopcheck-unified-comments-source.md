# Unified comments source candidate

This branch does not build, release, deploy, or enable anything.

Feed threads (including the Feed-backed Reel entry) use a shared native sheet with a centered header, 75% height, and a fixed keyboard-aware composer. Existing scope, drafts, moderation calls and media gates are preserved. Feed includes inline author and comment text, an author label, and a right-hand authorized Check with its stored count. Groups uses the same sheet for approved direct replies, preserves the active owner and channel, and hands Reply off to its existing channel composer.

Curated Reels and Photo Stories are not connected. Group compose parity, authoritative totals and pagination, the complete row menu, pin/hide and writer-only moderation behavior, durable exact notifications, offline idempotency and device performance remain unverified or unimplemented. Do not reuse Feed routes for unrelated IDs or bypass existing text moderation. Media publishing remains disabled. Real iPhone checks in Asphalt Standard and Light (plus a warm-theme spot check) are not replaced by syntax or source tests. No changes to game chats, DM-1, or #1555.
