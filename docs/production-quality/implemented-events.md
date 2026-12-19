# Implemented web product event

| Event | Trigger | Storage | Properties | Clients |
| --- | --- | --- | --- | --- |
| `page_view` | The allowlisted signed-in route is still active after 1.2 s | Existing first-party Supabase analytics_events | Existing authenticated account key for owner/RLS cohort calculation; canonical broad public surface only (the UUID is not stored), fixed `source=web` | Web only |

No event is sent for private, unreviewed, or unknown routes. `touch_last_seen` is
separate operational activity, not a product event or conversion. The owner
research view remains a gated proxy; it is not install-to-first-value, retention,
adoption, search quality, or a Feed session measure. Historical raw-path rows and
the existing row-read policy are unchanged by this source patch and need separate
retention and access review. This does not imply iOS/Android instrumentation,
a production rollout, or any measured funnel.
