import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=name=>readFileSync(new URL("../../../docs/sql/"+name,import.meta.url),"utf8");
const sql=read("build24-identity-tags-candidate.sql"),rollback=read("build24-identity-tags-rollback.sql");
test("identity tag candidate remains service-only, reference-only and consent-based",()=>{
 assert.match(sql,/enable row level security/);
 assert.match(sql,/revoke all on public.hoopfeed_identity_tags from public,anon,authenticated,service_role/);
 assert.match(sql,/primary key\(post_id,tagged_id,kind,media_index\)/);
 assert.match(sql,/state text not null default 'pending'/);
 assert.match(sql,/p_actor<>tag.tagged_id/);
 assert.match(sql,/existing_state='removed' or existing_revision is distinct from row_post.identity_tag_media_revision or existing_storage is distinct from current_storage or \(p_kind='collaboration' and existing_collaboration is distinct from row_post.collaboration_revision\) then 'unavailable'/);
 assert.match(sql,/p_actor not in\(tag.author_id,tag.tagged_id\)/);
 assert.match(sql,/p_actor in\(t.author_id,t.tagged_id\)/);
 assert.doesNotMatch(sql,/security definer/i);
 assert.equal((sql.match(/grant execute on function [^;]+ to service_role;/g)||[]).length,6);
 assert.equal((sql.match(/revoke all on function [^;]+ from public,anon,authenticated;/g)||[]).length,6);
 assert.doesNotMatch(sql,/grant (?:select|execute)[^;]+ to (?:anon|authenticated|public)\b/i);
});
test("candidate references existing eligibility, approved originals and atomic limits",()=>{
 for(const relation of ["membership_authorizations","follow_relationships","user_blocks","account_deletion_requests","feed_post_archives"])assert.ok(sql.includes("public."+relation));
 assert.match(sql,/row_post.status is distinct from 'approved'/);
 assert.match(sql,/row_post.shared_post_id is not null/);
 assert.match(sql,/row_post.post_kind='story'/);
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/created_at>=now\(\)-interval '1 minute'/);
 assert.match(sql,/row_post.video_url/);
 assert.match(sql,/row_post.image_urls/);
 assert.match(sql,/references public.feed_posts\(id\) on delete cascade/);
 assert.doesNotMatch(rollback,/drop [^;]+ cascade/i);
 for(const name of ["hoopfeed_tag_list_candidate","hoopfeed_tag_decide_candidate","hoopfeed_tag_create_candidate","hoopfeed_tag_pair_eligible","hoopfeed_identity_tags"])assert.ok(rollback.includes(name));
});

test("candidate matches production authorization and JSONB legacy media boundaries",()=>{
 assert.match(sql,/public\.membership_authorizations m/);
 assert.doesNotMatch(sql,/public\.membership_entitlements m/);
 assert.match(sql,/p\.moderation_status='normal'/);
 assert.match(sql,/jsonb_array_length\(row_post\.image_urls\)>0/);
 assert.match(sql,/jsonb_typeof\(row_post\.image_urls->\(p_index-1\)\)='string'/);
 assert.match(sql,/else p_index=1 and nullif\(row_post\.image_url,''\) is not null end/);
 assert.match(sql,/if p_kind='photo' and not coalesce\(\(/);
});

test("attachment revisions invalidate consent without privileged trigger escalation",()=>{
 assert.match(sql,/before insert or update on public.feed_posts/);
 assert.match(sql,/returns trigger language plpgsql security invoker set search_path=''/);
 assert.match(sql,/revoke all on function public.hoopfeed_tag_media_revision_guard\(\) from public,anon,authenticated,service_role/);
 assert.match(sql,/new.identity_tag_media_revision:=old.identity_tag_media_revision/);
 assert.match(sql,/\(new.image_url,new.image_urls,new.video_url\) is distinct from \(old.image_url,old.image_urls,old.video_url\)/);
 assert.match(sql,/p.identity_tag_media_revision=tag.media_revision/);
 assert.match(sql,/p.identity_tag_media_revision=t.media_revision/);
 assert.match(rollback,/drop trigger zz_identity_tag_media_revision_guard on public.feed_posts/);
 assert.match(rollback,/alter table public.feed_posts drop column identity_tag_media_revision/);
});

test("tag consent is bound to actual storage identity and object version",()=>{
 assert.match(sql,/storage_identity jsonb not null/);
 assert.match(sql,/from storage.objects o where o.bucket_id=bucket and o.name=object_name/);
 assert.match(sql,/nullif\(o.version,''\) is not null/);
 assert.match(sql,/jsonb_build_array\(o.id,o.version,extract\(epoch from o.updated_at\)\)/);
 assert.match(sql,/if current_storage is null then return 'unavailable'/);
 assert.match(sql,/public.hoopfeed_tag_storage_identity\(p\)=tag.storage_identity/);
 assert.match(sql,/public.hoopfeed_tag_storage_identity\(p\)=t.storage_identity/);
 assert.match(sql,/revoke all on function public.hoopfeed_tag_storage_identity\(public.feed_posts\) from public,anon,authenticated/);
 assert.match(rollback,/drop function public.hoopfeed_tag_storage_identity\(public.feed_posts\)/);
 assert.doesNotMatch(rollback,/(?:drop|delete from|alter table) storage\./i);
});
