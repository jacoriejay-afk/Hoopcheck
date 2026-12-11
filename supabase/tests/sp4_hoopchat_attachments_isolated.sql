-- SP-4 rehearsal: run AFTER supabase/migrations/20261210130000_sp4_hoopchat_attachments_voice.sql
-- has been applied to the disposable 'rehearsal' database. One transaction,
-- rolled back at the end.
begin;
do $guard$ begin
  if current_database() <> 'rehearsal' then
    raise exception 'Only the disposable rehearsal database is permitted';
  end if;
  if not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'player_contact_messages'
      and column_name = 'attachment_path') then
    raise exception 'SP-4 migration has not been applied';
  end if;
end $guard$;

-- Fixture-only: the schema export does not carry Supabase's platform grant
-- of auth.uid() to the API roles; production has it. Restored here so RLS
-- evaluation matches production behaviour.
grant execute on function auth.uid() to authenticated, anon;
grant execute on function auth.jwt() to authenticated, anon;

insert into auth.users(id, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"chat_sender","account_type":"player","position":"PG","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"chat_peer","account_type":"player","position":"SG","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb)
on conflict (id) do nothing;
-- The export carries no column default for auth.users.role; production
-- Supabase sets 'authenticated'. Match it for the fixture users.
update auth.users set role = 'authenticated'
  where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');

-- The production restrictive policies (deletion freeze) require a live
-- auth session whose id matches the JWT session_id claim; fixture both.
insert into auth.sessions(id, user_id) values
  ('99999999-9999-4999-8999-999999999991', '11111111-1111-4111-8111-111111111111'),
  ('99999999-9999-4999-8999-999999999992', '22222222-2222-4222-8222-222222222222')
on conflict (id) do nothing;

insert into public.player_contact_requests(id, requester_id, player_id, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '11111111-1111-4111-8111-111111111111',
   '22222222-2222-4222-8222-222222222222', 'accepted');

-- Constraint discipline (as owner; constraints apply to every role).
do $assert$ begin
  -- text-only still works and defaults to approved
  insert into public.player_contact_messages(id, request_id, sender_id, body) values
    ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
     'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
     '11111111-1111-4111-8111-111111111111', 'hello');
  if (select moderation_status from public.player_contact_messages
      where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') <> 'approved' then
    raise exception 'text message did not default to approved';
  end if;
  -- attachment-only message (empty body) is allowed
  insert into public.player_contact_messages(
    id, request_id, sender_id, body, attachment_path, attachment_mime,
    attachment_size_bytes, attachment_kind, moderation_status) values
    ('cccccccc-cccc-4ccc-8ccc-cccccccccccc',
     'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
     '11111111-1111-4111-8111-111111111111', '',
     'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg',
     'image/jpeg', 2048, 'image', 'pending');
  -- bad mime rejected
  begin
    insert into public.player_contact_messages(
      request_id, sender_id, body, attachment_path, attachment_mime,
      attachment_size_bytes, attachment_kind, moderation_status) values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       '11111111-1111-4111-8111-111111111111', '',
       'x/y.exe', 'application/x-msdownload', 10, 'file', 'pending');
    raise exception 'bad mime was accepted';
  exception when check_violation then null;
  end;
  -- oversize rejected
  begin
    insert into public.player_contact_messages(
      request_id, sender_id, body, attachment_path, attachment_mime,
      attachment_size_bytes, attachment_kind, moderation_status) values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       '11111111-1111-4111-8111-111111111111', '',
       'x/y.jpg', 'image/jpeg', 26214401, 'image', 'pending');
    raise exception 'oversize attachment was accepted';
  exception when check_violation then null;
  end;
  -- voice without duration rejected; voice with duration accepted
  begin
    insert into public.player_contact_messages(
      request_id, sender_id, body, attachment_path, attachment_mime,
      attachment_size_bytes, attachment_kind, moderation_status) values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       '11111111-1111-4111-8111-111111111111', '',
       'x/y.m4a', 'audio/m4a', 100, 'voice', 'pending');
    raise exception 'voice without duration was accepted';
  exception when check_violation then null;
  end;
  insert into public.player_contact_messages(
    id, request_id, sender_id, body, attachment_path, attachment_mime,
    attachment_size_bytes, attachment_kind, attachment_duration_ms, moderation_status) values
    ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',
     'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
     '11111111-1111-4111-8111-111111111111', '',
     'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/dddddddd-dddd-4ddd-8ddd-dddddddddddd.m4a',
     'audio/m4a', 4096, 'voice', 3000, 'pending');
end $assert$;

-- RLS: the recipient cannot see the pending attachment; the sender can.
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"99999999-9999-4999-8999-999999999992","aal":"aal1"}';
do $assert$ begin
  if exists (select 1 from public.player_contact_messages
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'recipient saw a pending attachment';
  end if;
  if not exists (select 1 from public.player_contact_messages
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') then
    raise exception 'recipient could not see a text message';
  end if;
  -- recipient cannot self-send an attachment pre-approved
  begin
    insert into public.player_contact_messages(
      request_id, sender_id, body, attachment_path, attachment_mime,
      attachment_size_bytes, attachment_kind, moderation_status) values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       '22222222-2222-4222-8222-222222222222', '',
       'x/y.jpg', 'image/jpeg', 10, 'image', 'approved');
    raise exception 'self-approved attachment insert was allowed';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"99999999-9999-4999-8999-999999999991","aal":"aal1"}';
do $assert$ begin
  if not exists (select 1 from public.player_contact_messages
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' and moderation_status = 'pending') then
    raise exception 'sender could not see own pending attachment';
  end if;
end $assert$;
reset role;

-- Moderation approval (performed here by the database owner, standing in for
-- the server moderation path) makes the attachment visible to the recipient.
update public.player_contact_messages set moderation_status = 'approved'
  where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"99999999-9999-4999-8999-999999999992","aal":"aal1"}';
do $assert$ begin
  if not exists (select 1 from public.player_contact_messages
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'recipient could not see approved attachment';
  end if;
end $assert$;
reset role;

rollback;
