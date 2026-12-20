# Creator Studio, HoopCam, Profile and HoopFeed: 18-defect replay

Baseline: production main `f1630f7b9626f0536616f086e456786de402c802`, checked before editing. The original symptoms were recorded on Build 28. Verify the new source from a separately authorized install; repeating the old build cannot accept this candidate.

| # | Source change or finding | Production activation of this change | Physical iPhone acceptance |
|---|---|---|---|
| 1 | The compact, opaque identity bar is a non-scrolling sibling of the workspace. Scrollable bodies have opaque theme backgrounds. | Not deployed | Pending; scroll top to bottom and inspect the orange divider. |
| 2 | Opaque Studio stack options; replace the body in the same shell rather than stacking duplicate workspaces. | Not deployed | Pending; inspect the Studio-to-Reels handoff frame by frame. |
| 3 | One non-virtualized queue with stable source keys and an opaque canvas. The existing parser already rejects duplicate normalized IDs; duplicate server rows were not evidenced. | Not deployed | Pending; scroll through each queue section, checking for ghosted or doubled controls. |
| 4 | The toggle, loading/status and editable showcase content stay in normal document flow. | Not deployed | Pending; expand and collapse the editor and inspect the name field. |
| 5 | Spinner-free entry and first-preview shell, with an honest wait or error instead of an indefinite logo. Native capture controls wait for the preview-ready signal. Existing permission and account checks still run. | Not deployed | Pending; open twice, measure time to camera-ready and mark exposure. The 220 ms source timer is not a device measurement. |
| 6 | Unmount the floating dock on the camera route; the native capture modal is full screen. | Not deployed | Pending; record both camera opens, including Back. |
| 7 | One in-header Back affordance; remove the duplicate full-width body button. | Not deployed | Pending; exercise Back from the queue. |
| 8 | Put the media-rights statement and an explicit accessible checkbox in one unit; unchecked state stays ineligible for submission. | Not deployed | Pending; confirm screen-reader role/state, checking and unchecking. No provider enqueue test. |
| 9 | Explain the Reel preparation, device-local draft and paused processing separately from any authorized HoopFeed post. | Not deployed; processing and publishing unchanged | Pending; confirm the copy doesn't imply processing started. |
| 10 | Verified in code: the HoopCam video shelf keeps up to five per account; the Reel workspace has one per-account slot. Name each in the copy. | Not deployed | Pending; verify both labels. |
| 11 | Record or choose a Reel source is primary for accounts already allowed to create; loading the list is secondary. | Not deployed | Pending; check control hierarchy and an ineligible view. |
| 12 | Omit an all-unknown Profile stats module and omit unknown values; an authoritative zero is still shown. | Not deployed | Pending; inspect Profile with no verified metrics and with real metrics. |
| 13 | One shared mobile count-word helper, including own/public Profile and Check labels. | Not deployed | Pending; check real singular and plural displays; no seeded counts. |
| 14 | One membership tier pill in Studio and Profile; use verified paid entitlement only. Keep the separate collectible badge tool outside Profile identity. | Not deployed | Pending; confirm Free/Pro/Premium and a Profile bio with no injected tier. |
| 15 | Studio and Reel workspace share the same safe-area header, compact avatar/name and tier geometry. | Not deployed | Pending; compare both surfaces at the same viewport. |
| 16 | Remove generic camera shortcuts from Studio, Profile menu and Feed header; keep the center dock and contextual Story/capture routes with their existing gates. | Not deployed | Pending; count the remaining entry points and open each. |
| 17 | Shared controls no longer fade their ink and background together. Correct bundle reading ink and check palette pairs and control states with contrast math. | Not deployed | Pending; validate actual composites, gradients and any legacy custom styles on device. The automated palette audit is not a claim about every composited pixel. |
| 18 | A verified timeline stays visible; no prolonged shimmer behind the composer. A real error or bounded loading state is shown without exposing unverified cached content. | Not deployed | Pending; open the composer with cached, empty, slow and failed feed reads. |

## Contrast evidence and limits

On the active native palette, muted ink on the darkest-or-lowest-contrast supported reading pair measures at least **6.01:1** (iOS Standard), **5.30:1** (iOS Light) and **7.95:1** (iOS Warm) at full opacity. The tests calculate every shared opaque reading-surface pairing for foreground, muted and action text, paired error/success colors, and all shared button states across iOS, Android and mobile web. They check composited bundle cards separately. Bundle Light muted ink on bare canvas improves **3.79:1 → 4.82:1**; ink on orange improves **3.12:1 → 5.89:1**; background and brand orange remain unchanged.

Pure #FF5A1F cannot be body ink on white (**3.12:1**) or Warm's elevated feature accent surface (**3.38:1**). Keep that orange for brand paint and use the existing themed `accentText` or normal foreground for readable copy rather than changing the brand color. Glass and content over arbitrary imagery require a device frame/contrast sample; an opaque palette check alone does not accept them.

## Replay protocol

Use the same authorized test account and exact build provenance for Warm, Asphalt Standard and Light. Make one uninterrupted recording per mode of Studio top-to-bottom → showcase open/close → Reel workspace → full queue scroll → HoopCam open/close twice → Profile → HoopFeed composer. Verify the applicable rows against the recording, noting dates/time offsets, failed frames and measured camera-ready delays. No releases, switches or payments are part of this work order. Use the existing device verification gate; never infer acceptance from source checks or a simulator.
