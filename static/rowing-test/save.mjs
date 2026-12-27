import { getResult } from "./questions.mjs?v=7";
import { renderIndexCard } from "./result-card.mjs?v=6";
import { inKakaoBrowser } from "./result-save-link.mjs?v=1";
import { downloadCard, rowingIndexUrl, shareResult } from "../rowing-quiz/share.mjs?v=20261217-05";

const status = document.querySelector("#export-status");
const state = new URLSearchParams(location.hash.slice(1));
const score = state.get("score");
const name = state.get("name")?.trim();
const membership = state.get("member") === "1" ? "삼조클 회원" : "삼조클 비회원";

async function showExport() {
  if (!name || name.length > 80 || !/^(?:[0-9]|[12][0-9]|30)$/.test(score ?? "")) {
    status.textContent = "결과 주소를 확인해 주세요. 테스트의 결과 화면에서 다시 열 수 있습니다.";
    return;
  }
  if (inKakaoBrowser) {
    status.textContent = "카카오톡 메뉴(⋯)에서 ‘다른 브라우저로 열기’를 선택해 이미지를 저장하거나 공유해 주세요.";
    document.querySelector("#external-browser-help").hidden = false;
    document.querySelector("#copy-result-url").onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        status.textContent = "주소를 복사했습니다. Chrome, 삼성 인터넷 또는 Safari의 주소창에 붙여넣으세요.";
      } catch {
        const address = document.querySelector("#result-url");
        address.value = location.href;
        address.hidden = false;
        address.select();
      }
    };
    return;
  }

  const outcome = getResult(Number(score));
  const artwork = new Image();
  artwork.src = `./results/${outcome.illustration}.webp`;
  const illustration = await artwork.decode().then(() => artwork, () => undefined);
  const images = await renderIndexCard(outcome, illustration, `${name}님의 조정지수`, membership);
  if (!images?.downloadImage) throw new Error();

  const preview = document.querySelector("#result-preview");
  preview.width = images.width;
  preview.height = images.height;
  preview.alt = `${name}님의 조정지수 ${score}점, ${outcome.title}, ${membership}`;
  preview.src = URL.createObjectURL(images.downloadImage);
  preview.hidden = false;
  status.textContent = state.get("mode") === "share" ? "공유하기를 누르면 여백이 있는 결과 이미지를 보낼 수 있습니다." : "";
  document.querySelector("#export-actions").hidden = false;
  document.querySelector("#export-download").onclick = () => downloadCard(images.downloadImage);
  document.querySelector("#export-share").onclick = async () => {
    status.textContent = await shareResult(outcome, outcome.title, images.shareImage, null, {
      title: "일상 속 조정지수 | 삼성조정클럽",
      eventUrl: rowingIndexUrl,
      actionLabel: "내 조정지수 알아보기",
      scoreText: `${score} / 30점`,
    });
  };
}

showExport().catch(() => {
  status.textContent = "이미지를 준비하지 못했습니다. 새로고침해 주세요.";
});
