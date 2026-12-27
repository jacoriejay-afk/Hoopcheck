// Review only. Separate exact isolated-origin adapter; never connects to a database.
// Preserve main production composer and all six producer/two privacy hook candidates.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const root=new URL("../",import.meta.url);
const pinned={
  "supabase/candidates/notification_isolated_origin_preflight_review_only.sql":"824e321e4729f27eb1fd949edb8f234bfbafc93f93091d56854ea191ca0790ec",
  "supabase/migrations/20261114130000_hoopfeed_organization.sql": "890ba5abefc81d77fdc4093e7dcd85baff9c27331c326f9ad079008d508b1972",
  "supabase/candidates/tests/fixtures/private_chat_push_installed_20261226.fixture.sql": "73874b8a3cf21b85df255064c054774c900ce47e7016981e0c54132c5cbf1136",
  "supabase/candidates/dm2_in_app_notice_dark_review_only.sql": "e7cd06efb007786ba523bf54d3e16c322eacb6dbec994757db38607defd857a9"
};
export const isolatedBefore=()=>body(readPinned("supabase/candidates/notification_isolated_origin_preflight_review_only.sql"));
const pairs=[
  [
    "87f93b2213e75504f5ddbe3924f56586",
    "dcbf3c53ecc27e6df6bb8d749ea3ad22",
    1
  ],
  [
    "ee511a0b29c4a1f678aa56677bff4b78",
    "b3b39e32c3edd93518cd6ec4f0697014",
    3
  ],
  [
    "2050d01d2cabebef904e0aa850b5c2dd",
    "3cea672e47f1b9c0e36a7804b8084aab",
    2
  ],
  [
    "5687b78b297d93f10196c25e33db36c5",
    "a77a1c4cf7943f22f943bcae8fe911d7",
    1
  ],
  [
    "bf68707b0e8e961e48bc8f186a3e65b9",
    "35d7036e295da04af7802f6a8246487f",
    2
  ],
  [
    "f6ea37f5ba2f8ab667c2223119d64e6a",
    "77e94576e9f26a1e16fc921a945acb0e",
    1
  ]
];
const readPinned=path=>{const b=readFileSync(new URL(path,root));assert.equal(createHash("sha256").update(b).digest("hex"),pinned[path],"pinned prerequisite changed: "+path);return b.toString("utf8")};
function replaceExactly(s,from,to,count){assert.equal(s.split(from).length,count+1,"exact isolated origin occurrence drift: "+from.slice(0,80));return s.split(from).join(to);}
function body(s){assert.equal((s.match(/^BEGIN;$/gm)||[]).length,1);assert.equal((s.match(/^ROLLBACK;$/gm)||[]).length,1);assert.doesNotMatch(s,/^COMMIT;$/m);assert.match(s,/ROLLBACK;\s*$/);return s.replace(/^BEGIN;\n/m,"").replace(/ROLLBACK;\s*$/,"");}
export function adaptReviewedSql(source){
 let s=body(source);
 for(const [old,replacement,n] of pairs)s=replaceExactly(s,"IS DISTINCT FROM '"+old+"'","IS DISTINCT FROM '"+replacement+"'",n);
 s=replaceExactly(s,"IF a='92f7b69a06a0342dc8d023e84f37e399' AND b='7d34263290816772c2bb32a89aedd139' THEN","IF a='7f2721560de03908e105bc109312a6d2' AND b='7d34263290816772c2bb32a89aedd139' THEN",2);
 // Both V5/V9 exact production hashes are now the exact isolated source bodies after reviewed V9 prerequisites. No worker hook substitutions.
 return s;
}
export function prerequisiteSlices(read=readPinned){
 const feed=read("supabase/migrations/20261114130000_hoopfeed_organization.sql");
 const marker="create function private.hoopfeed_can_read_post_author";assert.equal(feed.split(marker).length,2);
 let slice=feed.slice(feed.indexOf(marker));assert.match(slice,/^create function private\.hoopfeed_can_read_post_author/);assert.match(slice,/\);\s*$/);
 slice=replaceExactly(slice,"revoke all on function private.hoopfeed_can_read_post_author(uuid, boolean) from public, anon;","revoke all on function private.hoopfeed_can_read_post_author(uuid, boolean) from public, anon, authenticated, service_role;",1);
 const push=read("supabase/candidates/tests/fixtures/private_chat_push_installed_20261226.fixture.sql");
 const end="\n\nCREATE OR REPLACE FUNCTION hoopcheck_push_private.queue_group_notice()";assert.equal(push.split(end).length,2);const muted=push.split(end)[0];assert.match(muted,/^CREATE OR REPLACE FUNCTION hoopcheck_push_private\.eligible\(/);assert.match(muted,/ps\.muted/);
 const dm=read("supabase/candidates/dm2_in_app_notice_dark_review_only.sql");
 const expressions=[...dm.matchAll(/AND conname='(notifications_(?:notification_type|target_type)_check)'\n AND pg_get_constraintdef\(oid\)='((?:''|[^'])*)'\)/g)];
 assert.equal(expressions.length,2);
 const checks=expressions.map(([,name,expr])=>"ALTER TABLE public.notifications DROP CONSTRAINT "+name+";\nALTER TABLE public.notifications ADD CONSTRAINT "+name+" "+expr.replaceAll("''","'")+";").join("\n");
 return slice+"\n"+muted+"\n"+checks+"\n";
}
export function composeIsolatedReview(){
 const reviewed=execFileSync(process.execPath,[fileURLToPath(new URL("scripts/compose-notification-worker-hooks-review.mjs",root)),"--print-review-only"],{encoding:"utf8",maxBuffer:4*1024*1024});
 const result="-- REVIEW ONLY: exact isolated Test origin; separate owner-approved rehearsal and commit required.\n-- No production or signed fixture activation/grants.\nBEGIN;\n"+isolatedBefore()+prerequisiteSlices()+adaptReviewedSql(reviewed)+"\nROLLBACK;\n";body(result);return result;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv[2]==="--check"){assert.equal(composeIsolatedReview(),composeIsolatedReview());console.log("PASS exact isolated prerequisite sources, deterministic adapter and rollback bundle (structural only)");}
 else if(process.argv[2]==="--print-review-only")process.stdout.write(composeIsolatedReview());
 else throw Error("Choose --check or --print-review-only. No execution mode.");
}
