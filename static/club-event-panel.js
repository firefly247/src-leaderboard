(() => {
  const panel = document.querySelector('[data-panel="club-event"]');
  const events = {
    'rowing-quiz': { title: '조정력 고사', src: 'static/rowing-quiz/?entry=1&v=20261217-13' },
    'rowing-test': { title: '조정력 테스트', src: 'static/rowing-test/?v=6' },
  };
  let current;
  let observer;

  window.ClubEventPanel = {
    show(event) {
      if (event === current) return;
      current = event;
      observer?.disconnect();
      panel.replaceChildren();
      if (!event) return;

      const { title, src } = events[event];
      const frame = document.createElement('iframe');
      frame.id = 'clubEventFrame';
      frame.title = title;
      frame.allow = 'web-share; clipboard-write';
      frame.addEventListener('load', () => {
        if (!frame.isConnected) return;
        observer?.disconnect();
        const body = frame.contentDocument?.body;
        if (!body) return;
        const resize = () => {
          frame.style.height = Math.ceil(body.getBoundingClientRect().height) + 'px';
        };
        observer = new ResizeObserver(resize);
        observer.observe(body);
        resize();
      });
      frame.src = src;
      panel.append(frame);
      window.scrollTo(0, 0);
    },
  };

  if (location.hash === '#rowing-quiz' || location.hash === '#rowing-test') syncClubRoute();
})();
