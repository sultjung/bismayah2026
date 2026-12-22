(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', {scope:'./'}).catch(console.warn);
  const byId = id => document.getElementById(id);
  const button = byId('installApp'), dialog = byId('installGuide');
  if (!button || !dialog) return;
  const banner = byId('installBanner'), action = byId('installBannerAction');
  const dismiss = byId('installDismiss'), bannerText = byId('installBannerText');
  const intro = byId('installGuideIntro'), steps = byId('installGuideSteps');
  const chrome = byId('installOpenChrome'), copy = byId('installCopy');
  const field = byId('installCopyField'), status = byId('installCopyStatus');
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const inApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua) || /; wv\)/i.test(ua);
  const kakao = /KAKAOTALK/i.test(ua);
  const display = matchMedia('(display-mode: standalone)');
  const standalone = () => display.matches || navigator.standalone === true;
  const home = new URL('./', location.href);
  const storageKey = 'bncp-install-dismissed-v2';
  let promptEvent = null, hiddenForSession = false, installed = false;
  try { hiddenForSession = Date.now() - Number(localStorage.getItem(storageKey) || 0) < 7 * 86400000; } catch {}
  const rememberDismiss = () => {
    hiddenForSession = true;
    try { localStorage.setItem(storageKey, String(Date.now())); } catch {}
  };
  const refresh = () => {
    const done = standalone() || installed;
    button.hidden = done;
    if (!banner) return;
    banner.hidden = done || !(ios || android) || hiddenForSession;
    action.textContent = promptEvent ? '앱 설치' : inApp ? '설치 방법' : '앱 설치';
    bannerText.textContent = inApp ? '외부 브라우저에서 홈 화면에 추가할 수 있어요.' : '홈 화면에서 바로 열고 뉴스 알림도 설정하세요.';
  };
  const showGuide = () => {
    const lines = [];
    intro.textContent = '한 번 추가하면 홈 화면의 아이콘으로 바로 열 수 있어요.';
    chrome.hidden = !(android && inApp);
    copy.hidden = !inApp;
    field.hidden = true;
    status.textContent = '';
    if (inApp) {
      lines.push(kakao
        ? '카카오톡 화면의 메뉴(⋮ 또는 …, 공유 메뉴)에서 다른 브라우저로 열기를 선택하세요.'
        : '현재 앱의 메뉴에서 외부 브라우저로 열기를 선택하세요.');
      lines.push(ios ? 'Safari로 열어 주세요. 메뉴에 없다면 링크를 복사해서 Safari 주소창에 붙여 넣으세요.' : 'Chrome으로 열어 주세요. 열리지 않으면 링크를 복사해서 Chrome을 이용하세요.');
    }
    if (ios) {
      lines.push('Safari의 공유 버튼을 누르세요.', '홈 화면에 추가를 선택하세요. 보이지 않으면 동작 편집에서 찾으세요.', '웹 앱으로 열기 옵션이 보이면 켜고, 추가를 누르세요.');
    } else if (android) {
      lines.push('Chrome 오른쪽 위 메뉴(⋮)를 누르세요.', '앱 설치 또는 홈 화면에 추가를 선택하고 설치를 확인하세요.');
    } else {
      lines.push('Chrome 또는 Edge 주소창의 설치 아이콘이나 브라우저 메뉴에서 앱 설치를 선택하세요.');
    }
    steps.replaceChildren(...lines.map(line => { const li = document.createElement('li'); li.textContent = line; return li; }));
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
    else if (!dialog.open) dialog.setAttribute('open', '');
  };
  if (chrome) {
    const target = home.host + home.pathname;
    chrome.href = 'intent://' + target + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(home.href) + ';end';
  }
  if (copy) copy.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard) throw Error('clipboard unavailable');
      await navigator.clipboard.writeText(home.href);
      status.textContent = '링크를 복사했습니다. 브라우저 주소창에 붙여 넣으세요.';
    } catch {
      field.hidden = false; field.value = home.href; field.focus(); field.select(); field.setSelectionRange(0, field.value.length);
      status.textContent = '주소를 길게 눌러 복사해 주세요.';
    }
  });
  const install = async () => {
    if (standalone() || installed) return;
    if (!promptEvent) { showGuide(); return; }
    const event = promptEvent; promptEvent = null;
    try {
      await event.prompt();
      const result = await event.userChoice;
      if (result.outcome === 'accepted') { hiddenForSession = true; }
    } catch { showGuide(); }
    refresh();
  };
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); promptEvent = event; refresh();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null; installed = true; refresh();
    if (dialog.open && typeof dialog.close === 'function') dialog.close();
  });
  button.addEventListener('click', install);
  if (action) action.addEventListener('click', install);
  if (dismiss) dismiss.addEventListener('click', () => { rememberDismiss(); refresh(); });
  if (display.addEventListener) display.addEventListener('change', refresh);
  else if (display.addListener) display.addListener(refresh);
  refresh();
})();