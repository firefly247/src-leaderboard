const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');

const pglite = process.env.ROWING_QUIZ_PGLITE;

test('home event checks member entry without exposing a visibility control', async () => {
  const script = await readFile('static/rowing-quiz/home-event.js', 'utf8');
  const home = await readFile('index.html', 'utf8');
  assert.doesNotMatch(home, /clubQuizVisibilityToggle/);
  assert.match(home, /<section id="clubEvents"[^>]* hidden>[\s\S]*?id="clubQuizOpen"[\s\S]*?href="#rowing-test"[\s\S]*?<\/section>/);
  const card = {hidden: true};
  const quizCard = {hidden: true};
  const notice = {hidden: true};
  const open = {href: 'https://example.com/src-leaderboard/#rowing-quiz',
    addEventListener(type, callback) { this[type] = callback; }};
  const nodes = {clubEvents: card, clubQuizEvent: quizCard, clubQuizOpen: open, clubQuizNotice: notice};
  const document = {
    querySelector(selector) { return nodes[selector.slice(1)]; },
    addEventListener(type, callback) { this[type] = callback; },
  };
  const visits = [];
  let adminOnly = true;
  let admin = false;
  const window = {ClubApi: {client: {async rpc(name, args) {
    assert.equal(name, 'rowing_quiz_visibility');
    assert.equal(args, undefined);
    return {data: {adminOnly, admin, canOpen: admin || !adminOnly}};
  }}}};
  runInNewContext(script, {document, window, location: {assign: path => visits.push(path)}});
  const session = detail => {
    admin = detail.member?.role === 'admin';
    return document['club-auth-changed']({detail});
  };
  await session({signedIn: true, member: {role: 'member'}});
  assert.equal(card.hidden, false);
  assert.equal(quizCard.hidden, false);
  let intercepted = false;
  const click = {preventDefault() { intercepted = true; }};
  await open.click(click);
  assert.equal(intercepted, true);
  assert.match(notice.textContent, /아직 오픈 전/);
  assert.equal(notice.hidden, false);
  assert.deepEqual(visits, []);
  await session({signedIn: true, member: {role: 'admin'}});
  intercepted = false;
  await open.click(click);
  assert.equal(intercepted, false);
  adminOnly = false;
  await session({signedIn: true, member: {role: 'member'}});
  await open.click(click);
  assert.deepEqual(visits, [open.href]);
  await session({signedIn: false});
  assert.equal(card.hidden, false);
  assert.equal(quizCard.hidden, true);
  assert.equal(notice.hidden, true);
});

test('the rowing test visibility is independent and can only be changed by administrators', {
  skip: !pglite && 'Set ROWING_QUIZ_PGLITE to the path to @electric-sql/pglite dist/index.js',
}, async () => {
  const {actors, quizDatabase} = await import('./fixtures/rowing-quiz-db.mjs');
  const {db} = await quizDatabase(pglite);
  try {
    await db.exec(await readFile('supabase/migrations/20261217190000_rowing_test_visibility.sql', 'utf8'));
    async function visibility(actor, adminOnly = null) {
      return db.transaction(async transaction => {
        await transaction.exec(actor ? 'set local role authenticated' : 'set local role anon');
        await transaction.query("select set_config('request.jwt.claim.sub', $1, true)", [actor ?? '']);
        const {rows} = await transaction.query('select public.rowing_test_visibility($1) as settings', [adminOnly]);
        return rows[0].settings;
      });
    }
    assert.equal((await visibility(actors.member)).canOpen, true);
    assert.equal((await visibility(actors.unlinked)).canOpen, false);
    await assert.rejects(visibility(null), /permission denied/);
    await assert.rejects(visibility(actors.member, true), /quiz_admin_required/);
    assert.deepEqual(await visibility(actors.admin, true), {adminOnly: true, canOpen: true, admin: true});
    assert.equal((await visibility(actors.member)).canOpen, false);
    const quiz = await db.query('select admin_only from rowing_quiz.event');
    assert.equal(quiz.rows[0].admin_only, true);
    await visibility(actors.admin, false);
    assert.equal((await visibility(actors.member)).canOpen, true);
  } finally {
    await db.close();
  }
});

test('rowing test keeps personal history and publishes only the best result and its selections to eligible members', {
  skip: !pglite && 'Set ROWING_QUIZ_PGLITE to the path to @electric-sql/pglite dist/index.js',
}, async () => {
  const {actors, quizDatabase} = await import('./fixtures/rowing-quiz-db.mjs');
  const {db} = await quizDatabase(pglite);
  const first = '00000000-0000-0000-0000-000000000011';
  const second = '00000000-0000-0000-0000-000000000012';
  try {
    for (const migration of ['20261217190000_rowing_test_visibility', '20261217200000_rowing_test_history']) {
      await db.exec(await readFile(`supabase/migrations/${migration}.sql`, 'utf8'));
    }
    await db.query('insert into rowing_quiz.test_attempts (user_id, attempt_id, score) values ($1, $2, 20)', [actors.other, second]);
    await db.exec(await readFile('supabase/migrations/20261217210000_rowing_test_rankings.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261217220000_rowing_test_guest_access.sql', 'utf8'));
    async function rpc(actor, sql, args) {
      return db.transaction(async transaction => {
        await transaction.exec(actor ? 'set local role authenticated' : 'set local role anon');
        await transaction.query("select set_config('request.jwt.claim.sub', $1, true)", [actor ?? '']);
        return (await transaction.query(sql, args)).rows[0].data;
      });
    }
    const history = (actor, id = null, answers = null) => rpc(actor, 'select public.rowing_test_history($1, $2) as data', [id, answers]);
    const rankings = (actor, name = null) => rpc(actor, 'select public.rowing_test_rankings($1) as data', [name]);
    const guestOpen = () => rpc(null, 'select public.rowing_test_guest_open() as data', []);
    const {member, other, admin, unlinked} = actors;
    assert.equal((await history(member)).score, null);
    assert.equal((await history(member)).memberName, '미리보기 회원');
    assert.equal(await guestOpen(), true);
    await assert.rejects(history(null), /permission denied/);
    await assert.rejects(rankings(null), /permission denied/);
    assert.equal((await rankings(unlinked)).entries, undefined);
    assert.equal((await rankings(unlinked, '두 번째 회원')).attempt, undefined);
    assert.equal((await history(unlinked, first, Array(10).fill(3))).canOpen, false);
    await assert.rejects(history(member, first, [1, 2]), /rowing_test_invalid_attempt/);
    await assert.rejects(history(member, first, [4, ...Array(9).fill(0)]), /rowing_test_invalid_attempt/);
    await assert.rejects(history(member, first, [null, ...Array(9).fill(0)]), /rowing_test_invalid_attempt/);
    assert.equal((await history(member, first, Array(10).fill(0))).score, 0);
    assert.equal((await history(member, second, Array(10).fill(3))).score, 30);
    assert.equal((await history(member, first, Array(10).fill(2))).score, 0);
    assert.equal((await history(member)).score, 30);
    assert.equal((await history(admin)).score, null);
    assert.equal((await history(other)).score, 20);
    assert.equal((await history(other, first, Array(10).fill(1))).score, 10);
    assert.equal((await history(admin, first, Array(10).fill(3))).score, 30);
    assert.deepEqual((await rankings(member)).entries, [
      {name: '미리보기 관리자', rank: 1, score: 30},
      {name: '미리보기 회원', rank: 1, score: 30},
      {name: '두 번째 회원', rank: 3, score: 20},
    ]);
    assert.deepEqual((await rankings(other, '미리보기 회원')).attempt, {score: 30, selections: Array(10).fill(3)});
    assert.deepEqual((await rankings(member, '두 번째 회원')).attempt, {score: 20, selections: null});
    assert.equal((await rankings(member, '없는 회원')).attempt, null);
    await db.exec('update rowing_quiz.test_visibility set admin_only = true');
    assert.equal(await guestOpen(), false);
    assert.equal((await history(member)).canOpen, false);
    assert.equal((await history(member, second, Array(10).fill(3))).score, undefined);
    assert.equal((await history(admin)).canOpen, true);
    assert.equal((await rankings(member)).entries, undefined);
    assert.equal((await rankings(member, '미리보기 관리자')).attempt, undefined);
    assert.equal((await rankings(admin)).entries.length, 3);
    assert.equal((await db.query('select count(*)::int as count from rowing_quiz.test_attempts')).rows[0].count, 5);
  } finally {
    await db.close();
  }
});

test('event assets and review tooling stay separate from the answer bank', async () => {
  const {photos} = await import('../static/rowing-quiz/photos.mjs');
  const {sampleQuestions} = await import('./fixtures/rowing-quiz-db.mjs');
  const {reviewMarkdown, validateQuestions} = await import('../scripts/prepare_rowing_quiz.mjs');
  validateQuestions(sampleQuestions);
  assert.equal(reviewMarkdown(sampleQuestions).split('\n').filter(line => /^\| \d+/.test(line)).length, 25);
  for (const photo of Object.values(photos)) {
    const data = await readFile(new URL(photo.path, pathToFileURL(resolve('static/rowing-quiz/photos.mjs'))));
    assert.equal(data.subarray(8, 12).toString(), 'WEBP');
    assert.ok(data.length < 100 * 1024);
    if (photo.source) assert.equal(new URL(photo.source).protocol, 'https:');
  }
  const script = await readFile('static/rowing-quiz/quiz.mjs', 'utf8');
  assert.doesNotMatch(script, /questions\.json|seed\.sql/);
});

test('database controls membership, answers, expiry, ties, immediate review and admin access', {
  skip: !pglite && 'Set ROWING_QUIZ_PGLITE to the path to @electric-sql/pglite dist/index.js',
}, async () => {
  const {actors, quizDatabase, sampleQuestions} = await import('./fixtures/rowing-quiz-db.mjs');
  const {makeQuizSeed} = await import('../scripts/prepare_rowing_quiz.mjs');
  const {db, rpc} = await quizDatabase(pglite);
  try {
    const {member, other, admin, unlinked} = actors;
    assert.equal((await rpc(null, 'status')).phase, 'locked');
    assert.equal((await rpc(member, 'status')).phase, 'locked');
    assert.equal((await rpc(admin, 'status')).phase, 'preview');
    await assert.rejects(rpc(member, 'start'), /quiz_preview_required/);
    await assert.rejects(rpc(member, 'answer'), /quiz_preview_required/);
    await assert.rejects(rpc(null, 'leaderboard'), /quiz_preview_required/);
    await db.exec("update rowing_quiz.event set admin_only = false, opens_at = now() + interval '1 hour', closes_at = now() + interval '2 hours'");
    await assert.rejects(rpc(member, 'start'), /quiz_closed/);
    await db.exec("update rowing_quiz.event set opens_at = now() - interval '1 hour', closes_at = now() + interval '1 hour'");
    assert.equal((await rpc(null, 'status')).signedIn, false);
    assert.equal((await rpc(unlinked, 'status')).eligible, false);
    await assert.rejects(rpc(null, 'start'), /quiz_member_required/);
    await assert.rejects(rpc(unlinked, 'answer', {p_step: 1, p_choice: 0}), /quiz_member_required/);
    await assert.rejects(rpc(null, 'leaderboard'), /quiz_member_required/);
    await assert.rejects(rpc(unlinked, 'leaderboard'), /quiz_member_required/);

    const [first, repeat] = await Promise.all([
      rpc(member, 'start'),
      rpc(member, 'start', {p_nickname: 'Ignored'}),
    ]);
    assert.deepEqual(first.question, repeat.question);
    assert.equal(first.step, 1);
    assert.equal(first.questionCount, 25);
    assert.equal(first.state, 'active');
    assert.equal(first.review, undefined);
    assert.ok(first.remainingMs <= 10000 && first.remainingMs > 0);
    assert.deepEqual(Object.keys(first.question).sort(), ['category', 'choices', 'image', 'prompt']);
    assert.deepEqual((await db.query('select player_name, nickname from rowing_quiz.attempts')).rows[0],
      {player_name: '미리보기 회원', nickname: null});
    const answer = (step, choice) => rpc(member, 'answer', {p_step: step, p_choice: choice, p_nickname: first.attemptToken});
    await assert.rejects(answer(1, 4), /quiz_invalid_choice/);
    await assert.rejects(db.transaction(async tx => {
      await tx.exec('set local role authenticated; select answer from rowing_quiz.questions');
    }), /permission denied/);
    await assert.rejects(db.exec(makeQuizSeed(sampleQuestions)), /bank is frozen/);
    await db.exec('rollback');
    assert.equal((await answer(1, null)).step, 1);

    await db.exec("update rowing_quiz.attempts set question_at = now() - interval '11 seconds'");
    let result = await answer(1, 0);
    assert.equal(result.step, 2);
    const row = (await db.query('select choice, elapsed_ms from rowing_quiz.answers where step = 1')).rows[0];
    assert.deepEqual(row, {choice: null, elapsed_ms: 10000});
    assert.equal((await answer(1, 1)).step, 2);
    for (let step = 2; step <= 25; step++) {
      const question = sampleQuestions.find(q => q.prompt === result.question.prompt);
      result = await answer(step, result.question.choices.indexOf(question.choices[0]));
    }
    assert.equal(result.state, 'finished');
    assert.equal(result.correct, 24);
    assert.equal(result.score, 96);
    assert.equal(result.rank, 1);
    assert.equal(result.review.length, 25);
    assert.equal(result.review[0].selected, null);
    await db.query('update rowing_quiz.attempts set nickname = $1 where user_id = $2', ['기존 닉네임', member]);
    assert.equal((await rpc(member, 'start', {p_nickname: 'Different'})).memberName, '미리보기 회원');

    const second = await rpc(other, 'start');
    assert.equal(second.step, 1);
    await db.query("update rowing_quiz.attempts set started_at = now() - interval '11 minutes' where user_id = $1", [other]);
    assert.equal((await rpc(other, 'status')).state, 'expired');
    await assert.rejects(rpc(member, 'admin'), /quiz_admin_required/);
    let entries = (await rpc(admin, 'admin')).entries;
    assert.equal(entries.length, 2);
    assert.equal(entries.find(entry => entry.memberName === '미리보기 회원').questionCount, 25);
    assert.equal(entries.find(entry => entry.memberName === '두 번째 회원').state, 'expired');

    // Pin exact times to exercise rank ordering independently of wall-clock jitter.
    await db.exec([
      "update rowing_quiz.attempts set total_ms = 12000 where player_name = '미리보기 회원'",
      "update rowing_quiz.attempts set correct = 24, steps = 25, total_ms = 11000, finished_at = now() where player_name = '두 번째 회원'",
      "insert into rowing_quiz.attempts (user_id, is_preview, player_name, question_ids, started_at, question_at, finished_at, steps, correct, total_ms) " +
        "select gen_random_uuid(), false, '동점 회원', question_ids, now(), now(), now(), 25, 24, 11000 " +
        "from rowing_quiz.attempts where player_name = '미리보기 회원'",
      "update rowing_quiz.event set closes_at = now() - interval '11 minutes'",
    ].join(';'));
    entries = (await rpc(member, 'leaderboard')).entries;
    assert.deepEqual(entries.map(entry => entry.rank), [1, 1, 3]);
    assert.equal(entries[2].memberName, '미리보기 회원');
    assert.deepEqual(Object.keys(entries[0]).sort(), ['memberName', 'nickname', 'rank', 'score', 'totalMs']);
    result = await rpc(member, 'status');
    assert.equal(result.rank, 3);
    assert.equal(result.review.length, 25);
    assert.equal(result.review[0].selected, null);
    assert.equal(result.review[1].correct, true);
    assert.equal(result.review[1].selected, result.review[1].answer);
  } finally {
    await db.close();
  }
});

test('administrator preview answers and scores stay outside the later public event', {
  skip: !pglite && 'Set ROWING_QUIZ_PGLITE to the path to @electric-sql/pglite dist/index.js',
}, async () => {
  const {actors, quizDatabase} = await import('./fixtures/rowing-quiz-db.mjs');
  const {db, rpc} = await quizDatabase(pglite);
  try {
    const start = await rpc(actors.admin, 'start');
    assert.equal(start.phase, 'preview');
    assert.equal(start.step, 1);
    assert.equal((await rpc(actors.admin, 'answer', {p_step: 1, p_choice: 0, p_nickname: start.attemptToken})).step, 2);
    assert.equal((await rpc(actors.admin, 'admin')).entries.length, 1);
    await db.exec("update rowing_quiz.event set admin_only = false, opens_at = now() - interval '1 hour', closes_at = now() + interval '1 hour'");
    assert.equal((await rpc(actors.admin, 'admin')).entries.length, 0);
    const live = await rpc(actors.admin, 'start');
    assert.equal(live.phase, 'open');
    assert.equal(live.step, 1);
    assert.equal((await rpc(actors.admin, 'answer', {p_step: 1, p_choice: 0, p_nickname: live.attemptToken})).step, 2);
  } finally {
    await db.close();
  }
});

test('retakes preserve earlier results and administrator reset only clears the current mode', {
  skip: !pglite && 'Set ROWING_QUIZ_PGLITE to the path to @electric-sql/pglite dist/index.js',
}, async () => {
  const {actors, quizDatabase} = await import('./fixtures/rowing-quiz-db.mjs');
  const {db, rpc} = await quizDatabase(pglite);
  try {
    const {admin, member} = actors;
    const preview = await rpc(admin, 'start');
    await rpc(admin, 'answer', {p_step: 1, p_choice: 0, p_nickname: preview.attemptToken});
    await db.exec("update rowing_quiz.event set admin_only = false, opens_at = now() - interval '1 hour', closes_at = now() + interval '1 hour'");
    const first = await rpc(member, 'start');
    await rpc(member, 'answer', {p_step: 1, p_choice: 0, p_nickname: first.attemptToken});
    await db.exec("update rowing_quiz.attempts set steps = 25, correct = 23, total_ms = 10000, finished_at = now() where not is_preview");
    const [second, repeat] = await Promise.all([
      rpc(member, 'retry', {p_nickname: first.attemptToken}),
      rpc(member, 'retry', {p_nickname: first.attemptToken}),
    ]);
    assert.equal(second.attemptNumber, 2);
    assert.equal(second.step, 1);
    assert.equal(second.attemptToken, repeat.attemptToken);
    assert.notEqual(second.attemptToken, first.attemptToken);
    assert.equal((await rpc(member, 'answer', {p_step: 1, p_choice: 0, p_nickname: first.attemptToken})).step, 1);
    assert.equal((await rpc(member, 'answer', {p_step: 1, p_choice: 0, p_nickname: second.attemptToken})).step, 2);
    await db.exec("update rowing_quiz.attempts set steps = 25, correct = 22, total_ms = 9000, finished_at = now() where attempt_no = 2");
    assert.equal((await rpc(member, 'status')).score, 88);
    assert.deepEqual((await rpc(member, 'leaderboard')).entries.map(entry => entry.score), [92]);
    assert.equal((await rpc(admin, 'admin')).entries.length, 2);
    await assert.rejects(rpc(member, 'reset'), /quiz_admin_required/);

    assert.equal((await rpc(admin, 'reset')).resetCount, 2);
    assert.equal((await rpc(member, 'status')).state, 'ready');
    assert.deepEqual((await db.query('select is_preview, attempt_no from rowing_quiz.answers')).rows,
      [{is_preview: true, attempt_no: 1}]);
    const fresh = await rpc(member, 'start');
    assert.equal(fresh.attemptNumber, 1);
    assert.notEqual(fresh.attemptToken, first.attemptToken);
    assert.equal((await rpc(member, 'answer', {p_step: 1, p_choice: 0, p_nickname: first.attemptToken})).step, 1);
    assert.equal((await rpc(member, 'answer', {p_step: 1, p_choice: 0, p_nickname: fresh.attemptToken})).step, 2);
    const [restart, duplicate] = await Promise.all([
      rpc(member, 'go', {p_nickname: fresh.attemptToken}),
      rpc(member, 'go', {p_nickname: fresh.attemptToken}),
    ]);
    assert.equal(restart.step, 1);
    assert.equal(restart.attemptNumber, 2);
    assert.equal(restart.attemptToken, duplicate.attemptToken);
    assert.equal((await rpc(member, 'answer', {p_step: 1, p_choice: 0, p_nickname: fresh.attemptToken})).step, 1);
    assert.deepEqual((await rpc(admin, 'admin')).entries.map(entry => entry.state), ['active', 'abandoned']);
  } finally {
    await db.close();
  }
});

test('quiz visibility is writable only by admins and controls authenticated member access', {
  skip: !pglite && 'Set ROWING_QUIZ_PGLITE to the path to @electric-sql/pglite dist/index.js',
}, async () => {
  const {actors, quizDatabase} = await import('./fixtures/rowing-quiz-db.mjs');
  const {db, rpc} = await quizDatabase(pglite);
  const {admin, member, unlinked} = actors;
  const visibility = (actor, adminOnly = null) => db.transaction(async tx => {
    await tx.exec(actor ? 'set local role authenticated' : 'set local role anon');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [actor ?? '']);
    const {rows} = await tx.query('select public.rowing_quiz_visibility($1) as result', [adminOnly]);
    return rows[0].result;
  });

  try {
    await assert.rejects(visibility(null), /permission denied/);
    assert.deepEqual(await visibility(member), {adminOnly: true, admin: false, canOpen: false});
    await assert.rejects(visibility(member, false), /quiz_admin_required/);
    const preview = await rpc(admin, 'start');
    assert.equal(preview.phase, 'preview');

    assert.deepEqual(await visibility(admin, false), {adminOnly: false, admin: true, canOpen: true});
    assert.equal((await visibility(unlinked)).canOpen, false);
    assert.equal((await visibility(member)).canOpen, true);
    assert.equal((await rpc(member, 'status')).phase, 'open');
    assert.equal((await rpc(member, 'start')).state, 'active');
    assert.equal((await db.query('select isfinite(closes_at) as has_deadline from rowing_quiz.event')).rows[0].has_deadline, false);

    await visibility(admin, true);
    assert.equal((await rpc(member, 'status')).phase, 'locked');
    await assert.rejects(rpc(member, 'answer'), /quiz_preview_required/);
    assert.equal((await rpc(admin, 'status')).attemptToken, preview.attemptToken);
    await db.exec("update rowing_quiz.event set closes_at = '2030-12-31 14:00:00+00'");
    const before = (await db.query('select closes_at::text as deadline from rowing_quiz.event')).rows[0].deadline;
    await visibility(admin, false);
    const after = (await db.query('select closes_at::text as deadline from rowing_quiz.event')).rows[0].deadline;
    assert.equal(after, before);
    assert.equal((await rpc(member, 'status')).state, 'active');
  } finally {
    await db.close();
  }
});
