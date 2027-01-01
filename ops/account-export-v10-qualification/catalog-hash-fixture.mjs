// Ensure the strict catalog fence admits exactly the repaired account projection.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const read=name=>readFileSync(new URL("../../supabase/candidates/"+name,import.meta.url),"utf8");
const projection=read("account_export_v10_sponsor_projection_repair_review_only.sql");
const catalog=read("account_export_v10_catalog_hash_repair_review_only.sql");
const signature="CREATE OR REPLACE FUNCTION hoopcheck_export_private.account_records_v10_owned";
const start=projection.indexOf(signature),marker="AS $function$",bodyStart=projection.indexOf(marker,start)+marker.length;
const end=projection.indexOf("$function$;",bodyStart);
if(start<0||end<0)throw Error("Missing projection definition");
const hash=createHash("md5").update(projection.slice(bodyStart,end)).digest("hex");
if(!catalog.includes("('hoopcheck_export_private.account_records_v10_owned(text,uuid)','"+hash+"')")
 ||catalog.includes("('hoopcheck_export_private.account_records_v10_owned(text,uuid)','75fd1e5122fbb59b31979ac87072cc45')"))
 throw Error("Catalog projection hash mismatch");
console.log("V10 catalog projection hash matches");
