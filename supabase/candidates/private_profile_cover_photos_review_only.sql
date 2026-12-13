-- Review only. Do not apply to production without authorization.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('profile-private-covers','profile-private-covers',false,750000,array['image/jpeg']::text[])
on conflict(id) do update set public=false,file_size_limit=750000,allowed_mime_types=array['image/jpeg']::text[];
-- Restrictive guard also blocks any accidentally broad legacy storage policy.
create policy private_cover_owner_guard on storage.objects as restrictive for all to public
using(bucket_id <> 'profile-private-covers' or (auth.uid() is not null and name=auth.uid()::text||'/cover.jpg' and owner_id=auth.uid()::text))
with check(bucket_id <> 'profile-private-covers' or (auth.uid() is not null and name=auth.uid()::text||'/cover.jpg' and owner_id=auth.uid()::text));
create policy private_cover_owner_read on storage.objects for select to authenticated
using(bucket_id='profile-private-covers' and name=auth.uid()::text||'/cover.jpg' and owner_id=auth.uid()::text);
create policy private_cover_owner_insert on storage.objects for insert to authenticated
with check(bucket_id='profile-private-covers' and name=auth.uid()::text||'/cover.jpg' and owner_id=auth.uid()::text);
create policy private_cover_owner_update on storage.objects for update to authenticated
using(bucket_id='profile-private-covers' and name=auth.uid()::text||'/cover.jpg' and owner_id=auth.uid()::text)
with check(bucket_id='profile-private-covers' and name=auth.uid()::text||'/cover.jpg' and owner_id=auth.uid()::text);
create policy private_cover_owner_delete on storage.objects for delete to authenticated
using(bucket_id='profile-private-covers' and name=auth.uid()::text||'/cover.jpg' and owner_id=auth.uid()::text);
commit;
