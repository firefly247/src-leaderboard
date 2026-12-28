(() => {
  'use strict';
  const version=document.querySelector('meta[name="club-site-version"]')?.content;
  if(!/^[a-f0-9]{40}$/.test(version))return;
  const notice=document.getElementById('siteUpdate');
  const link=document.getElementById('siteUpdateLink');
  let lastCheck=-Infinity;

  async function checkUpdate(){
    const now=Date.now();
    if(document.hidden||now-lastCheck<60_000)return;
    lastCheck=now;
    try{
      const url=new URL('site-version.json',location.href);
      url.searchParams.set('check',Math.floor(now/60_000));
      const response=await fetch(url,{cache:'no-store'});
      if(!response.ok)return;
      const {version:latest}=await response.json();
      if(!/^[a-f0-9]{40}$/.test(latest)||latest===version)return;
      const page=new URL(location.href);
      page.searchParams.set('v',latest);
      link.href=page.href;
      notice.hidden=false;
    }catch{
      // Retry when the user returns to the page after a failed network request.
    }
  }

  window.addEventListener('pageshow',checkUpdate);
  window.addEventListener('focus',checkUpdate);
  document.addEventListener('visibilitychange',checkUpdate);
  checkUpdate();
})();
