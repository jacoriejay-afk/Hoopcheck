// Exercise the repaired sponsor projection against the installed column shape.
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../../supabase/candidates/account_export_v10_sponsor_projection_repair_review_only.sql",import.meta.url),"utf8");
const matches=[...source.matchAll(/SELECT 'sponsor_inquiries'::text,to_jsonb\(r\) FROM \([\s\S]*?\) r(?=\n UNION ALL)/g)];
if(matches.length!==1||!matches[0][0].includes("FROM public.sponsor_inquiries WHERE user_id=p_owner"))throw Error("Unexpected sponsor projection");
const owner="00000000-0000-0000-0000-000000000001",other="00000000-0000-0000-0000-000000000002";
const projection=matches[0][0].replace("public.sponsor_inquiries","pg_temp.sponsor_inquiries").replace(/\bp_owner\b/g,"'"+owner+"'::uuid");
console.log(`BEGIN;
CREATE TEMP TABLE sponsor_inquiries(id uuid,user_id uuid,type text,message text,created_at timestamptz);
INSERT INTO sponsor_inquiries VALUES
 ('00000000-0000-0000-0000-000000000011','${owner}','fixture','own',now()),
 ('00000000-0000-0000-0000-000000000012','${other}','fixture','other',now());
CREATE TEMP TABLE projected(section,payload) AS ${projection};
DO $test$ BEGIN
 IF (SELECT count(*) FROM projected)<>1
 OR NOT EXISTS(SELECT FROM projected WHERE section='sponsor_inquiries' AND payload->>'message'='own' AND NOT (payload ? 'status'))
 THEN RAISE EXCEPTION 'Sponsor projection contract failed'; END IF;
END $test$;
ROLLBACK;`);
