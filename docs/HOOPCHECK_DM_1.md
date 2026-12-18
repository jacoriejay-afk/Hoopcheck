# DM-1: Free basic HoopChat messages

Jacorie approved basic text-only one-to-one messages across member types. These conversations are separate from paid professional connections. Starting a DM does not accept a player contact request, unlock career history, or change any paid feature. If a pair already has an accepted legacy conversation, its existing HoopChat thread is reused instead of opening a new basic DM. Pending and declined contacts are not auto-accepted.

The website and native existing Messages route have a Direct Messages mode and a New Message member search. Existing player profiles have a Message entry where visible. In the new mode the current authenticated session and account govern all reads, search, writes, receipts, blocks and reports; no client can access the underlying tables. Private/suspended accounts are not discoverable for new conversations. Bilateral blocks take effect on the server and cause participants to re-read access; history is hidden on both sides under the existing global block policy. In-app unread comes from verified server totals. Realtime carries only member-scoped invalidation signals, with foreground/reconnect re-read and a timed fallback; no push was added.

Each send is optimistic with one caller-generated UUID, a verified server receipt, and explicit Retry using the same UUID. Failed drafts are retained only in the current logged-in view's memory; after loss of connection, no new message is queued silently. Links are tappable HTTP(S), without unfurls. Composer and database enforce the text limit; no attachments, calls, group DMs, reactions or typing were added.

## Release hold

- The SQL is a reviewed **candidate**, not an applied migration. It installs with the server switch **off** and the web/native client switches are default off (NEXT_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED / EXPO_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED).
- Before activation: reconcile the candidate on the actual schema and account-data export and deletion/retention scope; verify signed two-account Fan/Player access, realtime delivery, badge/mark-read, bilateral block/report, throttling, and lost-response idempotency. No production DB changes, preview deployment, paid build, OTA, or submission are part of this source package.
- The isolated Postgres test sets the server switch only in a disposable database and exercises the authenticated RPCs, existing consent, privacy, sending, cursors, unread, signal, block/report, and deletion boundary. The mobile contracts exercise the client’s RPC shape and retry identity.
