const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');

const pglite = process.env.ROWING_QUIZ_PGLITE;

test('home event announces closure to members and opens the quiz for administrators', async () => {
  const script = await readFile('static/rowing-quiz/home-event.js', 'utf8');
  const card = {hidden: true};
  const notice = {hidden: true};
  const open = {addEventListener(type, callback) { this[type] = callback; }};
  const nodes = {clubQuizEvent: card, clubQuizOpen: open, clubQuizNotice: notice};
  const document = {
    querySelector(selector) { return nodes[selector.slice(1)]; },
    addEventListener(type, callback) { this[type] = callback; },
  };
  const visits = [];
  runInNewContext(script, {document, URL, location: {
    href: 'https://example.com/src-leaderboard/#home', assign: path => visits.push(path.href),
  }});
  const session = detail => document['club-auth-changed']({detail});
  session({signedIn: true, member: {role: 'member'}});
  assert.equal(card.hidden, false);
  open.click();
  assert.match(notice.textContent, /아직 오픈 전/);
  assert.equal(notice.hidden, false);
  assert.deepEqual(visits, []);
  session({signedIn: true, member: {role: 'admin'}});
  open.click();
  assert.deepEqual(visits, ['https://example.com/src-leaderboard/static/rowing-quiz/']);
  session({signedIn: false});
  assert.equal(card.hidden, true);
  assert.equal(notice.hidden, true);
});

test('event assets and review tooling stay separate from the answer bank', async () => {
  const {photos} = await import('../static/rowing-quiz/photos.mjs');
  const {sampleQuestions} = await import('./fixtures/rowing-quiz-db.mjs');
  const {reviewMarkdown, validateQuestions} = await import('../scripts/prepare_rowing_quiz.mjs');
  validateQuestions(sampleQuestions);
  assert.equal(reviewMarkdown(sampleQuestions).split('\n').filter(line => /^\| \d+/.test(line)).length, 30);
  for (const photo of Object.values(photos)) {
    const data = await readFile(new URL(photo.path, pathToFileURL(resolve('static/rowing-quiz/photos.mjs'))));
    assert.equal(data.subarray(8, 12).toString(), 'WEBP');
    assert.ok(data.length < 100 * 1024);
    assert.equal(new URL(photo.source).protocol, 'https:');
  }
  const script = await readFile('static/rowing-quiz/quiz.mjs', 'utf8');
  assert.doesNotMatch(script, /questions\.json|seed\.sql/);
});

test('database controls membership, answers, expiry, ties, review release and admin access', {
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
    assert.equal(first.state, 'active');
    assert.ok(first.remainingMs <= 10000 && first.remainingMs > 0);
    assert.deepEqual(Object.keys(first.question).sort(), ['category', 'choices', 'image', 'prompt']);
    assert.deepEqual((await db.query('select player_name, nickname from rowing_quiz.attempts')).rows[0],
      {player_name: '미리보기 회원', nickname: null});
    await assert.rejects(rpc(member, 'answer', {p_step: 1, p_choice: 4}), /quiz_invalid_choice/);
    await assert.rejects(db.transaction(async tx => {
      await tx.exec('set local role authenticated; select answer from rowing_quiz.questions');
    }), /permission denied/);
    await assert.rejects(db.exec(makeQuizSeed(sampleQuestions)), /bank is frozen/);
    await db.exec('rollback');
    assert.equal((await rpc(member, 'answer', {p_step: 1, p_choice: null})).step, 1);

    await db.exec("update rowing_quiz.attempts set question_at = now() - interval '11 seconds'");
    let result = await rpc(member, 'answer', {p_step: 1, p_choice: 0});
    assert.equal(result.step, 2);
    const row = (await db.query('select choice, elapsed_ms from rowing_quiz.answers where step = 1')).rows[0];
    assert.deepEqual(row, {choice: null, elapsed_ms: 10000});
    assert.equal((await rpc(member, 'answer', {p_step: 1, p_choice: 1})).step, 2);
    for (let step = 2; step <= 30; step++) {
      const question = sampleQuestions.find(q => q.prompt === result.question.prompt);
      result = await rpc(member, 'answer', {p_step: step, p_choice: result.question.choices.indexOf(question.choices[0])});
    }
    assert.equal(result.state, 'finished');
    assert.equal(result.correct, 29);
    assert.equal(result.score, 97);
    assert.equal(result.rank, 1);
    assert.equal(result.review, null);
    await db.query('update rowing_quiz.attempts set nickname = $1 where user_id = $2', ['기존 닉네임', member]);
    assert.equal((await rpc(member, 'start', {p_nickname: 'Different'})).memberName, '미리보기 회원');

    const second = await rpc(other, 'start');
    assert.equal(second.step, 1);
    await db.query("update rowing_quiz.attempts set started_at = now() - interval '11 minutes' where user_id = $1", [other]);
    assert.equal((await rpc(other, 'status')).state, 'expired');
    await assert.rejects(rpc(member, 'admin'), /quiz_admin_required/);
    let entries = (await rpc(admin, 'admin')).entries;
    assert.equal(entries.length, 2);
    assert.equal(entries.find(entry => entry.memberName === '두 번째 회원').state, 'expired');

    // Pin exact times to exercise rank ordering independently of wall-clock jitter.
    await db.exec([
      "update rowing_quiz.attempts set total_ms = 12000 where player_name = '미리보기 회원'",
      "update rowing_quiz.attempts set correct = 29, steps = 30, total_ms = 11000, finished_at = now() where player_name = '두 번째 회원'",
      "insert into rowing_quiz.attempts (user_id, is_preview, player_name, question_ids, started_at, question_at, finished_at, steps, correct, total_ms) " +
        "select gen_random_uuid(), false, '동점 회원', question_ids, now(), now(), now(), 30, 29, 11000 " +
        "from rowing_quiz.attempts where player_name = '미리보기 회원'",
      "update rowing_quiz.event set closes_at = now() - interval '11 minutes'",
    ].join(';'));
    entries = (await rpc(member, 'leaderboard')).entries;
    assert.deepEqual(entries.map(entry => entry.rank), [1, 1, 3]);
    assert.equal(entries[2].memberName, '미리보기 회원');
    assert.deepEqual(Object.keys(entries[0]).sort(), ['memberName', 'nickname', 'rank', 'score', 'totalMs']);
    result = await rpc(member, 'status');
    assert.equal(result.rank, 3);
    assert.equal(result.review.length, 30);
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
    assert.equal((await rpc(actors.admin, 'answer', {p_step: 1, p_choice: 0})).step, 2);
    assert.equal((await rpc(actors.admin, 'admin')).entries.length, 1);
    await db.exec("update rowing_quiz.event set admin_only = false, opens_at = now() - interval '1 hour', closes_at = now() + interval '1 hour'");
    assert.equal((await rpc(actors.admin, 'admin')).entries.length, 0);
    const live = await rpc(actors.admin, 'start');
    assert.equal(live.phase, 'open');
    assert.equal(live.step, 1);
    assert.equal((await rpc(actors.admin, 'answer', {p_step: 1, p_choice: 0})).step, 2);
  } finally {
    await db.close();
  }
});
