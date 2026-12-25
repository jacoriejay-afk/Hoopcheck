import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Disposable rehearsal for the feed-comment erasure candidate. Fixture
// surface only: stub deletion state plus the comment tables with the real
// FK actions the disposition rests on (post CASCADE, reply-parent
// ON DELETE SET NULL (parent_id)), the checks and inline-attachment
// tables, and journal teardown stubs carrying the same signatures and
// failure contract as hoopfeed_comment_attachment_privacy_review_only.sql,
// then load the real candidates and drive them through their public
// wrappers. The author FK is deliberately not stubbed: the unverified
// profile cascade is the mechanism under replacement, so absence must be
// proven by the step itself, never by a fixture cascade. PGlite resolves
// via FC_PGLITE (the CI fixture workflow installs it into the runner temp
// dir, dm2 pattern) or the package name when dev dependencies are present.
const { PGlite } = await import(process.env.FC_PGLITE || '@electric-sql/pglite');
const load = name => readFile(new URL(name, import.meta.url), 'utf8');
const P = 'hoopcheck-deletion-v1-owner-approved';

const fixture = (parentAction = 'set null (parent_id)') => `
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema hoopcheck_deletion_private;
  create schema hoopcheck_comment_checks_private; create schema hoopcheck_comment_attachment_private;
  create schema hoopcheck_export_private; create schema hoopcheck_apple_private;
  create schema hoopcheck_reel_submission_private;
  select set_config('fc.jwt_role', 'service_role', false);
  create function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object('role', coalesce(current_setting('fc.jwt_role', true), '')) $$;
  create table auth.users(id uuid primary key);
  create table auth.sessions(user_id uuid);
  create table auth.identities(user_id uuid);
  create table public.profiles(id uuid primary key);
  create table public.feed_posts(id uuid primary key, author_id uuid);
  create table public.fan_feed_posts(id uuid primary key, author_id uuid);
  create table public.feed_post_comments(
    id uuid primary key, post_id uuid not null references public.feed_posts(id) on delete cascade,
    author_id uuid not null, body text not null, created_at timestamptz not null default now(),
    parent_id uuid, unique(id, post_id),
    foreign key (parent_id, post_id) references public.feed_post_comments(id, post_id) on delete ${parentAction}
  );
  create table public.fan_feed_comments(
    id uuid primary key, post_id uuid not null references public.fan_feed_posts(id) on delete cascade,
    author_id uuid not null, body text not null, created_at timestamptz not null default now()
  );
  create table hoopcheck_comment_checks_private.hoopfeed_checks(
    comment_id uuid not null references public.feed_post_comments(id) on delete cascade,
    actor_id uuid not null, primary key(comment_id, actor_id)
  );
  create table hoopcheck_comment_attachment_private.inline_media(
    comment_id uuid not null unique references public.feed_post_comments(id) on delete cascade,
    media bytea not null
  );
  create table hoopcheck_comment_attachment_private.journal(
    admission_id uuid primary key, owner uuid not null, object_id uuid,
    stage text not null, cleanup_proof uuid
  );
  create function hoopcheck_comment_attachment_private.frozen_erasure_preflight(p_owner uuid)
  returns jsonb language plpgsql as $$
  declare pending bigint; ready bigint;
  begin
    if p_owner is null then raise exception 'Frozen owner required' using errcode = '42501'; end if;
    if not exists(select from hoopcheck_deletion_private.frozen_accounts f where f.owner_id = p_owner)
    then raise exception 'Frozen owner required' using errcode = '42501'; end if;
    select count(*) filter(where not complete), count(*) filter(where complete) into pending, ready
    from (select (j.stage = 'admitted' and j.object_id is null and j.cleanup_proof is null)
       or (j.stage = 'removed' and j.cleanup_proof is not null) as complete
      from hoopcheck_comment_attachment_private.journal j where j.owner = p_owner) q;
    return jsonb_build_object('unresolved_objects', pending, 'purgeable_receipts', ready);
  end $$;
  create function hoopcheck_comment_attachment_private.purge_frozen_receipts(p_owner uuid)
  returns bigint language plpgsql as $$
  declare report jsonb; n bigint;
  begin
    report := hoopcheck_comment_attachment_private.frozen_erasure_preflight(p_owner);
    if report ->> 'unresolved_objects' is distinct from '0'
    then raise exception 'Comment attachment provider cleanup incomplete' using errcode = '55000'; end if;
    delete from hoopcheck_comment_attachment_private.journal j where j.owner = p_owner;
    get diagnostics n = row_count;
    return n;
  end $$;
  create table public.account_deletion_requests(id uuid primary key, user_id uuid not null);
  create table hoopcheck_deletion_private.worker_state(request_id uuid primary key, fence uuid not null, next_step integer not null, policy_version text not null);
  create table hoopcheck_deletion_private.frozen_accounts(request_id uuid not null, owner_id uuid not null);
  create table public.test_worker_guard(request_id uuid primary key, ok boolean not null);
  create function public.assert_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
  returns boolean language sql stable as $$
    select coalesce((select ok from public.test_worker_guard where request_id = p_request), false) $$;
  create table public.reviews(author_id uuid);
  create table public.womens_team_reviews(author_id uuid);
  create table public.notifications(user_id uuid);
  create table public.feed_post_bookmarks(user_id uuid);
  create table public.feed_post_archives(user_id uuid);
  create table public.hoop_group_members(user_id uuid);
  create table public.fan_feed_archives(user_id uuid);
  create table public.fan_live_game_reminders(user_id uuid);
  create table public.user_preferences(user_id uuid);
  create table public.user_watchlists(user_id uuid);
  create table hoopcheck_export_private.jobs(owner_id uuid);
  create table hoopcheck_apple_private.authorization_vault(owner_id uuid);
  create table hoopcheck_reel_submission_private.work(owner_id uuid);
  create table hoopcheck_reel_submission_private.requests(owner_id uuid);
  create table hoopcheck_deletion_private.export_cleanup_receipts(request_id uuid, policy_version text);
  create table hoopcheck_deletion_private.review_retention_receipts(request_id uuid, policy_version text);
  create table hoopcheck_deletion_private.reel_erasure_receipts(request_id uuid, policy_version text);
`;

const boot = async parentAction => {
  const db = new PGlite();
  await db.exec(fixture(parentAction));
  await db.exec(await load('../appstore_deletion_known_absence_review_only.sql'));
  await db.exec(await load('../appstore_deletion_feed_comment_erasure_review_only.sql'));
  await db.exec(await load('../appstore_deletion_known_absence_comment_extension_review_only.sql'));
  return db;
};
const erase = (db, r, o, f, p = P) => db.query('select public.erase_approved_deletion_feed_comments($1,$2,$3,$4) as r', [r, o, f, p]).then(x => x.rows[0].r);
const verify = (db, r, o, f, p = P) => db.query('select public.verify_approved_deletion_feed_comments_absent($1,$2,$3,$4) as r', [r, o, f, p]).then(x => x.rows[0].r);
const known = (db, r, o, f) => db.query('select public.verify_approved_deletion_known_absence($1,$2,$3) as r', [r, o, f]).then(x => x.rows[0].r);
const one = async (db, sql, args) => (await db.query(sql, args)).rows[0];
const count = async (db, sql, args) => (await one(db, sql, args)).n;
const seed = async (db, r, o, f, step = 8) => {
  await db.query('insert into public.account_deletion_requests values ($1,$2)', [r, o]);
  await db.query('insert into hoopcheck_deletion_private.worker_state values ($1,$2,$3,$4)', [r, f, step, P]);
  await db.query('insert into hoopcheck_deletion_private.frozen_accounts values ($1,$2)', [r, o]);
  await db.query('insert into public.test_worker_guard values ($1,true)', [r]);
};
const approve = async (db, r, hold = false) => {
  await db.query('insert into hoopcheck_deletion_private.feed_comment_approvals values ($1,$2,true,true,true,$3)', [r, P, !hold]);
};
const comment = async (db, id, post, author, body, parent = null) => {
  await db.query('insert into public.feed_post_comments(id,post_id,author_id,body,parent_id) values ($1,$2,$3,$4,$5)', [id, post, author, body, parent]);
};
const receipt = (db, r) => one(db, `select feed_comments, fan_comments, replies_detached, checks_by_subject, checks_on_subject_comments, inline_attachments, journal_attachments
  from hoopcheck_deletion_private.feed_comment_receipts where request_id = $1`, [r]);

test('feed comment erasure: threads detach, checks and inline media follow, refusals and replay hold', async () => {
  const db = await boot();
  try {
    const S = '20000000-0000-4000-8000-000000000001', A = '20000000-0000-4000-8000-000000000002', B = '20000000-0000-4000-8000-000000000003';
    const R = '10000000-0000-4000-8000-000000000001', F = '30000000-0000-4000-8000-000000000001';
    const P1 = '50000000-0000-4000-8000-000000000001', FP1 = '50000000-0000-4000-8000-000000000003';
    const C = n => `40000000-0000-4000-8000-0000000000${n}`;
    for (const u of [S, A, B]) await db.query('insert into public.profiles values ($1)', [u]);
    await db.query('insert into public.feed_posts values ($1,$2)', [P1, A]);
    await db.query('insert into public.fan_feed_posts values ($1,$2)', [FP1, A]);
    // Case 1: subject top-level comment with two other users' replies.
    await comment(db, C('01'), P1, S, 'subject top');
    await comment(db, C('02'), P1, A, 'alpha reply', C('01'));
    await comment(db, C('03'), P1, B, 'bravo reply', C('01'));
    // Case 2: subject reply inside another user's thread.
    await comment(db, C('04'), P1, A, 'alpha top');
    await comment(db, C('05'), P1, S, 'subject reply', C('04'));
    await comment(db, C('06'), P1, B, 'bravo sibling', C('04'));
    // Case 3: nested chain subject -> other -> subject -> other.
    await comment(db, C('07'), P1, S, 'chain s1');
    await comment(db, C('08'), P1, A, 'chain a', C('07'));
    await comment(db, C('09'), P1, S, 'chain s2', C('08'));
    await comment(db, C('10'), P1, B, 'chain b', C('09'));
    // Case 5: attachment-bearing comment (inline generation).
    await comment(db, C('11'), P1, S, 'with inline');
    await db.query('insert into hoopcheck_comment_attachment_private.inline_media values ($1,$2)', [C('11'), Buffer.from([1, 2, 3])]);
    // Case 4: checks in both directions plus an untouched control.
    await db.query('insert into hoopcheck_comment_checks_private.hoopfeed_checks values ($1,$2)', [C('04'), S]);
    await db.query('insert into hoopcheck_comment_checks_private.hoopfeed_checks values ($1,$2)', [C('01'), A]);
    await db.query('insert into hoopcheck_comment_checks_private.hoopfeed_checks values ($1,$2)', [C('04'), B]);
    // Case 7: fan surface.
    await db.query('insert into public.fan_feed_comments(id,post_id,author_id,body) values ($1,$2,$3,$4)', ['40000000-0000-4000-8000-000000000021', FP1, S, 'subject fan']);
    await db.query('insert into public.fan_feed_comments(id,post_id,author_id,body) values ($1,$2,$3,$4)', ['40000000-0000-4000-8000-000000000022', FP1, A, 'alpha fan']);

    await seed(db, R, S, F);
    // Case 10: refusals delete nothing.
    assert.equal(await erase(db, R, S, F), false, 'no approvals row');
    await approve(db, R, true);
    assert.equal(await erase(db, R, S, F), false, 'one clearance flag false');
    await db.query('update hoopcheck_deletion_private.feed_comment_approvals set legal_hold_cleared = true');
    assert.equal(await erase(db, R, S, '30000000-0000-4000-8000-000000000099'), false, 'wrong fence');
    assert.equal(await erase(db, R, S, F, 'hoopcheck-deletion-v0-unreviewed'), false, 'wrong policy');
    await db.query('update hoopcheck_deletion_private.worker_state set next_step = 7');
    assert.equal(await erase(db, R, S, F), false, 'wrong step');
    await db.query('update hoopcheck_deletion_private.worker_state set next_step = 8');
    await db.query(`select set_config('fc.jwt_role', 'anon', false)`);
    assert.equal(await erase(db, R, S, F), false, 'non-service role');
    await db.query(`select set_config('fc.jwt_role', 'service_role', false)`);
    assert.equal(await count(db, 'select count(*)::int as n from public.feed_post_comments where author_id = $1', [S]), 5, 'refusals deleted nothing');
    assert.equal(await count(db, 'select count(*)::int as n from hoopcheck_deletion_private.feed_comment_receipts'), 0);

    assert.equal(await erase(db, R, S, F), true);
    // Subject rows are gone from both surfaces; every other row survives.
    assert.equal(await count(db, 'select count(*)::int as n from public.feed_post_comments where author_id = $1', [S]), 0);
    assert.equal(await count(db, 'select count(*)::int as n from public.fan_feed_comments where author_id = $1', [S]), 0);
    const surviving = await db.query('select id, parent_id, body from public.feed_post_comments order by id');
    assert.deepEqual(surviving.rows.map(r => [r.id, r.parent_id, r.body]), [
      [C('02'), null, 'alpha reply'],
      [C('03'), null, 'bravo reply'],
      [C('04'), null, 'alpha top'],
      [C('06'), C('04'), 'bravo sibling'],
      [C('08'), null, 'chain a'],
      [C('10'), null, 'chain b'],
    ], 'replies detach to top-level; threads and bodies otherwise untouched');
    const fan = await one(db, 'select body from public.fan_feed_comments');
    assert.equal(fan.body, 'alpha fan');
    // Checks: only the untouched control (B on A\u2019s comment) remains.
    const checks = await db.query('select comment_id, actor_id from hoopcheck_comment_checks_private.hoopfeed_checks');
    assert.deepEqual(checks.rows, [{ comment_id: C('04'), actor_id: B }]);
    // Inline bytes died with the comment row.
    assert.equal(await count(db, 'select count(*)::int as n from hoopcheck_comment_attachment_private.inline_media'), 0);
    // Receipt: counts only, exact.
    assert.deepEqual(await receipt(db, R), {
      feed_comments: 5, fan_comments: 1, replies_detached: 4,
      checks_by_subject: 1, checks_on_subject_comments: 1,
      inline_attachments: 1, journal_attachments: 0,
    });
    assert.equal(await count(db, 'select count(*)::int as n from hoopcheck_deletion_private.feed_comment_approvals'), 0, 'approvals consumed');
    // Replay: idempotent, receipt path, counts unchanged.
    assert.equal(await erase(db, R, S, F), true, 'replay confirms through the receipt');
    assert.deepEqual(await receipt(db, R), {
      feed_comments: 5, fan_comments: 1, replies_detached: 4,
      checks_by_subject: 1, checks_on_subject_comments: 1,
      inline_attachments: 1, journal_attachments: 0,
    });
    // Verify is step-10 gated, then passes.
    assert.equal(await verify(db, R, S, F), false, 'verify refuses at step 8');
    await db.query('update hoopcheck_deletion_private.worker_state set next_step = 10');
    assert.equal(await verify(db, R, S, F), true);
  } finally {
    await db.close();
  }
});

test('feed comment erasure: other users\u2019 content is byte-identical when nothing detaches', async () => {
  const db = await boot();
  try {
    const S = '20000000-0000-4000-8000-000000000011', A = '20000000-0000-4000-8000-000000000012', B = '20000000-0000-4000-8000-000000000013';
    const R = '10000000-0000-4000-8000-000000000011', F = '30000000-0000-4000-8000-000000000011';
    const P1 = '50000000-0000-4000-8000-000000000011', FP1 = '50000000-0000-4000-8000-000000000013';
    const C = n => `40000000-0000-4000-8000-0000000001${n}`;
    for (const u of [S, A, B]) await db.query('insert into public.profiles values ($1)', [u]);
    await db.query('insert into public.feed_posts values ($1,$2)', [P1, A]);
    await db.query('insert into public.fan_feed_posts values ($1,$2)', [FP1, A]);
    await comment(db, C('01'), P1, A, 'alpha top');
    await comment(db, C('02'), P1, B, 'bravo reply', C('01'));
    await comment(db, C('03'), P1, S, 'subject standalone');
    await db.query('insert into public.fan_feed_comments(id,post_id,author_id,body) values ($1,$2,$3,$4)', [C('04'), FP1, B, 'bravo fan']);
    await db.query('insert into public.fan_feed_comments(id,post_id,author_id,body) values ($1,$2,$3,$4)', [C('05'), FP1, S, 'subject fan']);
    await db.query('insert into hoopcheck_comment_checks_private.hoopfeed_checks values ($1,$2)', [C('01'), B]);
    const digest = async () => (await db.query(`
      select md5(
        (select coalesce(string_agg(t::text, ',' order by t::text), '') from (select id, post_id, author_id, body, parent_id from public.feed_post_comments where author_id <> $1) t)
        || (select coalesce(string_agg(t::text, ',' order by t::text), '') from (select id, post_id, author_id, body from public.fan_feed_comments where author_id <> $1) t)
        || (select coalesce(string_agg(t::text, ',' order by t::text), '') from (select comment_id, actor_id from hoopcheck_comment_checks_private.hoopfeed_checks where actor_id <> $1) t)
      ) as h`, [S])).rows[0].h;
    const before = await digest();
    await seed(db, R, S, F);
    await approve(db, R);
    assert.equal(await erase(db, R, S, F), true);
    assert.equal(await digest(), before, 'no non-subject row changed in any column');
    assert.deepEqual(await receipt(db, R), {
      feed_comments: 1, fan_comments: 1, replies_detached: 0,
      checks_by_subject: 0, checks_on_subject_comments: 0,
      inline_attachments: 0, journal_attachments: 0,
    });
  } finally {
    await db.close();
  }
});

test('feed comment erasure: an unsettled journal row refuses the erase until settled, then metadata purges', async () => {
  const db = await boot();
  try {
    const S = '20000000-0000-4000-8000-000000000021', A = '20000000-0000-4000-8000-000000000022';
    const R = '10000000-0000-4000-8000-000000000021', F = '30000000-0000-4000-8000-000000000021';
    const P1 = '50000000-0000-4000-8000-000000000021';
    for (const u of [S, A]) await db.query('insert into public.profiles values ($1)', [u]);
    await db.query('insert into public.feed_posts values ($1,$2)', [P1, A]);
    await comment(db, '40000000-0000-4000-8000-000000000031', P1, S, 'journal comment');
    await db.query('insert into hoopcheck_comment_attachment_private.journal values ($1,$2,$3,$4,$5)',
      ['70000000-0000-4000-8000-000000000001', S, '70000000-0000-4000-8000-000000000002', 'sealed', null]);
    await seed(db, R, S, F);
    await approve(db, R);
    assert.equal(await erase(db, R, S, F), false, 'unsettled journal row refuses');
    assert.equal(await count(db, 'select count(*)::int as n from public.feed_post_comments where author_id = $1', [S]), 1, 'refusal deleted nothing');
    assert.equal(await count(db, 'select count(*)::int as n from hoopcheck_deletion_private.feed_comment_receipts'), 0);
    await db.query(`update hoopcheck_comment_attachment_private.journal set stage = 'removed', cleanup_proof = '70000000-0000-4000-8000-000000000003'`);
    assert.equal(await erase(db, R, S, F), true, 'settled journal lets the erase proceed');
    assert.equal(await count(db, 'select count(*)::int as n from hoopcheck_comment_attachment_private.journal where owner = $1', [S]), 0, 'journal metadata purged');
    assert.equal((await receipt(db, R)).journal_attachments, 1);
  } finally {
    await db.close();
  }
});

test('feed comment erasure: step-10 proofs fail before the erase and pass after', async () => {
  const db = await boot();
  try {
    const S = '20000000-0000-4000-8000-000000000031', A = '20000000-0000-4000-8000-000000000032';
    const R = '10000000-0000-4000-8000-000000000031', F = '30000000-0000-4000-8000-000000000031';
    const P1 = '50000000-0000-4000-8000-000000000031';
    for (const u of [S, A]) {
      await db.query('insert into public.profiles values ($1)', [u]);
      await db.query('insert into auth.users values ($1)', [u]);
    }
    await db.query('insert into public.feed_posts values ($1,$2)', [P1, A]);
    await comment(db, '40000000-0000-4000-8000-000000000041', P1, S, 'ordering comment');
    await seed(db, R, S, F, 10);
    // The other step-10 receipt gates are satisfied, so only the comment
    // surface can fail these proofs.
    for (const t of ['export_cleanup_receipts', 'review_retention_receipts', 'reel_erasure_receipts'])
      await db.query(`insert into hoopcheck_deletion_private.${t} values ($1,$2)`, [R, P]);
    assert.equal(await verify(db, R, S, F), false, 'no receipt: verify refuses');
    assert.equal(await known(db, R, S, F), false, 'no receipt: known absence refuses');
    await db.query('update hoopcheck_deletion_private.worker_state set next_step = 8');
    await approve(db, R);
    assert.equal(await erase(db, R, S, F), true);
    // Step 9 simulation: the Auth identity and profile are deleted by their
    // own effects; the comment surface is already empty by this erase.
    await db.query('delete from auth.users where id = $1', [S]);
    await db.query('delete from public.profiles where id = $1', [S]);
    await db.query('update hoopcheck_deletion_private.worker_state set next_step = 10');
    assert.equal(await verify(db, R, S, F), true);
    assert.equal(await known(db, R, S, F), true);
    // A surviving comment row alone fails both proofs again: the new terms
    // are live, not decorative.
    await comment(db, '40000000-0000-4000-8000-000000000042', P1, S, 'survivor');
    assert.equal(await verify(db, R, S, F), false);
    assert.equal(await known(db, R, S, F), false);
    await db.query('delete from public.feed_post_comments where id = $1', ['40000000-0000-4000-8000-000000000042']);
    assert.equal(await verify(db, R, S, F), true);
    assert.equal(await known(db, R, S, F), true);
  } finally {
    await db.close();
  }
});

test('feed comment erasure: drift in the reply-parent FK action stops the erase', async () => {
  const db = await boot('cascade');
  try {
    const S = '20000000-0000-4000-8000-000000000041', A = '20000000-0000-4000-8000-000000000042';
    const R = '10000000-0000-4000-8000-000000000041', F = '30000000-0000-4000-8000-000000000041';
    const P1 = '50000000-0000-4000-8000-000000000041';
    for (const u of [S, A]) await db.query('insert into public.profiles values ($1)', [u]);
    await db.query('insert into public.feed_posts values ($1,$2)', [P1, A]);
    await comment(db, '40000000-0000-4000-8000-000000000051', P1, S, 'drift comment');
    await seed(db, R, S, F);
    await approve(db, R);
    await assert.rejects(erase(db, R, S, F), /drift/i, 'CASCADE parent FK is reviewed-surface drift');
    assert.equal(await count(db, 'select count(*)::int as n from public.feed_post_comments where author_id = $1', [S]), 1, 'drift deleted nothing');
    assert.equal(await count(db, 'select count(*)::int as n from hoopcheck_deletion_private.feed_comment_receipts'), 0);
  } finally {
    await db.close();
  }
});
