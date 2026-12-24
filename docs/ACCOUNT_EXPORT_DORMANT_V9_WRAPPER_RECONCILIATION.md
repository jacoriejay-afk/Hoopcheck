# Default-dark installed V9 wrapper correction

This review-only correction is separate from D5 and the V9 release chain.
The installed public.account_export_job_v9 function remains PostgreSQL-owner
only: no anonymous, authenticated, or service role EXECUTE. Read-only Dec 24
catalog inspection found no other stored function body referencing this
held wrapper. Active V5 still uses public.account_export_job and the existing
public.run_account_export_worker, whose exact body fingerprints are pinned.
The API's separate V9 environment switch and its authenticated grant remain
held. The genuine signed V9 acceptance required by the cumulative review
document is an activation prerequisite; this correction neither grants nor
switches on V9.

The deployed held pre-#1734 body MD5 efc7ce501b118a0595b48eb3abc2048f has
a known defect: the disabled V9 policy rejects even an existing compatible
owner V5 artifact before it can be located. The corrected function body
MD5 3ddc1c410dc6f2bdbdc915b1d8f54beb is byte-identical to the already merged
#1734 definition in hoopfeed_comment_attachment_v5_bridge_review_only.sql.
Do not rerun the original cumulative installation against this live schema.

The standalone candidate:
- verifies and preserves the exact postgres owner, SECURITY DEFINER,
  empty search path and postgres-only access;
- locks both policy tables for the brief transaction so that the existing
  V5 active/V9 disabled requirement cannot change during the correction;
- refuses unfamiliar dependency bodies, effective role grants, an added
  stored caller, disabled V5 or enabled V9, before and after its exact
  one-function replacement;
- never touches jobs, export expiry, rows, ACLs, worker, scheduling, or V9
  policy; an old owner V5 job cannot be admitted as a new V9 job.

The disconnected PGlite test uses the two exact old/new wrapper bodies and
synthetic dependencies explicitly identified by their fixture-only MD5s.
It proves the actual production fingerprint guard rejects those synthetic
helpers; after substituting only their known fixture pins, it proves
catalog/grant/flag drift refusal, rollback, same-owner compatibility,
foreign and new V9 rejection, unchanged jobs/expiry and effective role
denial. This is not a signed production or full-schema acceptance.

The file is a review-only SQL candidate, not an automatic migration.
No hosted execution or activation is authorized by this source. A separate
exact production readback, verified reviewer and approved scoped installation
would be required even for the dormant correction. No V9 activation,
authenticated grant, media RPC, scheduler change or privacy approval follows
from this PR. Existing V5 natural expiry is unaffected.
