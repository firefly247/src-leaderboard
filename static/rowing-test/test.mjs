import { getResult, questions } from "./questions.mjs?v=7";
import { bindEventLink, downloadCard, rowingIndexUrl, shareResult } from "../rowing-quiz/share.mjs?v=20261217-05";
import { renderIndexCard } from "./result-card.mjs?v=6";
import { inKakaoBrowser, resultSaveLink } from "./result-save-link.mjs?v=1";
import { bindRankings } from "./rankings.mjs?v=5";

const intro = document.querySelector("#intro");
const access = document.querySelector("#access");
const accessMessage = document.querySelector("#access-message");
const guestActions = document.querySelector("#guest-actions");
const guestEntry = document.querySelector("#guest-entry");
const guestNamePage = document.querySelector("#guest-name-page");
const guestNameInput = document.querySelector("#guest-name");
const quiz = document.querySelector("#quiz");
const result = document.querySelector("#result");
const start = document.querySelector("#start");
const viewResult = document.querySelector("#view-result");
const retake = document.querySelector("#retake");
const questionCount = document.querySelector("#question-count");
const progress = document.querySelector("#progress");
const questionTitle = document.querySelector("#question");
const answerForm = document.querySelector("#answer-form");
const choices = document.querySelector("#choices");
const previous = document.querySelector("#previous");
const next = document.querySelector("#next");
const resultTitle = document.querySelector("#result-title");
const resultSummary = document.querySelector("#result-summary");
const resultPreview = document.querySelector("#result-preview");
const resultType = document.querySelector("#result-type");
const resultMembership = document.querySelector("#result-membership");
const resultDescription = document.querySelector("#result-description");
const resultScore = document.querySelector("#score");
const resultIllustration = document.querySelector("#result-illustration");
const saveMessage = document.querySelector("#save-message");
const saveCard = document.querySelector("#save-card");
const shareCard = document.querySelector("#share-card");
const shareMessage = document.querySelector("#share-message");
const client = window.ClubApi?.client;

let questionIndex = 0;
let answers = [];
let attemptId;
let lastScore = null;
let memberName = "";
let guest = false;
let saving = false;
let cardPreparation;
progress.max = questions.length;
document.querySelector("#test-question-total").textContent = questions.length;

function accessText(data) {
  return data.adminOnly
    ? "아직 오픈 전입니다. 이벤트가 열리면 공지할게요."
    : "승인된 삼성조정클럽 회원 계정으로 로그인해 주세요.";
}

async function checkAccess() {
  try {
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      const { data, error } = await client.rpc("rowing_test_guest_open");
      if (error) throw error;
      showGuestActions(data === true);
      return;
    }
    const userId = sessionData.session.user.id;
    client.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== userId) location.reload();
    });
    const { data, error } = await client.rpc("rowing_test_history");
    if (error) throw error;
    if (!data.canOpen) {
      showGuestActions(!data.adminOnly);
      return;
    }
    lastScore = data.score;
    memberName = data.memberName;
    start.disabled = false;
    start.hidden = lastScore !== null;
    viewResult.hidden = lastScore === null;
    retake.hidden = lastScore === null;
    access.hidden = true;
    intro.hidden = false;
  } catch {
    accessMessage.textContent = "참여 권한과 응시 이력을 불러오지 못했습니다. 새로고침해 주세요.";
  }
}

function showGuestActions(open) {
  guestActions.hidden = false;
  guestEntry.disabled = !open;
  accessMessage.textContent = open
    ? "참여 방법을 선택해 주세요. 비회원 결과는 카드에서 확인할 수 있습니다."
    : "아직 오픈 전입니다. 이벤트가 열리면 공지할게요.";
}

function showGuestName() {
  access.hidden = true;
  result.hidden = true;
  guestNamePage.hidden = false;
  guestNameInput.focus();
}

function showQuestion() {
  const question = questions[questionIndex];
  progress.value = questionIndex + 1;
  questionCount.textContent = `${questionIndex + 1} / ${questions.length}`;
  questionTitle.textContent = question.title;
  choices.replaceChildren(...question.choices.map((text, index) => {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "answer";
    radio.checked = answers[questionIndex] === index;
    radio.addEventListener("change", () => {
      answers[questionIndex] = index;
      next.disabled = false;
    });
    label.append(radio, text);
    return label;
  }));
  previous.disabled = questionIndex === 0;
  next.disabled = answers[questionIndex] === undefined;
  next.textContent = questionIndex === questions.length - 1 ? "결과 보기" : "다음";
  questionTitle.focus();
}

function startTest() {
  questionIndex = 0;
  answers = [];
  if (!guest) attemptId = crypto.randomUUID();
  cardPreparation = null;
  clearResultPreview();
  saveMessage.hidden = true;
  intro.hidden = true;
  guestNamePage.hidden = true;
  result.hidden = true;
  quiz.hidden = false;
  showQuestion();
}

start.addEventListener("click", startTest);
viewResult.addEventListener("click", () => showResult(lastScore));
retake.addEventListener("click", startTest);
document.querySelector("#restart").addEventListener("click", () => guest ? showGuestName() : startTest());
document.querySelector("#member-login").addEventListener("click", () => {
  if (window.parent.ClubMembership) window.parent.ClubMembership.login();
  else window.top.location.href = new URL("../../#home", location.href).href;
});
guestEntry.addEventListener("click", showGuestName);
document.querySelector("#guest-back").addEventListener("click", () => {
  guestNamePage.hidden = true;
  access.hidden = false;
  guestEntry.focus();
});
guestNameInput.addEventListener("input", () => guestNameInput.setCustomValidity(""));
document.querySelector("#guest-name-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = guestNameInput.value.trim();
  if (!name) {
    guestNameInput.setCustomValidity("이름을 입력해 주세요.");
    guestNameInput.reportValidity();
    return;
  }
  guest = true;
  memberName = name;
  startTest();
});
previous.addEventListener("click", () => {
  questionIndex -= 1;
  showQuestion();
});

answerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving || answers[questionIndex] === undefined) return;

  if (questionIndex < questions.length - 1) {
    questionIndex += 1;
    showQuestion();
    return;
  }

  if (guest) {
    showResult(answers.reduce((total, answer) => total + answer, 0));
    return;
  }

  saving = true;
  previous.disabled = true;
  next.disabled = true;
  choices.querySelectorAll("input").forEach((radio) => { radio.disabled = true; });
  saveMessage.textContent = "결과 저장 중…";
  saveMessage.hidden = false;
  try {
    const { data, error } = await client.rpc("rowing_test_history", { p_attempt_id: attemptId, p_answers: answers });
    if (error) throw error;
    if (!data.canOpen) {
      saveMessage.textContent = accessText(data);
      return;
    }
    lastScore = data.score;
    memberName = data.memberName;
    showResult(lastScore);
  } catch {
    saveMessage.textContent = "결과를 저장하지 못했습니다. 다시 시도해 주세요.";
  } finally {
    saving = false;
    if (!quiz.hidden) {
      next.textContent = "저장 다시 시도";
      next.disabled = false;
    }
  }
});

function showResult(score) {
  const outcome = getResult(score);
  clearResultPreview();
  resultSummary.classList.remove("result-summary-accessible");
  resultTitle.textContent = `${memberName || "관리자"}님의 조정지수`;
  resultMembership.textContent = !guest && memberName ? "삼조클 회원" : "삼조클 비회원";
  document.querySelector("#result-rankings").hidden = guest;
  resultType.textContent = outcome.title;
  resultDescription.textContent = outcome.description;
  resultScore.textContent = outcome.score;
  resultIllustration.src = `./results/${outcome.illustration}.webp`;
  intro.hidden = true;
  quiz.hidden = true;
  result.hidden = false;
  resultTitle.focus({ preventScroll: true });
  prepareResultActions(outcome);
}

function clearResultPreview() {
  const url = resultPreview.getAttribute("src");
  if (url) URL.revokeObjectURL(url);
  resultPreview.removeAttribute("src");
  resultPreview.hidden = true;
}

async function prepareResultActions(outcome) {
  saveCard.disabled = true;
  shareCard.disabled = true;
  shareMessage.hidden = true;
  saveCard.onclick = null;
  shareCard.onclick = null;

  const readiness = resultIllustration.decode().then(
    () => resultIllustration,
    () => undefined,
  ).then(illustration => {
    if (cardPreparation !== readiness) return null;
    return renderIndexCard(outcome, illustration, resultTitle.textContent, resultMembership.textContent);
  }).catch(() => null);
  cardPreparation = readiness;
  const images = await readiness;
  if (cardPreparation !== readiness) return;

  const image = images?.downloadImage;
  saveCard.disabled = !image;
  const openSavePage = mode => {
    const link = resultSaveLink(outcome.score, memberName || "관리자", !guest && Boolean(memberName), mode);
    window.top.location.assign(link);
  };
  saveCard.onclick = image ? () => {
    if (inKakaoBrowser) openSavePage("save");
    else downloadCard(image);
  } : null;
  if (image) {
    resultPreview.width = images.width;
    resultPreview.height = images.height;
    resultPreview.src = URL.createObjectURL(image);
    resultPreview.hidden = false;
    resultSummary.classList.add("result-summary-accessible");
  } else {
    shareMessage.textContent = "이 브라우저에서 결과 이미지를 만들 수 없습니다.";
    shareMessage.hidden = false;
  }
  shareCard.disabled = false;
  shareCard.onclick = async () => {
    if (inKakaoBrowser && images?.shareImage && !navigator.canShare?.({ files: [images.shareImage] })) {
      openSavePage("share");
      return;
    }
    const message = await shareResult(outcome, outcome.title, images?.shareImage, null, {
      title: "일상 속 조정지수 | 삼성조정클럽",
      eventUrl: rowingIndexUrl,
      actionLabel: "내 조정지수 알아보기",
      scoreText: `${outcome.score} / 30점`,
    });
    if (cardPreparation !== readiness) return;
    shareMessage.textContent = message;
    shareMessage.hidden = !message;
  };
}

document.querySelectorAll("[data-copy-event-link]").forEach(button => bindEventLink(button, rowingIndexUrl));
bindRankings(client, accessText);
checkAccess();
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
