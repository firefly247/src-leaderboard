(() => {
  const eventCard = document.querySelector('#clubQuizEvent');
  const button = document.querySelector('#clubQuizOpen');
  const notice = document.querySelector('#clubQuizNotice');
  const settings = document.querySelector('#clubQuizVisibility');
  const visibilityStatus = document.querySelector('#clubQuizVisibilityStatus');
  const toggle = document.querySelector('#clubQuizVisibilityToggle');
  let isAdmin = false;
  let adminOnly = true;
  let session = 0;

  async function visibility(adminOnly) {
    const {data, error} = await window.ClubApi.client.rpc('rowing_quiz_visibility',
      adminOnly === undefined ? {} : {p_admin_only: adminOnly});
    if (error) throw error;
    return data;
  }

  function showSettings(data) {
    settings.hidden = !data.admin;
    adminOnly = data.adminOnly;
    visibilityStatus.textContent = adminOnly ? '현재 관리자만 보기' : '현재 전체 회원 공개';
    toggle.textContent = adminOnly ? '전체 회원에게 공개' : '관리자만 보기';
  }

  document.addEventListener('club-auth-changed', async ({detail}) => {
    const current = ++session;
    eventCard.hidden = !detail.signedIn;
    isAdmin = detail.member?.role === 'admin';
    notice.hidden = true;
    settings.hidden = true;
    button.disabled = false;
    toggle.disabled = false;
    if (!isAdmin) return;
    try {
      const data = await visibility();
      if (current === session) showSettings(data);
    } catch {
      if (current === session) {
        notice.textContent = '공개 설정을 불러오지 못했습니다.';
        notice.hidden = false;
      }
    }
  });

  button.addEventListener('click', async () => {
    const current = session;
    if (isAdmin) {
      location.assign(new URL('static/rowing-quiz/?entry=1', location.href));
      return;
    }
    button.disabled = true;
    try {
      const data = await visibility();
      if (current !== session) return;
      if (data.canOpen) location.assign(new URL('static/rowing-quiz/?entry=1', location.href));
      else {
        notice.textContent = data.adminOnly ? '아직 오픈 전입니다. 이벤트가 열리면 공지할게요.'
          : '승인된 삼성조정클럽 회원 계정으로 로그인해 주세요.';
        notice.hidden = false;
      }
    } catch (error) {
      if (current !== session) return;
      notice.textContent = error?.code === 'PGRST202' ? '아직 오픈 전입니다. 이벤트가 열리면 공지할게요.'
        : '조정력 고사 공개 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
      notice.hidden = false;
    } finally {
      if (current === session) button.disabled = false;
    }
  });

  toggle.addEventListener('click', async () => {
    if (!isAdmin || toggle.disabled) return;
    const current = session;
    toggle.disabled = true;
    notice.hidden = true;
    try {
      const data = await visibility(!adminOnly);
      if (current === session) showSettings(data);
    } catch {
      if (current === session) {
        notice.textContent = '공개 설정을 변경하지 못했습니다. 다시 시도해 주세요.';
        notice.hidden = false;
      }
    } finally {
      if (current === session) toggle.disabled = false;
    }
  });
})();
