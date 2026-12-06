(() => {
  const eventCard = document.querySelector('#clubQuizEvent');
  const button = document.querySelector('#clubQuizOpen');
  const notice = document.querySelector('#clubQuizNotice');
  let canPreview = false;

  document.addEventListener('club-auth-changed', ({detail}) => {
    eventCard.hidden = !detail.signedIn;
    canPreview = detail.member?.role === 'admin';
    notice.hidden = true;
  });

  button.addEventListener('click', () => {
    if (canPreview) {
      location.assign(new URL('static/rowing-quiz/', location.href));
      return;
    }
    notice.textContent = '아직 오픈 전입니다. 이벤트가 열리면 공지할게요.';
    notice.hidden = false;
  });
})();
