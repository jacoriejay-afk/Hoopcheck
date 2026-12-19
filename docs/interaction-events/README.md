# HoopCheck first-party interaction events (review only)

This is a vocabulary and validation test, **not** collection or a live integration.
It cannot make analytics requests. Runtime wiring, governance and owner approval are separate.

| Key | Meaning | When it must not be emitted |
| --- | --- | --- |
| `navigation.route_shown` | The authorized route actually became visible. | No prefetch, blocked route or hidden render. |
| `navigation.tab_reselected` | An eligible active tab handled top or refresh. | No cross-account event, long press or canceled tap. |
| `feed.check_feedback` | A completed Check intent acknowledged locally. | A press-down vibration is not a completed intent. |
| `feed.check_result` | The request reconciled with committed, rejected or unconfirmed outcome. | Queued or optimistic state is not a commit. |
| `feed.publish_result` | A receipt established publication or an explicit failure. | No draft, canceled capture, pending moderation misreported as published, or missing receipt misreported as failure. |
| `stories.media_displayed` | Current authorized media actually displayed in the foreground. | No signed URL request, poster load, preload or background. This is not an owner viewers list. |
| `camera.capture_result` | Capture reached an explicit completed, rejected or unconfirmed state. | Don't collect any file, background image, EXIF, permission rationale or raw error. |
| `reels.playback_result` | Authorized playback started, failed or ended. | No buffering or thumbnail counted as playback. |
| `startup.content_painted` | First real content painted. | No splash/placeholder, corrected timestamp or synthetic measurement. |

Use one event per confirmed state transition, with session-local deduplication. Context
is an enumerated surface or role-free category, never a user/session/device ID.
Use client monotonic elapsed time bucketed before collection; clocks are not event identifiers.

No content, captions, usernames, email, searches, recipients, club IDs, venue, exact
location, raw URLs/headers/exception strings, local drafts or auth credentials
may be transmitted as analytics properties. Don't record private chats or protected
story membership, minors, subscriptions, or reviews at individual level. Keep this
separate from first-party interests and from crash reporting. Do not add a vendor SDK.
Before activation require an explicit lawful purpose and first-party destination,
retention/deletion and signed permission/opt-out verification. A zero means a
confirmed count over a defined window, never silence or a missing feed.
