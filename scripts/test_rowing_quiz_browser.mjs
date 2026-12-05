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
  await page.getByLabel('응시 닉네임').fill('모바일크루');
  const output = '.local/rowing-quiz';
  await mkdir(output, {recursive: true});
  await page.screenshot({path: output + '/mobile-start.png', fullPage: true});
  await page.getByRole('button', {name: '응시 시작'}).tap();

  async function step(number) {
    await page.getByRole('progressbar').and(page.locator(`[aria-valuenow="${number}"]`)).waitFor();
  }
  await step(1);
  await page.waitForFunction(() => document.querySelector('.question-photo')?.naturalWidth > 0);
  assert.equal(await page.locator('.choices button').count(), 4);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path: output + '/mobile-question.png', fullPage: true});
  await page.reload();
  await step(1);
  await step(2);

  for (let number = 2; number <= 30; number++) {
    await step(number);
    const prompt = await page.locator('.question h1').textContent();
    const question = questions.find(item => item.prompt === prompt);
    await page.locator('.choices button').filter({has: page.getByText(question.choices[question.answer], {exact: true})}).tap();
  }
  await page.getByText('정답 29 / 30', {exact: false}).waitFor();
  assert.equal(await page.locator('.score').textContent(), '97점');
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
  assert.match(shared.text, /97점/);
  assert.equal(shared.files[0].type, 'image/png');
  const kakaoPayload = await page.evaluate(async () => {
    const module = await import('/static/rowing-quiz/share.mjs');
    let payload;
    const sdk = {Share: {sendDefault(value) { payload = value; }}};
    await module.shareResult({nickname: '모바일크루', score: 97}, '태릉이 놓친 인재', null, sdk);
    return payload;
  });
  assert.equal(kakaoPayload.objectType, 'feed');
  assert.match(kakaoPayload.content.description, /97점/);
  assert.ok(kakaoPayload.content.link.mobileWebUrl.endsWith('/static/rowing-quiz/'));
  await page.getByRole('button', {name: '이벤트 순위'}).tap();
  await page.getByText('모바일크루', {exact: true}).waitFor();
  await page.getByRole('button', {name: '모의고사로 돌아가기'}).tap();
  await page.getByRole('button', {name: '관리자 결과'}).tap();
  await page.getByText('미리보기 관리자 · 모바일크루', {exact: true}).waitFor();
  await page.getByRole('button', {name: '모의고사로 돌아가기'}).tap();
  await page.getByText('정답 및 해설', {exact: true}).tap();
  await page.getByText(/부터 정답과 해설을 볼 수 있습니다/).waitFor();
  await preview.db.exec("update rowing_quiz.event set closes_at = now() - interval '11 minutes'");
  await page.getByRole('button', {name: '결과 새로고침'}).tap();
  await page.getByText('정답 및 해설', {exact: true}).tap();
  assert.equal(await page.locator('.review li').count(), 30);
  assert.deepEqual(errors, []);
  console.log('375px browser: layout, photos, timeout, resume, 97/100, PNG, native sharing, Kakao payload, rankings, admin, and review passed.');
} finally {
  await browser?.close();
  await preview.close();
}
