-- SP-4 completion rehearsal: run AFTER
-- supabase/migrations/20261210130000_sp4_hoopchat_attachments_voice.sql AND
-- supabase/migrations/20261210132000_sp4_hoopchat_moderation_queue.sql
-- have been applied to the disposable 'rehearsal' database. One transaction,
-- rolled back at the end.
begin;
do $guard$ begin
  if current_database() <> 'rehearsal' then
    raise exception 'Only the disposable rehearsal database is permitted';
  end if;
  if not exists (select 1 from pg_proc where proname = 'moderate_hoopchat_attachment') then
    raise exception 'SP-4 moderation queue migration has not been applied';
  end if;
end $guard$;

grant execute on function auth.uid() to authenticated, anon;
grant execute on function auth.jwt() to authenticated, anon;

insert into auth.users(id, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"chat_sender","account_type":"player","position":"PG","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"chat_peer","account_type":"player","position":"SG","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb),
  ('33333333-3333-4333-8333-333333333333',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"chat_mod","account_type":"player","position":"SF","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb)
on conflict (id) do nothing;
update auth.users set role = 'authenticated'
  where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');

insert into auth.sessions(id, user_id) values
  ('99999999-9999-4999-8999-999999999991', '11111111-1111-4111-8111-111111111111'),
  ('99999999-9999-4999-8999-999999999992', '22222222-2222-4222-8222-222222222222'),
  ('99999999-9999-4999-8999-999999999993', '33333333-3333-4333-8333-333333333333')
on conflict (id) do nothing;

insert into public.admin_roles(user_id, role) values
  ('33333333-3333-4333-8333-333333333333', 'moderator')
on conflict do nothing;

insert into public.player_contact_requests(id, requester_id, player_id, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '11111111-1111-4111-8111-111111111111',
   '22222222-2222-4222-8222-222222222222', 'accepted');

insert into public.player_contact_messages(
  id, request_id, sender_id, body, attachment_path, attachment_mime,
  attachment_size_bytes, attachment_kind, moderation_status) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '11111111-1111-4111-8111-111111111111', '',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg',
   'image/jpeg', 2048, 'image', 'pending'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '11111111-1111-4111-8111-111111111111', '',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf',
   'application/pdf', 4096, 'file', 'pending'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '11111111-1111-4111-8111-111111111111', 'plain text',
   null, null, null, null, 'approved');

-- A non-moderator participant cannot see another pending queue entry beyond
-- their own rows, and cannot call the moderation RPC successfully.
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"99999999-9999-4999-8999-999999999992","aal":"aal1"}';
do $assert$ begin
  if exists (select 1 from public.player_contact_messages
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'non-moderator recipient saw a pending attachment';
  end if;
  begin
    perform public.moderate_hoopchat_attachment('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'approved');
    raise exception 'non-moderator moderation call was allowed';
  exception when raise_exception then
    if sqlerrm <> 'Admin or moderator access required' then raise; end if;
  end;
  begin
    perform public.list_pending_hoopchat_attachments(50);
    raise exception 'non-moderator queue list call was allowed';
  exception when raise_exception then
    if sqlerrm <> 'Admin or moderator access required' then raise; end if;
  end;
end $assert$;
reset role;

-- The moderator's queue (the definer list function — the direct table read
-- stays participant-scoped under the restrictive Report/Block guard, which
-- is asserted separately below) returns exactly the pending attachments,
-- not text rows and not decided rows.
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","session_id":"99999999-9999-4999-8999-999999999993","aal":"aal1"}';
do $assert$ begin
  if (select count(*) from public.list_pending_hoopchat_attachments(50)) <> 2 then
    raise exception 'moderator queue did not return both pending attachments';
  end if;
  if exists (select 1 from public.list_pending_hoopchat_attachments(50)
    where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') then
    raise exception 'moderator queue returned a non-pending text row';
  end if;
  if exists (select 1 from public.player_contact_messages
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'moderator read a message row directly, bypassing the queue path';
  end if;
  -- invalid terminal states are refused
  begin
    perform public.moderate_hoopchat_attachment('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'removed');
    raise exception 'invalid moderation status was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Invalid moderation status' then raise; end if;
  end;
  -- approve the image (the RPC returns the decided row; the queue list
  -- then no longer returns it, by design)
  perform public.moderate_hoopchat_attachment('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'approved');
  if exists (select 1 from public.list_pending_hoopchat_attachments(50)
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'moderator queue still returned a decided attachment';
  end if;
  -- a decided row can no longer be moderated again
  begin
    perform public.moderate_hoopchat_attachment('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'rejected');
    raise exception 'already-decided attachment was moderated again';
  exception when raise_exception then
    if sqlerrm <> 'Attachment is not pending moderation' then raise; end if;
  end;
  -- reject the file
  perform public.moderate_hoopchat_attachment('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'rejected');
end $assert$;
reset role;

do $assert$ begin
  if (select moderation_status from public.player_contact_messages
      where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') <> 'approved' then
    raise exception 'approval did not persist';
  end if;
  if (select moderation_status from public.player_contact_messages
      where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') <> 'rejected' then
    raise exception 'rejection did not persist';
  end if;
end $assert$;

-- After approval the recipient can see the image; the rejected file stays hidden.
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"99999999-9999-4999-8999-999999999992","aal":"aal1"}';
do $assert$ begin
  if not exists (select 1 from public.player_contact_messages
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'recipient could not see the approved attachment';
  end if;
  if exists (select 1 from public.player_contact_messages
    where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') then
    raise exception 'recipient saw a rejected attachment';
  end if;
end $assert$;
reset role;

rollback;
