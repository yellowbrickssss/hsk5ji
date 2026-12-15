'use strict';
// 홈 화면 앱용 서비스 워커: 인터넷이 없어도 앱이 열리게 화면 파일을 저장해 둡니다.
// 항상 네트워크를 먼저 시도하므로 새로 배포한 내용이 바로 반영되고, 실패할 때만 저장본을 씁니다.
const CACHE_PREFIX = `zh-notepad:${encodeURIComponent(self.registration.scope)}:`;
const CACHE = CACHE_PREFIX + 'zh-notepad-v159'; // 앱을 고치면 version.js의 APP_VERSION과 함께 올림
const SHELL = ['./', './index.html', './home.js', './stats.js', './hsk30.js', './note.html', './version.js', './config.js', './js/words.js', './js/core.js', './js/sync.js', './js/files.js', './js/tts.js', './js/views.js', './js/review.js', './js/ai.js', './js/render.js', './js/settings.js', './js/events.js',
  './js/start.js', './style.css', './manifest.webmanifest', './icon-192.png', './favicon.ico', './favicon-32.png', './guide.html'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net']; // 구글 글꼴 · SUIT

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 글꼴: 저장본을 먼저 쓰고 뒤에서 새로 받아 둠
  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      const fresh = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || fresh;
    }));
    return;
  }
  // 동기화 API·공유 링크(/s/코드)는 저장하지 않음
  if (url.origin !== location.origin || url.pathname.endsWith('.php') || /\/s\/[a-z0-9]{7}\/?$/.test(url.pathname)) return;

  // 스크립트·스타일은 cache: 'no-cache' → 브라우저 HTTP 캐시의 옛 파일 대신 서버에 꼭 확인 (호스팅이 캐시 헤더를 길게 줘도)
  // (페이지 이동 요청은 옵션을 붙여 새로 만들 수 없어 그대로 보냄)
  e.respondWith(
    fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' }))
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && await cache.match('./index.html')) || Response.error();
      })
  );
});
