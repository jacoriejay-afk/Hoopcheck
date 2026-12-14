-- SP-4 completion: HoopChat attachment moderation queue.
-- The SP-4 migration (20261210130000) defined the moderation states, the
-- pending-before-visible visibility rule and the private bucket, but no
-- moderator path: no policy let a moderator read a pending attachment and
-- no function let one decide it, so pending attachments could never be
-- approved. This migration adds exactly that path, scoped as narrowly as
-- the existing model allows:
--   * Moderators (public.admin_roles via the existing
--     public.is_current_user_admin_or_moderator()) can SELECT attachment
--     messages only while they are 'pending'. Decided rows fall back to
--     the participant-only policy from 20261210130000.
--   * The queue's read path is the SECURITY DEFINER function
--     public.list_pending_hoopchat_attachments, not a direct table read:
--     the pre-existing RESTRICTIVE policy post16_contact_message_block_guard
--     scopes every direct read of player_contact_messages to conversation
--     participants (the Report/Block guard), so a non-participant
--     moderator can never read the table directly no matter what
--     permissive policy exists. The definer function re-checks the
--     moderator role itself and returns pending attachments only; the
--     permissive SELECT policy above stays as defence-in-depth for any
--     future guard amendment. The storage policy likewise tests
--     pending-ness through the definer helper
--     public.hoopchat_attachment_is_pending, because its EXISTS subquery
--     against player_contact_messages would be evaluated under the same
--     participant-scoped guard. (Found by rehearsing this migration
--     against the full restored production schema, Dec 11 2026; the
--     isolated-fixture rehearsal could not see the guard.)
--   * Decisions go through public.moderate_hoopchat_attachment, a
--     SECURITY DEFINER function that re-checks the moderator role, only
--     transitions a still-pending attachment, and only to
--     'approved'/'rejected'. There is deliberately no moderator UPDATE
--     policy, so no other column (body, sender, path) can be changed
--     through this path.
--   * Moderators can read the private storage object only while its
--     message is still pending, so the queue can preview an image before
--     deciding it. Participant storage access is unchanged.
-- Ships behind the same SP-4 flags (native
-- EXPO_PUBLIC_HOOPCHAT_ATTACHMENT_MODERATION_ENABLED, default off); the
-- policies are inert for non-moderators either way.

drop policy if exists "moderators can view pending chat attachments" on public.player_contact_messages;
create policy "moderators can view pending chat attachments"
on public.player_contact_messages for select to authenticated
using (
  attachment_path is not null
  and moderation_status = 'pending'
  and public.is_current_user_admin_or_moderator()
);

create or replace function public.hoopchat_attachment_is_pending(p_path text)
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.player_contact_messages m
    where m.attachment_path = p_path
      and m.moderation_status = 'pending'
  );
$$;

revoke all on function public.hoopchat_attachment_is_pending(text) from public, anon;
grant execute on function public.hoopchat_attachment_is_pending(text) to authenticated;

drop policy if exists "hoopchat attachment moderator pending read" on storage.objects;
create policy "hoopchat attachment moderator pending read"
on storage.objects for select to authenticated
using (
  bucket_id = 'hoopchat-attachments'
  and public.is_current_user_admin_or_moderator()
  and public.hoopchat_attachment_is_pending(storage.objects.name)
);

create or replace function public.list_pending_hoopchat_attachments(p_limit integer default 50)
returns table (
  id uuid, request_id uuid, sender_id uuid, body text,
  created_at timestamp with time zone, attachment_path text,
  attachment_mime text, attachment_size_bytes integer,
  attachment_kind text, attachment_duration_ms integer,
  moderation_status text
)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_current_user_admin_or_moderator() then
    raise exception 'Admin or moderator access required';
  end if;
  return query
    select m.id, m.request_id, m.sender_id, m.body, m.created_at,
           m.attachment_path, m.attachment_mime, m.attachment_size_bytes,
           m.attachment_kind, m.attachment_duration_ms, m.moderation_status
      from public.player_contact_messages m
     where m.attachment_path is not null
       and m.moderation_status = 'pending'
     order by m.created_at asc, m.id asc
     limit greatest(1, least(coalesce(p_limit, 50), 50));
end;
$$;

revoke all on function public.list_pending_hoopchat_attachments(integer) from public, anon;
grant execute on function public.list_pending_hoopchat_attachments(integer) to authenticated;

create or replace function public.moderate_hoopchat_attachment(p_message_id uuid, p_status text)
returns table (id uuid, moderation_status text)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  updated public.player_contact_messages%rowtype;
begin
  if p_status not in ('approved', 'rejected') then
    raise exception 'Invalid moderation status';
  end if;
  if not public.is_current_user_admin_or_moderator() then
    raise exception 'Admin or moderator access required';
  end if;
  update public.player_contact_messages m
     set moderation_status = p_status
   where m.id = p_message_id
     and m.attachment_path is not null
     and m.moderation_status = 'pending'
  returning m.* into updated;
  if not found then
    raise exception 'Attachment is not pending moderation';
  end if;
  return query select updated.id, updated.moderation_status;
end;
$$;

revoke all on function public.moderate_hoopchat_attachment(uuid, text) from public, anon;
grant execute on function public.moderate_hoopchat_attachment(uuid, text) to authenticated;
