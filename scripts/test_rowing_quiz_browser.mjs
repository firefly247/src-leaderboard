import assert from 'node:assert/strict';
import {mkdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {startPreview} from './preview_rowing_quiz.mjs';
import {sampleQuestions} from '../tests/fixtures/rowing-quiz-db.mjs';

const [pglite, playwright, executablePath, questionFile] = process.argv.slice(2);
if (!pglite || !playwright) {
  throw new Error('Usage: node scripts/test_rowing_quiz_browser.mjs <PGlite dist/index.js> <Playwright index.mjs> [browser path] [questions.json]');
}
const {chromium} = await import(pathToFileURL(resolve(playwright)));
const questions = questionFile
  ? JSON.parse((await readFile(questionFile, 'utf8')).replace(/^\uFEFF/, ''))
  : sampleQuestions;
const fixedChoices = new Set(questions.length === 15 ? [1, 3, 5, 8, 9, 10, 11, 13] : []);
const replacementPhotos = new Set(['question-water-stroke', 'question-rowing-motion', 'question-boat-detail', 'question-race-start']);
const expectedScore = Math.round((questions.length - 2) * 100 / questions.length);
const scoreText = `${expectedScore}점`;
const preview = await startPreview({pglite, questionFile});
let browser;
try {
  browser = await chromium.launch({executablePath});
  const context = await browser.newContext({viewport: {width: 375, height: 750}, isMobile: true, hasTouch: true});
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', {value: () => true});
    Object.defineProperty(navigator, 'share', {value: async data => {
      window.sharedResult = {...data, files: data.files?.map(file => ({name: file.name, type: file.type}))};
    }});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(preview.url);
  const entryHeading = '조정 상식부터 동호회 역사까지! Attention,';
  await page.getByRole('heading', {name: entryHeading, exact: true}).waitFor();
  const title = page.getByRole('heading', {name: '조정력 고사', exact: true});
  assert.equal(await title.locator('br').count(), 0);
  assert.equal(await page.getByRole('contentinfo').count(), 0);
  await page.getByRole('button', {name: 'Go', exact: true}).waitFor();
  const entryButtons = page.locator('.entry-buttons .button');
  assert.deepEqual(await entryButtons.allTextContents(), ['Go', '결과 보기', '순위 보기', '응시 이력']);
  assert.equal(await entryButtons.evaluateAll(buttons => buttons.every((button, index) =>
    button.offsetWidth === button.parentElement.clientWidth &&
    (index === 0 || button.offsetTop > buttons[index - 1].offsetTop))), true);
  assert.equal(await page.getByRole('button', {name: '결과 보기', exact: true}).isDisabled(), true);
  assert.equal((await page.locator('.hero').boundingBox()).height, 148);
  assert.equal(await page.locator('#question-count').textContent(), `${questions.length}문항`);
  assert.equal(await page.getByRole('textbox').count(), 0);
  const output = '.local/rowing-quiz';
  await mkdir(output, {recursive: true});
  await page.screenshot({path: output + '/mobile-start.png', fullPage: true});
  await page.getByRole('button', {name: 'Go', exact: true}).tap();

  async function step(number) {
    await page.getByRole('progressbar').and(page.locator(`[aria-valuenow="${number}"]`)).waitFor();
  }
  await step(1);
  if (fixedChoices.has(1)) {
    assert.deepEqual(await page.locator('.choices button span:last-child').allTextContents(), questions[0].choices);
  }
  assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuemax'), String(questions.length));
  if (questions.length === 15 && !questions[0].image) {
    assert.equal(await page.locator('.question-photo').count(), 0);
  } else {
    await page.waitForFunction(() => document.querySelector('.question-photo')?.naturalWidth > 0);
  }
  assert.equal(await page.locator('.choices button').count(), 4);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path: output + '/mobile-question.png', fullPage: true});
  await page.reload();
  await step(1);
  await page.evaluate(() => {
    window.questionFeedback = [];
    const app = document.querySelector('#app');
    new MutationObserver(() => {
      const message = app.querySelector('.question [role="status"]')?.textContent;
      if (message) window.questionFeedback.push(message);
    }).observe(app, {subtree:true, childList:true, characterData:true});
  });
  await step(2);

  for (let number = 2; number <= questions.length; number++) {
    await step(number);
    const prompt = await page.locator('.question h1').textContent();
    const question = questions.find(item => item.prompt === prompt);
    if (questions.length === 15) assert.equal(prompt, questions[number - 1].prompt);
    assert.equal(await page.locator('.choices button').count(), question.choices.length);
    if (fixedChoices.has(number)) {
      assert.deepEqual(await page.locator('.choices button span:last-child').allTextContents(), question.choices);
    }
    if (replacementPhotos.has(question.image)) {
      const photo = page.locator('.question-photo');
      await photo.evaluate(img => img.decode());
      assert.ok((await photo.getAttribute('src')).endsWith('/' + question.image + '.webp'));
    }
    if (question.image === 'question-pm5' || question.image === 'question-founders') {
      const photo = page.locator('.question-photo');
      await photo.evaluate(img => img.decode());
      const dimensions = await photo.evaluate(img => ({
        rendered: img.clientWidth / img.clientHeight,
        original: img.naturalWidth / img.naturalHeight,
        portrait: img.classList.contains('question-photo-portrait'),
        displayedWidth: img.clientWidth,
        containerWidth: img.parentElement.clientWidth,
      }));
      assert.ok(Math.abs(dimensions.rendered - dimensions.original) < .025);
      assert.equal(dimensions.portrait, question.image === 'question-pm5');
      assert.ok(dimensions.displayedWidth <= dimensions.containerWidth);
    }
    const choice = number === 2 ? (question.answer + 1) % question.choices.length : question.answer;
    await page.locator('.choices button').filter({has: page.getByText(question.choices[choice], {exact: true})}).tap();
  }
  const closing = page.getByRole('region', {name: '수고하셨습니다'});
  await closing.waitFor();
  assert.equal(await page.locator('.score').count(), 0);
  assert.equal(await closing.locator(':scope > p').textContent(), '삼조클 화이팅!!');
  assert.deepEqual(await closing.locator('figcaption').allTextContents(), ['2013', '2026']);
  await page.waitForFunction(() => [...document.querySelectorAll('.result-photo-pair img')].every(img => img.naturalWidth > 0));
  const images = await closing.locator('img').evaluateAll(photos => photos.map(photo => ({
    top: photo.offsetParent.offsetTop,
    renderedRatio: photo.clientWidth / photo.clientHeight,
    naturalRatio: photo.naturalWidth / photo.naturalHeight,
  })));
  assert.ok(images[0].top < images[1].top);
  assert.ok(images.every(image => Math.abs(image.renderedRatio - image.naturalRatio) < .01));
  const completionReview = closing.getByRole('button', {name: '정답 보기', exact: true});
  await completionReview.tap();
  await closing.getByText(/부터 정답과 해설을 볼 수 있습니다/).waitFor();
  assert.equal(await closing.locator('table').count(), 0);
  assert.equal(await page.locator('.score').count(), 0);
  await completionReview.tap();
  await page.screenshot({path: output + '/mobile-completion.png', fullPage: true});
  await closing.getByRole('button', {name: '다음', exact: true}).tap();
  await page.getByRole('heading', {name: '총점', exact:true}).waitFor();
  assert.equal(await page.locator('.score').textContent(), scoreText);
  assert.doesNotMatch(await page.locator('.result-card').textContent(), /정답|오답/);
  const feedback = await page.evaluate(() => window.questionFeedback);
  assert.ok(feedback.includes('다음 문항을 불러오는 중…'));
  assert.ok(feedback.every(message => ['다음 문항을 불러오는 중…', '총점을 계산하는 중…'].includes(message)));
  await page.screenshot({path: output + '/mobile-result.png', fullPage: true});
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '결과 카드 저장'}).tap();
  const png = await download;
  assert.equal(png.suggestedFilename(), 'samsung-rowing-quiz-2026.png');
  const bytes = await readFile(await png.path());
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  assert.equal(bytes.readUInt32BE(16), 1000);
  await page.getByRole('button', {name: '카카오톡 공유'}).tap();
  const shared = await page.evaluate(() => window.sharedResult);
  assert.ok(shared.text.includes(scoreText));
  assert.equal(shared.files[0].type, 'image/png');
  const kakaoPayload = await page.evaluate(async score => {
    const module = await import('/static/rowing-quiz/share.mjs');
    let payload;
    const sdk = {Share: {sendDefault(value) { payload = value; }}};
    await module.shareResult({score}, '태릉이 놓친 인재', null, sdk);
    return payload;
  }, expectedScore);
  assert.equal(kakaoPayload.objectType, 'feed');
  assert.ok(kakaoPayload.content.description.includes(scoreText));
  assert.ok(kakaoPayload.content.link.mobileWebUrl.endsWith('/static/rowing-quiz/'));
  await page.getByRole('button', {name: '순위 보기', exact: true}).tap();
  await page.getByText('미리보기 관리자', {exact: true}).waitFor();
  await page.getByRole('link', {name: '돌아가기', exact: true}).tap();
  await page.getByRole('button', {name: 'Go', exact: true}).waitFor();
  assert.equal(await page.getByRole('heading', {name: '수고하셨습니다', exact: true}).count(), 0);
  await page.getByRole('button', {name: '응시 이력', exact: true}).tap();
  await page.getByText('미리보기 관리자', {exact: true}).waitFor();
  await page.getByRole('link', {name: '돌아가기', exact: true}).tap();
  await page.getByRole('button', {name: 'Go', exact: true}).waitFor();
  assert.equal(await page.getByRole('heading', {name: '수고하셨습니다', exact: true}).count(), 0);
  await page.getByRole('button', {name: '결과 보기', exact: true}).tap();
  await page.getByRole('button', {name: '정답 보기', exact: true}).tap();
  await page.getByText(/부터 정답과 해설을 볼 수 있습니다/).waitFor();
  await preview.db.exec("update rowing_quiz.event set closes_at = now() - interval '11 minutes'");
  await page.getByRole('button', {name: '결과 새로고침'}).tap();
  await page.getByRole('button', {name: '정답 보기', exact: true}).tap();
  assert.equal(await page.locator('.review-table tbody tr').count(), questions.length);
  assert.equal(await page.getByRole('button', {name: '다시 응시'}).count(), 0);
  await preview.db.exec("update rowing_quiz.event set closes_at = now() + interval '1 day'");
  await page.goto(preview.url + '?entry=1');
  const showResult = page.getByRole('button', {name: '결과 보기', exact: true});
  const go = page.getByRole('button', {name: 'Go', exact: true});
  assert.equal(await showResult.isEnabled(), true);
  await showResult.tap();
  await page.getByRole('heading', {name: '총점', exact: true}).waitFor();
  assert.equal(await page.locator('.score').textContent(), scoreText);
  await page.goto(preview.url + '?entry=1');
  await go.tap();
  await step(1);
  assert.equal((await preview.db.query('select count(*)::int as count from rowing_quiz.attempts')).rows[0].count, 2);
  await page.goto(preview.url + '?entry=1');
  await showResult.tap();
  await page.getByRole('heading', {name: '총점', exact: true}).waitFor();
  assert.equal(await page.locator('.score').textContent(), scoreText);
  await page.getByRole('button', {name: '응시 이력', exact: true}).tap();
  const reset = page.getByRole('button', {name: '응시 기록 초기화'});
  page.once('dialog', dialog => dialog.dismiss());
  await reset.tap();
  assert.equal(await page.getByText('미리보기 관리자', {exact: true}).count(), 2);
  page.once('dialog', dialog => dialog.accept());
  await reset.tap();
  await page.getByText('응시 기록 2건을 초기화했습니다.').waitFor();
  await page.getByRole('link', {name: '돌아가기', exact: true}).tap();
  await page.getByRole('button', {name: 'Go', exact: true}).tap();
  await step(1);
  await preview.db.exec("update rowing_quiz.attempts set started_at = now() - interval '11 minutes'");
  await page.reload();
  await go.tap();
  await step(1);
  const {rows} = await preview.db.query('select attempt_no from rowing_quiz.attempts order by attempt_no');
  assert.deepEqual(rows.map(row => row.attempt_no), [1, 2]);
  await page.locator('.choices button').first().tap();
  await step(2);
  await preview.db.exec("update rowing_quiz.attempts set question_at = now() - interval '11 seconds' where attempt_no = 2");
  await page.goto(preview.url + '?entry=1');
  await page.getByRole('heading', {name: entryHeading, exact: true}).waitFor();
  assert.equal((await preview.db.query('select steps from rowing_quiz.attempts where attempt_no = 2')).rows[0].steps, 1);
  assert.equal(await page.getByRole('progressbar').count(), 0);
  await page.getByRole('button', {name: 'Go', exact: true}).tap();
  await step(1);
  const restart = await preview.db.query(`select attempt_no, steps, abandoned_at is not null as abandoned
    from rowing_quiz.attempts where attempt_no >= 2 order by attempt_no`);
  assert.deepEqual(restart.rows, [
    {attempt_no: 2, steps: 1, abandoned: true},
    {attempt_no: 3, steps: 0, abandoned: false},
  ]);
  await page.goto(preview.url + '?entry=1');
  await page.getByRole('button', {name: '응시 이력', exact: true}).tap();
  await page.getByText(/2차 · 중단/).waitFor();
  assert.deepEqual(errors, []);
  console.log(`375px browser: layout, photos, timeout, resume, no answer feedback, final total ${expectedScore}/100, PNG, sharing, rankings, admin, and review passed.`);
} finally {
  await browser?.close();
  await preview.close();
}
