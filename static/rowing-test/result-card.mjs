import { canvasCardFile } from "../rowing-quiz/share.mjs?v=20261217-04";

const fontFamily = 'system-ui, "Malgun Gothic", sans-serif';

export function renderIndexCard(outcome, illustration, heading) {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 1000;
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, 30);
  ctx.clip();

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#09253b";
  ctx.fillRect(0, 0, width, 455);

  const center = width / 2;
  ctx.textAlign = "center";
  ctx.fillStyle = "#bce8ef";
  ctx.font = `bold 32px ${fontFamily}`;
  ctx.fillText("일상 속 조정지수", center, 76, 680);
  ctx.fillStyle = "#fff";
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
  ctx.fillStyle = "#fff";
  ctx.font = `bold 49px ${fontFamily}`;
  ctx.fillText(outcome.title, center, 397, 680);

  if (illustration) ctx.drawImage(illustration, center - 180, 480, 360, 360);
  ctx.fillStyle = "#09253b";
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
  return canvasCardFile(canvas, "samsung-rowing-index-2026.png");
}
