-- SP-4: HoopChat attachments and voice messages.
-- Extends public.player_contact_messages with attachment metadata. Text-only
-- messages are unchanged. A message with an attachment enters moderation
-- ('pending') exactly like HoopFeed media: it is not visible to the other
-- participant until moderation_status = 'approved'. Voice messages are
-- attachments with kind = 'voice' plus a bounded duration.
-- Ships behind flags (server HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED /
-- HOOPCHECK_HOOPCHAT_VOICE_ENABLED, native EXPO_PUBLIC_* equivalents);
-- the columns are inert while the flags are off.

alter table public.player_contact_messages
  add column if not exists attachment_path text,
  add column if not exists attachment_mime text,
  add column if not exists attachment_size_bytes integer,
  add column if not exists attachment_kind text,
  add column if not exists attachment_duration_ms integer,
  add column if not exists moderation_status text not null default 'approved';

-- A message is text, an attachment, or both; attachment metadata must be
-- coherent and inside the published limits (mirrors the client contract in
-- apps/mobile/src/native/hoopChatAttachments.ts).
alter table public.player_contact_messages
  drop constraint if exists player_contact_messages_body_check;
alter table public.player_contact_messages
  drop constraint if exists player_contact_messages_content_check;
alter table public.player_contact_messages add constraint player_contact_messages_content_check check (
  (attachment_path is null and char_length(trim(body)) between 1 and 4000)
  or (attachment_path is not null and char_length(body) <= 4000)
);
alter table public.player_contact_messages
  drop constraint if exists player_contact_messages_attachment_check;
alter table public.player_contact_messages add constraint player_contact_messages_attachment_check check (
  (attachment_path is null and attachment_mime is null and attachment_size_bytes is null
    and attachment_kind is null and attachment_duration_ms is null)
  or (
    attachment_path is not null
    and attachment_mime in ('image/jpeg','image/png','image/webp','application/pdf','audio/m4a','audio/aac','audio/mpeg')
    and attachment_size_bytes between 1 and 26214400
    and attachment_kind in ('image','file','voice')
    and ((attachment_kind = 'voice' and attachment_duration_ms is not null
           and attachment_duration_ms between 1 and 300000)
      or (attachment_kind <> 'voice' and attachment_duration_ms is null))
    and moderation_status in ('pending','approved','rejected','removed')
  )
);
alter table public.player_contact_messages
  drop constraint if exists player_contact_messages_moderation_check;
alter table public.player_contact_messages add constraint player_contact_messages_moderation_check
  check (moderation_status in ('pending','approved','rejected','removed'));

create index if not exists player_contact_messages_moderation_idx
  on public.player_contact_messages(moderation_status, created_at)
  where attachment_path is not null;

-- Private bucket for chat attachments. Objects are addressed
-- hoopchat-attachments/<request_id>/<message_id>.<ext>; reads/writes happen
-- through the existing participant RLS on the message row plus these
-- storage policies, never through a public bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hoopchat-attachments', 'hoopchat-attachments', false, 26214400,
  array['image/jpeg','image/png','image/webp','application/pdf','audio/m4a','audio/aac','audio/mpeg'])
on conflict (id) do nothing;

drop policy if exists "hoopchat attachment participant read" on storage.objects;
create policy "hoopchat attachment participant read"
on storage.objects for select to authenticated
using (
  bucket_id = 'hoopchat-attachments'
  and exists (
    select 1 from public.player_contact_messages m
    join public.player_contact_requests r on r.id = m.request_id
    where m.attachment_path = storage.objects.name
      and r.status = 'accepted'
      and (r.requester_id = auth.uid() or r.player_id = auth.uid())
      and (m.sender_id = auth.uid() or m.moderation_status = 'approved')
  )
);
drop policy if exists "hoopchat attachment sender upload" on storage.objects;
create policy "hoopchat attachment sender upload"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'hoopchat-attachments'
  and (storage.foldername(name))[1] is not null
  and exists (
    select 1 from public.player_contact_requests r
    where r.id = ((storage.foldername(name))[1])::uuid
      and r.status = 'accepted'
      and (r.requester_id = auth.uid() or r.player_id = auth.uid())
  )
);

-- Visibility: the recipient only sees an attachment message once it is
-- approved; the sender always sees their own (including pending/rejected,
-- so the client can show its moderation state). Text-only rows keep the
-- historical behaviour because moderation_status defaults to 'approved'.
drop policy if exists "accepted participants can view messages" on public.player_contact_messages;
create policy "accepted participants can view messages"
on public.player_contact_messages for select to authenticated
using (
  exists (
    select 1 from public.player_contact_requests r
    where r.id = player_contact_messages.request_id
      and r.status = 'accepted'
      and (r.requester_id = auth.uid() or r.player_id = auth.uid())
  )
  and (sender_id = auth.uid() or moderation_status = 'approved')
);

-- Sending: an attachment message must start in moderation. A client cannot
-- self-approve an attachment.
drop policy if exists "accepted participants can send messages" on public.player_contact_messages;
create policy "accepted participants can send messages"
on public.player_contact_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.player_contact_requests r
    where r.id = player_contact_messages.request_id
      and r.status = 'accepted'
      and (r.requester_id = auth.uid() or r.player_id = auth.uid())
  )
  and (attachment_path is null or moderation_status = 'pending')
);
