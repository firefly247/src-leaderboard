(() => {
  const events = [
    { title: '2026 연말 이벤트 조정 상식 퀴즈', rpc: 'rowing_quiz_visibility', label: '전체 회원 공개' },
    { title: '2026 연말 이벤트 일상 속 조정지수', rpc: 'rowing_test_visibility', label: '회원·비회원 공개' },
  ];

  async function visibility(rpc, adminOnly) {
    const args = adminOnly === undefined ? {} : { p_admin_only: adminOnly };
    const { data, error } = await window.ClubApi.client.rpc(rpc, args);
    if (error || !data?.admin || typeof data.adminOnly !== 'boolean') throw error ?? new Error();
    return data.adminOnly;
  }

  window.renderClubAdminEvents = (container, isCurrent) => {
    container.innerHTML = `
      <h2>이벤트</h2>
      <ul class="admin-event-list">${events.map(({ title, label }, index) => `
        <li>
          <h3 id="admin-event-title-${index}">${title}</h3>
          <div class="admin-event-setting">
            <button type="button" class="admin-event-switch" role="switch" aria-checked="false"
              aria-labelledby="admin-event-title-${index} admin-event-label-${index}" disabled>
              <span id="admin-event-label-${index}">${label}</span><span class="admin-event-track" aria-hidden="true"></span>
            </button>
            <p class="admin-event-status" role="status">불러오는 중…</p>
            <button class="secondary-button admin-event-retry" type="button" hidden>다시 불러오기</button>
          </div>
        </li>`).join('')}</ul>`;

    const rows = container.querySelectorAll('.admin-event-list > li');
    events.forEach(({ rpc, label }, index) => {
      const row = rows[index];
      const toggle = row.querySelector('[role="switch"]');
      const status = row.querySelector('[role="status"]');
      const retry = row.querySelector('.admin-event-retry');
      let adminOnly;

      async function load() {
        if (!isCurrent()) return;
        retry.hidden = true;
        toggle.hidden = true;
        toggle.disabled = true;
        status.textContent = '불러오는 중…';
        try {
          adminOnly = await visibility(rpc);
          if (!isCurrent()) return;
          showSetting();
          toggle.hidden = false;
          toggle.disabled = false;
        } catch {
          if (!isCurrent()) return;
          status.textContent = '공개 설정을 불러오지 못했습니다.';
          retry.hidden = false;
        }
      }

      function showSetting() {
        toggle.setAttribute('aria-checked', String(!adminOnly));
        status.textContent = adminOnly ? '관리자만' : label + ' 중';
      }

      toggle.addEventListener('click', async () => {
        if (!isCurrent() || toggle.disabled) return;
        toggle.disabled = true;
        status.textContent = '저장 중…';
        try {
          adminOnly = await visibility(rpc, !adminOnly);
          if (isCurrent()) showSetting();
        } catch {
          if (isCurrent()) {
            toggle.hidden = true;
            retry.hidden = false;
            status.textContent = '공개 설정을 확인하지 못했습니다. 다시 불러와 주세요.';
          }
        } finally {
          if (isCurrent() && !toggle.hidden) toggle.disabled = false;
        }
      });
      retry.addEventListener('click', load);
      load();
    });
  };
})();
