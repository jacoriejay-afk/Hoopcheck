# Seat Views contract: review only, not routed

Reviewed source on main `18fcd4c155705413ffb40fddfa259bb175a051de` and production schema names/columns only (no account, attendee or location records).

- The Arena Check-in route resolves an enabled game-to-venue mapping and delegates attendance consent to a separate check-in RPC. Production `native2_arena_attestations` and decisions can support venue attendance, not a seat or section claim. Self check-in proves neither. No seat-view or venue-section catalog/evidence relation was present in the inspected production schema.
- A future pilot needs a current authoritative venue-section directory and independently verified photo-to-section provenance before saying the photo shows a verified section. Selecting a directory section does not verify where a photo was taken.
- Attendance consent is irrelevant to public use of a photo. Exact final photo + canonical venue/section need separate, optional public consent and a rights attestation; decline does not affect attendance or membership.
- The existing comment-media pipeline can inform bounded decode, orientation, metadata-stripping re-encode and generic final-image moderation. Do not place originals on public media storage. Before publication, re-decode the sanitized final image and separately confirm no visible ticket text, QR/barcodes, faces/names or private location clues. Generic image moderation alone cannot establish that proof. No free-form captions/address/seat numbers/identifiers are projected.
- Run live checks server-side on each eligible publication/delivery, bind verified review and privacy receipts to the exact final derivative, enforce request/account/abuse controls, and build real owner withdrawal plus hide/purge/export/erasure. No permanent public storage URLs or cached entitlement decisions. No claim that downloaded copies can be recalled. Withdrawal/held/revoked proof must produce no media or listing.
- The contract is not a publish gate implementation; its inputs are trusted receipts to be implemented and proved, not user assertions. Nothing adds UI, tables, storage, routing, licensing decisions, provider calls, or switches.

Offline: `node --test docs/seat-views-review/contract.test.mjs`.
