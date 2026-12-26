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
const saveMessage = document.querySelector("#save-message");
const client = window.ClubApi?.client;

let questionIndex = 0;
let answers = [];
let attemptId;
let lastScore = null;
let saving = false;
progress.max = questions.length;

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
      accessMessage.textContent = "클럽 홈페이지에서 회원 로그인 후 참여해 주세요.";
      return;
    }
    const userId = sessionData.session.user.id;
    client.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== userId) location.reload();
    });
    const { data, error } = await client.rpc("rowing_test_history");
    if (error) throw error;
    if (!data.canOpen) {
      accessMessage.textContent = accessText(data);
      return;
    }
    lastScore = data.score;
    start.disabled = false;
    start.hidden = lastScore !== null;
    completedActions.hidden = lastScore === null;
    access.hidden = true;
    intro.hidden = false;
  } catch {
    accessMessage.textContent = "참여 권한과 응시 이력을 불러오지 못했습니다. 새로고침해 주세요.";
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
  attemptId = crypto.randomUUID();
  saveMessage.hidden = true;
  intro.hidden = true;
  result.hidden = true;
  quiz.hidden = false;
  showQuestion();
}

start.addEventListener("click", startTest);
document.querySelector("#view-result").addEventListener("click", () => showResult(lastScore));
document.querySelector("#retake").addEventListener("click", startTest);
document.querySelector("#restart").addEventListener("click", startTest);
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
