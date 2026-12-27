const quizTitle = '2026 삼성조정클럽 조정 상식 퀴즈';
const site = 'https://firefly247.github.io/src-leaderboard/';
export const quizUrl = new URL('static/rowing-quiz/?share=2026', site).href;
export const rowingIndexUrl = new URL('static/rowing-test/?share=2026', site).href;
let kakaoLoading;

export function prepareKakao(key) {
  if (!key) return Promise.resolve(null);
  if (!kakaoLoading) {
    kakaoLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';
      script.integrity = 'sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj';
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        try {
          if (!window.Kakao.isInitialized()) window.Kakao.init(key);
          resolve(window.Kakao);
        } catch (error) {
          reject(error);
        }
      };
      script.onerror = reject;
      document.head.append(script);
    }).catch(() => null);
  }
  return kakaoLoading;
}

export function resultCard(result, grade) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = '#09253b';
  ctx.fillRect(0, 0, 1000, 900);
  ctx.fillStyle = '#bce8ef';
  ctx.fillRect(72, 69, 856, 8);
  ctx.fillStyle = '#f8f6ef';
  ctx.fillRect(72, 130, 856, 643);
  ctx.font = 'bold 27px system-ui, sans-serif';
  ctx.fillText('SAMSUNG ROWING CLUB / YEAR END 2026', 72, 835, 856);
  ctx.fillStyle = '#09253b';
  ctx.font = 'bold 41px system-ui, sans-serif';
  ctx.fillText('2026 조정 상식 퀴즈', 120, 215, 760);
  ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.fillText('나의 조정력', 120, 290, 760);
  ctx.fillStyle = '#1428a0';
  ctx.font = 'bold 138px system-ui, sans-serif';
  ctx.fillText(String(result.score), 108, 471);
  const scoreWidth = ctx.measureText(String(result.score)).width;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('점', 124 + scoreWidth, 471);
  ctx.fillStyle = '#09253b';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText(grade, 120, 590, 760);
  ctx.font = '32px system-ui, sans-serif';
  ctx.fillText(`총 응답 ${(result.totalMs / 1000).toFixed(3)}초`, 120, 669, 760);
  return canvasCardFile(canvas, 'samsung-rowing-quiz-2026.png');
}

export function canvasCardFile(canvas, fileName) {
  return new Promise(resolve => canvas.toBlob(blob => {
    resolve(blob ? new File([blob], fileName, {type: 'image/png'}) : null);
  }, 'image/png'));
}

export function downloadCard(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function bindEventLink(button, url) {
  const message = button.nextElementSibling;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      message.textContent = '이벤트 링크를 복사했습니다. 카카오톡에 붙여넣으세요.';
    } catch {
      message.textContent = url;
    }
  });
}

export async function shareResult(result, grade, file, kakao, {
  title = quizTitle,
  eventUrl = quizUrl,
  actionLabel = '조정 상식 퀴즈 도전하기',
  scoreText = `${result.score}점`,
} = {}) {
  const text = `${scoreText} · ${grade}`;
  if (kakao) {
    try {
      const link = {mobileWebUrl: eventUrl, webUrl: eventUrl};
      kakao.Share.sendDefault({
        objectType: 'feed',
        content: {title, description: text,
          imageUrl: new URL('share-preview-2026.jpg', eventUrl).href, link},
        buttons: [{title: actionLabel, link}],
      });
      return '카카오톡 공유 창을 열었습니다.';
    } catch {
      // The native sheet and clipboard are also available when the SDK cannot open.
    }
  }
  if (navigator.share) {
    const data = {title, text, url: eventUrl};
    if (file && navigator.canShare?.({...data, files: [file]})) data.files = [file];
    try {
      await navigator.share(data);
      return '공유를 완료했습니다.';
    } catch (error) {
      if (error.name === 'AbortError') return '';
    }
  }
  const content = `${title} · ${text}\n${eventUrl}`;
  try {
    await navigator.clipboard.writeText(content);
    return '결과와 링크를 복사했습니다. 카카오톡에 붙여 넣을 수 있습니다.';
  } catch {
    return content;
  }
}
