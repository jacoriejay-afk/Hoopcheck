# iOS feature visibility and release checks

The last observed iPhone binary was Build 26 (source `e907211`). This change is source-only. It does not change any production feature flag, App Store availability, Supabase migration, or installed binary.

Explore now returns a **noninteractive build-availability message** for an exact search on a held feature whose account requirements are met. It does not offer a membership upgrade for release-disabled functionality. Ineligible features remain filtered out. Once enabled, photo HoopStories can be found in Explore by its own name and opens its existing gated HoopFeed entry. No preview content or sample listings are created.

| Feature | Evidence required before lifting its hold |
| --- | --- |
| Player Market | Native signed Premium Player and a scoped Premium recruiter, plus a denied ineligible account; repeat authorized operation and response validation on the exact candidate. The website and native transport are separate. |
| Reels discovery and submissions | Source moderation, authorized playback, private upload through Creator Studio, and provider/retention cleanup. Catalog and write gates remain separate. |
| Photo HoopStories | Real photo publication, scoped audience viewing, block/expiry checks and foreground/background return; run on the exact iPhone candidate. |
| Career Claims | Verify production claim ledger, authority and export behavior; don't confuse existing verified affiliations with the claim submission feature. |
| Team fixture proposals and club staff | Verify current production schema and club authority; test allowed and denied accounts for the same club. |
| Arena club setup | Require verified venue/issuer associations. Self check-in does not grant venue or issuer authority. |
| Premium Club Overview | Verify the current club scope and an active Premium entitlement against the production server. |

Keep existing gates server-authoritative. A simulator or passing GitHub checks cannot stand in for signed iPhone acceptance, and a source merge does not grant production rollout approval.
