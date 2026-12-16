import {photos} from './photos.mjs?v=20261217-02';
import {downloadCard, prepareKakao, resultCard, shareResult} from './share.mjs?v=20261217-02';

const legacyQuestionCount = 30;
const duration = 10_000;
const pageSize = 25;
const app = document.querySelector('#app');
const welcome = app.firstElementChild.cloneNode(true);
welcome.hidden = false;
const client = window.ClubApi?.client;
const preview = ['localhost', '127.0.0.1'].includes(location.hostname) && window.ROWING_QUIZ_PREVIEW;
const errors = {
  quiz_closed: '응시 접수가 마감되었거나 아직 열리지 않았습니다.',
  quiz_member_required: '승인된 삼성조정클럽 회원 계정으로 로그인해 주세요.',
  quiz_already_entered: '이 회원으로 응시한 기록이 있습니다. 처음 응시한 카카오 계정으로 접속해 주세요.',
  quiz_member_changed: '응시 때 연결한 회원과 현재 연결된 회원이 다릅니다. 운영진에게 문의해 주세요.',
  quiz_admin_required: '이벤트 결과는 클럽 관리자 계정에서 조회할 수 있습니다.',
  quiz_unavailable: '문항을 준비 중입니다. 운영진에게 문의해 주세요.',
  quiz_preview_required: '아직 오픈 전입니다. 이벤트가 열리면 공지할게요.',
};
const formatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const date = value => formatter.format(new Date(value));
const seconds = ms => (ms / 1000).toFixed(3) + '초';
let timer;
let tick;
let screen;
let visibleStep;
let resultRevealed = false;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(text, run, className = 'button') {
  const element = node('button', text, className);
  element.type = 'button';
  if (run) element.addEventListener('click', run);
  return element;
}

function status(text = '') {
  const message = node('p', text, 'message');
  message.setAttribute('role', 'status');
  return message;
}

function stopTimer() {
  clearInterval(timer);
  tick = null;
}

function mount(view, body, heading) {
  stopTimer();
  const change = screen !== view;
  screen = view;
  app.replaceChildren(body);
  app.setAttribute('aria-busy', 'false');
  if (heading && change) {
    heading.tabIndex = -1;
    heading.focus({preventScroll: true});
    window.scrollTo(0, 0);
  }
}

function section(title, className = '') {
  const body = node('section', undefined, 'panel ' + className);
  const heading = node('h1', title);
  body.append(heading);
  return {body, heading};
}

async function request(action, params = {}) {
  const sentAt = performance.now();
  const response = preview
    ? await preview.rpc(action, params)
    : await client.rpc('rowing_quiz_2026', {p_action: action, ...params});
  if (response.error) throw response.error;
  const data = response.data;
  const delay = Math.min(750, (performance.now() - sentAt) / 2);
  return {...data, remainingMs: Math.max(0, (data.remainingMs ?? 0) - delay)};
}

function errorText(error) {
  return errors[error?.message] || '연결을 확인한 뒤 다시 시도해 주세요.';
}

function navigation(context) {
  if (!context.eligible && !context.admin) return document.createDocumentFragment();
  const nav = node('nav', undefined, 'actions secondary-actions');
  nav.setAttribute('aria-label', '이벤트 메뉴');
  if (context.eligible) nav.append(button('이벤트 순위', () => showList(false)));
  if (context.admin) nav.append(button('관리자 결과', () => showList(true)));
  return nav;
}

function preloadPhotos() {
  for (const photo of Object.values(photos)) {
    const image = new Image();
    image.fetchPriority = 'low';
    image.src = new URL(photo.path, import.meta.url).href;
  }
}

function retryButton(context, message) {
  const retry = button('다시 응시', async () => {
    retry.disabled = true;
    try {
      const data = await request('retry', {p_nickname: context.attemptToken});
      if (data.state === 'active') resultRevealed = false;
      render(data);
    } catch (error) {
      message.textContent = errorText(error);
      retry.disabled = false;
    }
  }, 'button primary');
  return retry;
}

function showWelcome(context, intro = '') {
  const body = welcome.cloneNode(true);
  const count = context.questionCount ?? (context.eligible ? legacyQuestionCount : 0);
  if (count > 0) {
    const total = body.querySelector('#question-count');
    total.append(node('strong', String(count)), '문항');
    total.hidden = false;
  }
  const actions = body.querySelector('#entry-actions');
  const message = status(intro);
  actions.replaceChildren(message);
  if (['open', 'preview'].includes(context.phase) && context.eligible && context.state !== 'expired') {
    const rules = node('p', context.preview
      ? '관리자 미리보기입니다. 여기서 푼 결과는 정식 이벤트 순위에 포함되지 않습니다.'
      : '이벤트 기간에는 다시 응시할 수 있습니다. 승인 회원용 순위표에는 회원별 최고 기록이 표시됩니다.', 'muted');
    rules.id = 'entry-rules';
    const start = button('Go', null, 'button primary');
    start.setAttribute('aria-describedby', rules.id);
    start.addEventListener('focus', preloadPhotos, {once: true});
    start.addEventListener('click', async () => {
      if (start.disabled) return;
      start.disabled = true;
      message.textContent = '출발을 준비하고 있습니다…';
      try {
        preloadPhotos();
        const data = await request('start');
        if (data.state === 'active') resultRevealed = false;
        render(data);
      } catch (error) {
        message.textContent = errorText(error);
        start.disabled = false;
      }
    });
    actions.append(rules, start);
  } else if (context.state === 'expired') {
    message.textContent = '응시 가능 시간 10분이 지났습니다. 이번 응시는 마감되었습니다.';
    if (context.canRetry) actions.append(retryButton(context, message));
  } else if (!context.signedIn && context.phase !== 'unscheduled') {
    message.textContent = intro || (context.phase === 'open' ? '클럽 회원 계정으로 로그인해 시작하세요.'
      : context.phase === 'scheduled' ? `한국시간 ${date(context.opensAt)}에 응시가 열립니다.`
        : '접수가 종료됐습니다. 로그인하면 이전 결과를 확인할 수 있습니다.');
    const login = button('카카오로 클럽 로그인', async () => {
      login.disabled = true;
      try {
        const {error} = await client.auth.signInWithOAuth({
          provider: 'kakao', options: {
            redirectTo: new URL('./', location.href).href, queryParams: {scope: 'profile_nickname'},
          },
        });
        if (error) throw error;
      } catch {
        message.textContent = '카카오 로그인에 연결하지 못했습니다. 다시 시도해 주세요.';
        login.disabled = false;
      }
    }, 'button kakao');
    actions.append(login);
  } else if (context.phase === 'open') {
    message.textContent = '클럽 홈페이지에서 가입을 신청하거나 운영진의 회원 승인 상태를 확인해 주세요.';
    const home = node('a', '클럽 홈페이지에서 확인', 'button');
    home.href = '../../';
    actions.append(home);
  } else if (context.phase) {
    message.textContent = context.phase === 'scheduled' ? `한국시간 ${date(context.opensAt)}에 응시가 열립니다.`
      : context.phase === 'closed' ? '이벤트 응시가 마감되었습니다.' : '연말 이벤트 일정이 확정되면 이곳에서 안내합니다.';
    if (context.phase === 'scheduled') actions.append(button('일정 새로고침', () => loadState('entry')));
    if (context.phase === 'closed' && context.eligible) actions.append(button('응시 결과 보기', refresh));
  } else {
    actions.append(button('다시 확인', () => loadState('entry'), 'button primary'));
  }
  if (context.phase && context.phase !== 'unscheduled') actions.append(navigation(context));
  if (preview) actions.append(node('p', '로컬 미리보기 · 연습 결과만 저장됩니다.', 'muted'));
  mount('welcome', body, body.querySelector('h2'));
}

function showQuestion(data) {
  const {question, step, questionCount: count = legacyQuestionCount} = data;
  const {body, heading} = section(question.prompt, 'question');
  const meta = node('div', undefined, 'quiz-meta');
  const progress = node('div', undefined, 'quiz-progress');
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-label', '문항 진행률');
  progress.setAttribute('aria-valuemin', '0');
  progress.setAttribute('aria-valuemax', String(count));
  progress.setAttribute('aria-valuenow', String(step));
  const bars = node('div', undefined, 'progress-bars');
  const timeFill = node('div', undefined, 'time-fill');
  const timeTrack = node('div', undefined, 'time-track');
  timeTrack.setAttribute('aria-hidden', 'true');
  timeTrack.append(timeFill);
  const clock = node('span', '10초', 'clock');
  clock.setAttribute('aria-label', '남은 시간');
  meta.append(node('span', `${step} / ${count} · ${question.category === 'club' ? '클럽 상식' : '조정 지식'}`), clock);
  progress.style.setProperty('--progress', `${step / count * 100}%`);
  bars.append(progress, timeTrack);
  body.prepend(meta, bars);
  const photo = photos[question.image];
  if (photo) {
    const image = node('img', undefined, 'question-photo');
    image.alt = photo.alt;
    image.decoding = 'async';
    image.addEventListener('load', () => {
      image.classList.toggle('question-photo-portrait', image.naturalHeight > image.naturalWidth);
    }, {once: true});
    image.addEventListener('error', () => { image.hidden = true; }, {once: true});
    image.src = new URL(photo.path, import.meta.url).href;
    heading.before(image);
  }
  const prompt = node('div', undefined, 'choices');
  const message = status();
  let sending = false;
  const choices = question.choices.map((choice, index) => {
    const item = button('', () => advance(index), 'button choice');
    const number = node('span', String(index + 1), 'option-number');
    number.setAttribute('aria-hidden', 'true');
    item.append(number, node('span', choice));
    return item;
  });
  prompt.append(...choices);
  body.append(prompt, message);
  mount('question', body, heading);
  if (visibleStep !== step) {
    heading.tabIndex = -1;
    heading.focus({preventScroll: true});
    window.scrollTo(0, 0);
  }
  visibleStep = step;
  const room = Math.max(150, data.remainingMs);
  const perfDeadline = performance.now() + room;
  const wallDeadline = Date.now() + room;

  async function advance(choice) {
    if (sending) return;
    sending = true;
    stopTimer();
    for (const control of choices) control.disabled = true;
    message.textContent = step < count ? '다음 문항을 불러오는 중…' : '총점을 계산하는 중…';
    try {
      render(await request('answer', {p_step: step, p_choice: choice, p_nickname: data.attemptToken}));
    } catch (error) {
      message.textContent = errorText(error);
      body.append(button('제출 다시 시도', event => {
        event.currentTarget.remove();
        sending = false;
        advance(choice);
      }));
    }
  }

  tick = () => {
    const remaining = Math.max(0, Math.min(perfDeadline - performance.now(), wallDeadline - Date.now()));
    clock.textContent = Math.ceil(remaining / 1000) + '초';
    clock.classList.toggle('urgent', remaining < 3000);
    timeFill.style.transform = `scaleX(${Math.min(1, remaining / duration)})`;
    if (remaining === 0) advance(null);
  };
  timer = setInterval(tick, 50);
  tick();
}

function grade(score) {
  if (score >= 90) return '태릉이 놓친 인재';
  if (score >= 75) return '크루의 리듬 메이커';
  if (score >= 50) return '주말의 에르고 지배자';
  if (score >= 25) return '물살에 적응 중';
  return '오늘부터 새내기 로워';
}

function showResult(data) {
  const level = grade(data.score);
  const {body, heading} = section('총점', 'result');
  const card = node('div', undefined, 'result-card');
  card.append(node('p', data.memberName + ' 님의 조정력', 'eyebrow'));
  const score = node('p', String(data.score), 'score');
  score.id = 'final-score';
  score.append(node('span', '점'));
  heading.setAttribute('aria-describedby', score.id);
  card.append(heading, score, node('p', level, 'result-grade'), node('p', `총 응답 ${seconds(data.totalMs)}`));
  card.append(node('p', `최고 기록 순위 ${data.rank}위`, 'rank-badge'));
  const actions = node('div', undefined, 'actions');
  const message = status();
  let file;
  let kakao;
  const save = button('결과 카드 저장', () => downloadCard(file), 'button primary');
  save.disabled = true;
  resultCard(data, level).then(value => {
    file = value;
    save.disabled = !file;
    if (!file) message.textContent = '이 브라우저에서 결과 카드를 만들 수 없습니다.';
  });
  const share = button('카카오톡 공유', async () => {
    message.textContent = await shareResult(data, level, file, kakao);
  }, 'button kakao');
  const shareKey = window.ROWING_QUIZ_CONFIG?.kakaoShareKey;
  if (shareKey) {
    share.disabled = true;
    prepareKakao(shareKey).then(sdk => { kakao = sdk; share.disabled = false; });
  }
  actions.append(save, share);
  if (data.canRetry) actions.append(retryButton(data, message));
  body.prepend(card);
  body.append(actions, message, navigation(data));
  body.append(answerReview(data));
  mount('result', body, heading);
}

function answerReview(data) {
  const review = node('details', undefined, 'review');
  const summary = node('summary', '정답 보기', 'button');
  summary.setAttribute('role', 'button');
  review.append(summary);
  if (!data.review) {
    const reviewNotice = Number.isFinite(Date.parse(data.reviewAt))
      ? `한국시간 ${date(data.reviewAt)}부터 정답과 해설을 볼 수 있습니다.`
      : '이벤트 마감 10분 뒤부터 정답과 해설을 볼 수 있습니다.';
    review.append(node('p', reviewNotice),
      button('결과 새로고침', refresh));
  } else {
    const table = node('table', undefined, 'review-table');
    const headings = ['번호', '문제', '내 답', '정답', '해설'];
    const header = table.createTHead().insertRow();
    for (const title of headings) {
      const cell = node('th', title);
      cell.scope = 'col';
      header.append(cell);
    }
    const rows = table.createTBody();
    for (const [index, item] of data.review.entries()) {
      const row = rows.insertRow();
      const number = node('th', String(index + 1));
      number.scope = 'row';
      const choice = node('td', undefined, item.correct ? 'correct' : 'incorrect');
      choice.append(node('strong', item.correct ? '정답' : '오답'),
        node('p', item.selected ?? '시간 초과'));
      const prompt = node('td', item.prompt);
      prompt.append(node('p', item.difficulty, 'muted'));
      const explanation = node('td', item.explanation);
      item.sources.forEach((url, index) => {
        const source = node('a', `근거 ${index + 1}`);
        source.href = url;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        explanation.append(' ', source);
      });
      row.append(number, prompt, choice, node('td', item.answer), explanation);
    }
    const scroll = node('div', undefined, 'review-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', '정답 및 해설 표');
    scroll.append(table);
    review.append(scroll);
  }
  return review;
}

function showCompletion(data) {
  const {body, heading} = section('수고하셨습니다', 'result result-closing');
  heading.id = 'result-closing-heading';
  body.setAttribute('aria-labelledby', heading.id);
  const photoPair = node('div', undefined, 'result-photo-pair');
  for (const [year, file, description, height] of [
    ['2013', 'club-past.webp?v=2', '건물 앞에서 오어를 들고 선 삼성조정클럽 회원들', 674],
    ['2026', 'club-present.webp?v=2', '시상대에서 현수막을 들고 기념 촬영한 삼성조정클럽 회원들', 636],
  ]) {
    const figure = node('figure');
    const photo = node('img');
    photo.src = new URL('./images/' + file, import.meta.url).href;
    photo.alt = description;
    photo.width = 1024;
    photo.height = height;
    photo.decoding = 'async';
    figure.append(photo, node('figcaption', year));
    photoPair.append(figure);
  }
  const next = button('다음', () => {
    resultRevealed = true;
    showResult(data);
  }, 'button primary');
  body.append(node('p', '삼조클 화이팅!!'), photoPair, next, answerReview(data));
  mount('completion', body, heading);
}

function showList(admin, page = 0, notice = '') {
  const view = admin ? 'admin' : 'leaderboard';
  const {body, heading} = section(admin ? '관리자 결과' : '이벤트 순위', 'listing');
  const message = status('결과를 불러오는 중…');
  const back = button('조정력 고사로 돌아가기', refresh);
  body.append(message, back);
  mount(view, body, heading);
  request(view, {p_page: page}).then(data => {
    if (!body.isConnected) return;
    const list = node('ol', undefined, 'rank-list');
    for (const entry of data.entries.slice(0, pageSize)) {
      const item = node('li');
      if (admin) {
        const state = {finished: '완료', active: '진행 중', expired: '시간 만료'}[entry.state];
        item.append(node('strong', entry.memberName),
          node('span', `${entry.attemptNumber ?? 1}차 · ${state} · ${entry.steps}/${entry.questionCount ?? legacyQuestionCount}문항 · ${entry.correct}개 정답`),
          node('span', entry.score == null ? seconds(entry.totalMs) : `${entry.score}점 · ${seconds(entry.totalMs)}`),
          node('span', `시작 ${date(entry.startedAt)}${entry.finishedAt ? ' · 완료 ' + date(entry.finishedAt) : ''}`));
      } else {
        item.append(node('span', `${entry.rank}위`, 'placing'), node('strong', entry.memberName),
          node('span', `${entry.score}점`), node('span', seconds(entry.totalMs), 'muted'));
      }
      list.append(item);
    }
    message.textContent = notice || (data.entries.length ? (admin ? '회원별 응시 진행과 결과를 확인합니다.'
      : '회원별 최고 기록입니다. 점수가 같으면 총 응답 시간이 짧은 참가자가 앞섭니다.') : '아직 표시할 결과가 없습니다.');
    if (admin && data.entries.length) {
      const target = data.preview ? '관리자 미리보기' : '정식 이벤트';
      const reset = button('응시 기록 초기화', async () => {
        if (!window.confirm(`${target}의 전체 응시 기록과 순위를 삭제하시겠습니까? 삭제한 기록은 복구할 수 없습니다.`)) return;
        reset.disabled = true;
        try {
          const result = await request('reset');
          if (body.isConnected) showList(true, 0, `응시 기록 ${result.resetCount}건을 초기화했습니다.`);
        } catch (error) {
          message.textContent = errorText(error);
          reset.disabled = false;
        }
      }, 'button reset-button');
      back.before(reset);
    }
    back.before(list);
    const pagination = node('div', undefined, 'actions');
    if (page > 0) pagination.append(button('이전 페이지', () => showList(admin, page - 1)));
    if (data.entries.length > pageSize) pagination.append(button('다음 페이지', () => showList(admin, page + 1)));
    back.before(pagination);
  }).catch(error => {
    message.textContent = errorText(error);
    back.before(button('다시 조회', () => showList(admin, page)));
  });
}

function render(data) {
  if (data.phase === 'locked') {
    const {body, heading} = section('아직 오픈 전입니다', 'listing');
    body.append(status('이벤트가 열리면 클럽 홈페이지에서 공지할게요.'));
    const home = node('a', '클럽 홈페이지', 'button');
    home.href = '../../';
    body.append(home);
    mount('locked', body, heading);
  } else if (data.state === 'active') showQuestion(data);
  else if (data.state === 'finished') {
    if (resultRevealed) showResult(data);
    else showCompletion(data);
  }
  else showWelcome(data);
}

async function loadState(action) {
  try {
    if (action === 'entry') {
      // The standings response has the entry context without advancing an active attempt.
      try {
        showWelcome(await request('leaderboard'));
      } catch (error) {
        if (error.message === 'quiz_preview_required') render({phase: 'locked'});
        else if (error.message === 'quiz_member_required') await refresh();
        else throw error;
      }
      return;
    }
    render(await request(action));
  } catch (error) {
    if (error.code === 'PGRST202') render({phase: 'locked'});
    else showWelcome({}, errorText(error));
  }
}

function refresh() {
  return loadState('status');
}

async function init() {
  for (const photo of Object.values(photos)) {
    const item = node('li', photo.credit + ' · ' + photo.rights);
    if (photo.source) {
      const link = node('a', photo.credit);
      link.href = photo.source;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      item.replaceChildren(link, ' · ' + photo.rights);
    }
    document.querySelector('#photo-credits').append(item);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick?.(); });
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const showEntry = params.has('entry') || Boolean(code);
  if (params.has('entry')) history.replaceState(null, '', location.pathname);
  if (code || params.has('error')) {
    history.replaceState(null, '', location.pathname);
    try {
      if (!code) throw new Error();
      const {error} = await client.auth.exchangeCodeForSession(code);
      if (error) throw error;
    } catch {
      showWelcome({phase: 'open', signedIn: false}, '카카오 로그인 요청이 만료되었거나 취소됐습니다. 다시 시도해 주세요.');
      return;
    }
  }
  await loadState(showEntry ? 'entry' : 'status');
  if (!preview) {
    client?.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') location.reload();
    });
  }
}

void init();
