# Account export: owned chat attachment records (v4 review only)

The existing account export worker has a new, **disabled** version: `owned-records-v4-chat-attachments`. It retains the existing owner records, attendance and private group scopes and adds sanitized metadata for attachments authored in direct and private-group messages. It returns message IDs, MIME/type, bounded sizes or voice duration, moderation state and a date. It does not provide storage paths, signed URLs, provider evidence, original bytes, or records uploaded by another participant.

The additional receipt describes only the exact attachment **metadata** scope. It records the two verified counts and explicitly sets `original_media_included=false` and `account_wide_complete=false`. A separately approved provider/media policy must cover original chat bytes, redaction, shared attachments and private third-party records. This candidate does not enable those exports or imply delivery of them.

## Deployment holds and local verification

1. Disable the existing export policy and drain queued/ready jobs. Review the current worker, owner ACL and private attachment schemas before using the v4 forward and rollback files. Both files reject the wrong worker baseline.
2. Rehearse on an isolated schema with both owner and other-member records. The worker derives ownership exclusively from the existing verified job, refuses inconsistent media ownership, waits out a busy deletion fence without taking locks in reverse order, and preserves the existing row cap plus a 16 MiB serialized record-body cap for v4. If the snapshot or exact receipt cannot be verified, the worker does not publish a partial answer. Prior scope versions keep their existing behavior.
3. The disposable GitHub fixture runs the actual v1→v4 worker and reverse comparisons. Before hosted release, get approval for exact versions and limits, a verified owner download and expiry from approved isolated Auth/Storage, and a separate disposition for provider-original media. Do not use a live account, run production SQL, or enable providers based on local tests.
