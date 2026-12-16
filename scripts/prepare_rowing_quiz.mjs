import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {photos} from '../static/rowing-quiz/photos.mjs';

export function validateQuestions(questions) {
  const count = questions.length;
  assert.ok([15, 25, 30].includes(count), 'Unsupported question count');
  const clubCount = count === 15 ? 5 : 10;
  assert.equal(questions.filter(q => q.category === 'club').length, clubCount);
  assert.equal(questions.filter(q => q.category === 'rowing').length, count - clubCount);
  assert.equal(new Set(questions.map(q => q.prompt)).size, questions.length, 'Duplicate question');
  const validText = text => typeof text === 'string' && text.trim().length > 0;
  for (const [index, question] of questions.entries()) {
    const label = `Question ${index + 1}`;
    assert.ok(validText(question.prompt) && validText(question.explanation), label);
    const choiceCount = question.choices.length;
    assert.ok(choiceCount >= 2 && choiceCount <= 4 && question.choices.every(validText) &&
      new Set(question.choices).size === choiceCount, label);
    assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < choiceCount, label);
    assert.ok(['쉬움', '보통', '어려움'].includes(question.difficulty), label);
    assert.ok(question.image === '' || Object.hasOwn(photos, question.image), label);
    assert.ok(Array.isArray(question.sources) && question.sources.every(source => new URL(source).protocol === 'https:'), label);
  }
}

export function makeQuizSeed(questions) {
  validateQuestions(questions);
  const rows = questions.map((question, i) => ({...question, id: i + 1}));
  const json = JSON.stringify(rows);
  let quote = '$questions$';
  while (json.includes(quote)) quote = quote.replace(/\$$/, '_$');
  return `begin;
lock table rowing_quiz.attempts in access exclusive mode;
do $guard$
begin
  if exists (select 1 from rowing_quiz.attempts) then
    raise exception 'The bank is frozen once an event attempt exists';
  end if;
end;
$guard$;
delete from rowing_quiz.questions;
insert into rowing_quiz.questions
select * from jsonb_populate_recordset(null::rowing_quiz.questions, ${quote}${json}${quote}::jsonb);
commit;
`;
}

export function reviewMarkdown(questions) {
  validateQuestions(questions);
  const escape = text => text.replace(/[|]/g, '\\|').replace(/\r?\n/g, ' ');
  const rows = questions.map((question, i) => {
    const photo = photos[question.image];
    const options = question.choices.map((option, index) => `${index + 1}. ${escape(option)}`).join('<br>');
    return [
      i + 1, question.category === 'rowing' ? '조정 지식' : '클럽 상식', question.difficulty,
      escape(question.prompt), options, `${question.answer + 1}. ${escape(question.choices[question.answer])}`,
      escape(question.explanation),
      question.sources.map((source, index) => `[근거 ${index + 1}](${source})`).join(' · '),
      photo ? (photo.source ? `[${photo.credit}](${photo.source})` : photo.credit) + ` · ${photo.rights}` : '—',
    ].join(' | ');
  });
  const clubCount = questions.filter(q => q.category === 'club').length;
  const sequence = questions.length === 15 ? '검토표 순서로 출제됩니다.' : '문항 순서는 섞입니다.';
  return [
    '# 2026 삼성조정클럽 조정력 고사 검토표',
    '',
    `운영진 검토용입니다. 조정 전문지식 ${questions.length - clubCount}문항과 클럽 상식 ${clubCount}문항입니다. ${sequence} 선택지 순서는 섞입니다.`,
    '',
    '| 번호 | 구분 | 난이도 | 문제 | 선택지 | 정답 | 해설 | 근거 | 사진 출처 및 권리 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(row => '| ' + row + ' |'),
    '',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const file = resolve(process.argv[2] ?? '.local/rowing-quiz/questions.json');
  const questions = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  const directory = dirname(file);
  await writeFile(join(directory, 'seed.sql'), makeQuizSeed(questions));
  await writeFile(join(directory, 'question-review.md'), reviewMarkdown(questions));
  console.log(`Generated seed.sql and question-review.md from ${questions.length} validated questions.`);
}
