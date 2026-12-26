import { getResult, questions } from "./questions.mjs?v=4";

const intro = document.querySelector("#intro");
const access = document.querySelector("#access");
const accessMessage = document.querySelector("#access-message");
const quiz = document.querySelector("#quiz");
const result = document.querySelector("#result");
const start = document.querySelector("#start");
const completedActions = document.querySelector("#completed-actions");
const questionCount = document.querySelector("#question-count");
const progress = document.querySelector("#progress");
const questionTitle = document.querySelector("#question");
const answerForm = document.querySelector("#answer-form");
const choices = document.querySelector("#choices");
const previous = document.querySelector("#previous");
const next = document.querySelector("#next");
const resultTitle = document.querySelector("#result-title");
const resultDescription = document.querySelector("#result-description");
const resultScore = document.querySelector("#score");
const resultIllustration = document.querySelector("#result-illustration");
const scoreStorageKey = "samsung-rowing-test:last-score";

let questionIndex = 0;
let answers = [];
let lastScore = readLastScore();
progress.max = questions.length;

async function checkAccess() {
  try {
    const client = window.ClubApi.client;
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      accessMessage.textContent = "클럽 홈페이지에서 회원 로그인 후 참여해 주세요.";
      return;
    }
    const { data, error } = await client.rpc("rowing_test_visibility");
    if (error) throw error;
    if (!data.canOpen) {
      accessMessage.textContent = data.adminOnly
        ? "아직 오픈 전입니다. 이벤트가 열리면 공지할게요."
        : "승인된 삼성조정클럽 회원 계정으로 로그인해 주세요.";
      return;
    }
    access.hidden = true;
    intro.hidden = false;
  } catch {
    accessMessage.textContent = "공개 상태를 확인하지 못했습니다. 새로고침해 주세요.";
  }
}

function readLastScore() {
  try {
    const savedScore = localStorage.getItem(scoreStorageKey);
    if (savedScore === null) return null;
    const score = Number(savedScore);
    return Number.isInteger(score) && score >= 0 && score <= questions.length * 3 ? score : null;
  } catch {
    return null;
  }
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
  intro.hidden = true;
  result.hidden = true;
  quiz.hidden = false;
  showQuestion();
}

start.addEventListener("click", startTest);
start.disabled = false;
start.hidden = lastScore !== null;
completedActions.hidden = lastScore === null;
document.querySelector("#view-result").addEventListener("click", () => showResult(lastScore));
document.querySelector("#retake").addEventListener("click", startTest);
document.querySelector("#restart").addEventListener("click", startTest);
previous.addEventListener("click", () => {
  questionIndex -= 1;
  showQuestion();
});

answerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (answers[questionIndex] === undefined) return;

  if (questionIndex < questions.length - 1) {
    questionIndex += 1;
    showQuestion();
    return;
  }

  lastScore = answers.reduce((total, choiceIndex) => total + choiceIndex, 0);
  try {
    localStorage.setItem(scoreStorageKey, String(lastScore));
  } catch {
    // The result can still be displayed when browser storage is unavailable.
  }
  showResult(lastScore);
});

function showResult(score) {
  const outcome = getResult(score);
  resultTitle.textContent = outcome.title;
  resultDescription.textContent = outcome.description;
  resultScore.textContent = outcome.score;
  resultIllustration.src = `./results/${outcome.illustration}.webp`;
  intro.hidden = true;
  quiz.hidden = true;
  result.hidden = false;
  resultTitle.focus();
}

checkAccess();
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
