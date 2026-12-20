# December 20 Creator Studio replay (source-only)

Baseline when this work started: main `1da8ed1880a478767b0cb1b94fa96f3041eb5b1d`. No EAS build flag, production switch, provider call, migration, deployment, OTA or store change is part of this candidate.

| # | Source evidence and limit | Activation | Physical iPhone |
|---|---|---|---|
| 1 | Studio has separate draft and Reel section boundaries. Reel status snapshots store only owner-bound expiring IDs and states in SecureStore; offline images and content grants are excluded. Revoked or unverified sessions never read private drafts. First-ever offline boot with no valid security proof is not an accepted scenario. | Not deployed | Pending |
| 2 | One Create and two grids; no pinned identity, Studio form, or separate workspace body. Edit Profile links to the existing signed showcase editor. | Not deployed | Pending |
| 3 | Create opens the video-only HoopCam path, Save returns to Studio, and an exact saved draft resumes the same editor and an honest Post gate. Existing Reel rows open playback or individual management details. The new direct-to-Reels dispatch is **not connected**: current submission intake requires an approved HoopFeed source; this candidate neither bypasses that nor submits a public Feed post as a side effect. | Not deployed; no new dispatch | Pending |
| 4 | One rights checkbox on the draft publish step. Post remains disabled while direct draft posting is closed, regardless of checked state. | Not deployed | Pending |
| 5 | Authorized native playback uses a full-screen modal with vertical navigation, single-tap pause and exclusive double-tap Check. Four primary rail actions; moderation and audio remain reachable in overflow. Empty and access states are separate from the player. | Not deployed | Pending |
| 6–7 | Prioritized single conversation status; own account excluded from signed member search; self requests and conversations denied before dispatch. | Not deployed; DM flags unchanged | Pending |
| 8 | Reel drafts return to the existing full video edit path. Already available video fit/fill, look, text, stickers and trim are reused. No new video crop renderer or provisional editor. | Not deployed | Pending |
| 9–10 | Header/content/four primary actions, with secondary and safety controls under Post options. An empty Feed says “No posts yet.” Caught up follows the last actually viewed eligible row and is inline, not above content. | Not deployed | Pending |
| 11 | Root dock unmounted for the full camera route, not simply styled transparent. | Not deployed | Pending |
| 12 | One inbox title. Requests tab only appears where the existing feature is already eligible. | Not deployed; DM flags unchanged | Pending |

Replay on a physical iPhone in Warm, Asphalt Standard and Asphalt Light, using the exact installed SHA. Use only real account/receipt values. Check offline Studio after verified use, video capture to exact draft to Post gate, the three playback gestures on independently approved playable media, self-search and one conversation status, and empty/real Feed cards and dock clearance. No physical acceptance or speed numbers come from CI.

### Existing approved source and direct draft are distinct

This candidate preserves submission of a specific, eligible existing HoopFeed video from its details view. It needs separate Reel consent and exactly the server-returned source; local-only drafts cannot dispatch that mutation. This does not upload Studio drafts to HoopFeed or turn the draft's Post button on.

Before opening direct Studio submission, use a separate owner-private source whose request and provider job do not depend on a Feed post. Prove same-owner access, repeat-safe receipt, moderation/rights denial, catalog gating, revocation/erasure and signed playback of an explicitly accepted clip in isolation. The existing reviewed worker and publication records are tied to a Feed source; changing the client alone cannot prove any of those. Retain the private draft on every held or unconfirmed outcome.

Video stability: the composer and cover picker share the existing single native-player lifetime. Recheck rapid cover open/close and replacement, going Back while loading, and background/foreground on the iPhone. Passing the source tests is not that acceptance.
