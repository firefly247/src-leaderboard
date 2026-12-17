import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeQuizSeed} from '../../scripts/prepare_rowing_quiz.mjs';

export const actors = {
  member: '00000000-0000-0000-0000-000000000001',
  other: '00000000-0000-0000-0000-000000000002',
  admin: '00000000-0000-0000-0000-000000000003',
  unlinked: '00000000-0000-0000-0000-000000000004',
};

export const sampleQuestions = Array.from({length: 25}, (_, index) => ({
  category: index < 15 ? 'rowing' : 'club',
  prompt: `연습 문제 ${index + 1}번의 합은? ${index + 1} + 1`,
  choices: [0, 1, 2, 3].map(offset => String(index + 2 + offset)),
  answer: 0,
  explanation: '정수 1을 더합니다.',
  difficulty: '쉬움',
  image: ['club-water', 'club-race', 'club-erg', 'eight', 'scull', 'erg'][index % 6],
  sources: ['https://firefly247.github.io/src-leaderboard/'],
}));

export async function quizDatabase(pgliteEntry, questions = sampleQuestions) {
  const {PGlite} = await import(pathToFileURL(resolve(pgliteEntry)));
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.club_accounts (user_id uuid primary key, player_name text unique, role text not null);
    insert into public.club_accounts values
      ('${actors.member}', '미리보기 회원', 'member'),
      ('${actors.other}', '두 번째 회원', 'member'),
      ('${actors.admin}', '미리보기 관리자', 'admin'),
      ('${actors.unlinked}', null, 'member');
  `);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261206090000_rowing_quiz.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261206120000_rowing_quiz_member_entry.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261206130000_rowing_quiz_question_count.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261216120000_rowing_quiz_retake.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261216130000_rowing_quiz_visibility.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261217120000_rowing_quiz_shortlist.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261217130000_rowing_quiz_training_photos.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261217140000_rowing_quiz_start_results.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261217150000_rowing_quiz_restart.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261217160000_rowing_quiz_reviewed_choices.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261217180000_rowing_quiz_immediate_review.sql', import.meta.url), 'utf8'));
  await db.exec(makeQuizSeed(questions));

  async function rpc(actor, action, {p_nickname = null, p_step = null, p_choice = null, p_page = 0} = {}) {
    return db.transaction(async transaction => {
      await transaction.exec(actor ? 'set local role authenticated' : 'set local role anon');
      await transaction.query("select set_config('request.jwt.claim.sub', $1, true)", [actor ?? '']);
      const {rows} = await transaction.query('select public.rowing_quiz_2026($1,$2,$3,$4,$5) as result',
        [action, p_nickname, p_step, p_choice, p_page]);
      return rows[0].result;
    });
  }
  return {db, rpc};
}
