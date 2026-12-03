import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("reservation stays read-only for queue claims; unique insert is the concurrency boundary",()=>{
 const staging=read("../../supabase/candidates/native2_verification_staging_review_only.sql");
 const queue=read("../../supabase/candidates/native2_verification_processing_jobs_review_only.sql");
 assert.match(staging,/GRANT SELECT,INSERT ON public.native2_verification_staging_reservations TO service_role/);
 const claim=queue.split("CREATE FUNCTION public.claim_native2_verification_processing")[1].split("CREATE FUNCTION public.finish_native2_verification_processing")[0];
 assert.doesNotMatch(claim,/FOR UPDATE|GRANT UPDATE|SKIP LOCKED/);
 assert.match(queue,/reservation_id uuid PRIMARY KEY/);
 assert.match(queue,/claim_id uuid NOT NULL UNIQUE/);
 assert.match(claim,/ON CONFLICT DO NOTHING;\s+IF NOT FOUND THEN RETURN NULL/);
 assert.match(claim,/native2_verification_processing_allowed\(s.id\)/);
});
