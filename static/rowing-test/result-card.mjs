import { canvasCardFile } from "../rowing-quiz/share.mjs?v=20261217-04";

const fontFamily = 'system-ui, "Malgun Gothic", sans-serif';
const imageWidth = 1080;
const defaultScreenHeight = 2340;
const navy = "#09253b";
const white = "#fff";

function getImageHeight() {
  const isPhone = navigator.userAgentData?.mobile || /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent);
  const { width, height } = window.screen;
  const ratio = Math.max(width, height) / Math.min(width, height);
  return isPhone && ratio >= 1.5 && ratio <= 3
    ? Math.round(imageWidth * ratio)
    : defaultScreenHeight;
}

export async function renderIndexCard(outcome, illustration, heading, membership) {
  const canvas = document.createElement("canvas");
  canvas.width = imageWidth;
  canvas.height = getImageHeight();
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const scale = canvas.width / 800;
  const contentTop = (canvas.height - 1000 * scale) / 2;
  ctx.fillStyle = white;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, canvas.width, Math.round(contentTop + 455 * scale));
  ctx.save();
  ctx.translate(0, contentTop);
  ctx.scale(scale, scale);

  const center = 400;
  ctx.textAlign = "center";
  ctx.fillStyle = "#bce8ef";
  ctx.font = `bold 32px ${fontFamily}`;
  ctx.fillText("일상 속 조정지수", center, 76, 680);
  ctx.fillStyle = white;
  ctx.font = `bold 52px ${fontFamily}`;
  ctx.fillText(heading, center, 151, 680);

  ctx.fillStyle = "#bce8ef";
  ctx.textAlign = "left";
  ctx.font = `900 148px ${fontFamily}`;
  const score = String(outcome.score);
  const scoreWidth = ctx.measureText(score).width;
  const unit = "/ 30점";
  ctx.font = `bold 45px ${fontFamily}`;
  const scoreStart = center - (scoreWidth + 24 + ctx.measureText(unit).width) / 2;
  ctx.fillText(unit, scoreStart + scoreWidth + 24, 308);
  ctx.font = `900 148px ${fontFamily}`;
  ctx.fillText(score, scoreStart, 308);

  ctx.textAlign = "center";
  ctx.fillStyle = white;
  ctx.font = `bold 49px ${fontFamily}`;
  ctx.fillText(outcome.title, center, 397, 680);
  ctx.fillStyle = "#bce8ef";
  ctx.font = `bold 27px ${fontFamily}`;
  ctx.fillText(membership, center, 435, 680);

  if (illustration) ctx.drawImage(illustration, center - 180, 480, 360, 360);
  ctx.fillStyle = navy;
  ctx.font = `32px ${fontFamily}`;
  const descriptionWidth = 650;
  const descriptionLines = outcome.description.split("\n").flatMap(paragraph => {
    const lines = [""];
    for (const word of paragraph.split(" ")) {
      const index = lines.length - 1;
      const line = lines[index] ? lines[index] + " " + word : word;
      if (lines[index] && ctx.measureText(line).width > descriptionWidth) lines.push(word);
      else lines[index] = line;
    }
    return lines;
  });
  const descriptionY = illustration ? 909 : 727;
  descriptionLines.forEach((line, index) => {
    ctx.fillText(line, center, descriptionY + 43 * (index - (descriptionLines.length - 1) / 2), descriptionWidth);
  });
  ctx.restore();

  const padded = document.createElement("canvas");
  const padding = Math.round(canvas.width * 0.08);
  padded.width = canvas.width;
  padded.height = canvas.height + padding * 2;
  const shareCtx = padded.getContext("2d");
  if (shareCtx) {
    shareCtx.fillStyle = navy;
    shareCtx.fillRect(0, 0, padded.width, padding);
    shareCtx.drawImage(canvas, 0, padding);
    shareCtx.fillStyle = white;
    shareCtx.fillRect(0, canvas.height + padding, padded.width, padding);
  }

  const [downloadImage, shareImage] = await Promise.all([
    canvasCardFile(canvas, "samsung-rowing-index-2026.png"),
    shareCtx ? canvasCardFile(padded, "samsung-rowing-index-2026-share.png") : null,
  ]);
  return { downloadImage, shareImage, width: canvas.width, height: canvas.height };
}
