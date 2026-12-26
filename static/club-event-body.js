(() => {
  const event = document.documentElement.dataset.clubEvent;
  if (window.frameElement?.id === 'clubEventFrame') {
    document.documentElement.classList.add('club-event-embedded');
    return;
  }

  const params = new URLSearchParams(location.search);
  // The legacy quiz URL also receives OAuth callbacks and serves the local preview.
  if (window.top !== window || window.ROWING_QUIZ_PREVIEW || params.has('code') || params.has('error')) return;
  location.replace(new URL('../../#' + event, location.href));
})();
