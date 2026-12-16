'use strict';
// 홈 화면 앱용 서비스 워커: 인터넷이 없어도 앱이 열리게 화면 파일을 저장해 둡니다.
// 한 버전의 화면 파일을 모두 받은 뒤 교체하고, 실행할 때는 그 저장본을 바로 씁니다.
const CACHE_PREFIX = `zh-notepad:${encodeURIComponent(self.registration.scope)}:`;
// version.js도 읽어 캐시 이름에 넣음: 배포 때마다 바뀌는 APP_UPDATED 덕분에 아래 번호를 빼먹어도 기기가 새 파일을 받음
importScripts('./version.js');
const CACHE = `${CACHE_PREFIX}zh-notepad-v164:${APP_VERSION} ${APP_UPDATED}`; // 앱을 고치면 version.js의 APP_VERSION과 함께 올림
const SHELL = ['./', './index.html', './home.js', './stats.js', './hsk30.js', './note.html', './version.js', './config.js', './js/words.js', './js/core.js', './js/sync.js', './js/files.js', './js/tts.js', './js/views.js', './js/review.js', './js/ai.js', './js/render.js', './js/settings.js', './js/events.js',
  './js/start.js', './style.css', './manifest.webmanifest', './icon-192.png', './icon-512.png', './favicon.ico', './favicon-32.png', './guide.html', './my-site.html', './lame.min.js',
  './img/ai/write.webp', './img/ai/solve.webp', './img/ai/read.webp', './img/ai/photo.webp', './img/ai/gen.webp', './img/ai/free.webp']; // 홈 「AI로 할 수 있는 것」 예시 화면
const shellUrls = new Set(SHELL.map((u) => new URL(u, self.registration.scope).href));
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net']; // 구글 글꼴 · SUIT

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) =>
    new Request(new URL(u, self.registration.scope), { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // 지난 버전 캐시 + 주소를 넣기 전 이름(zh-notepad-v번호)으로 만든 예전 캐시
      .then((keys) => Promise.all(keys.filter((k) => (k.startsWith(CACHE_PREFIX) && k !== CACHE) || /^zh-notepad-v\d+$/.test(k)).map((k) => caches.delete(k))))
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
  url.search = '';
  if (!shellUrls.has(url.href)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(url.href)) || fetch(req)));
});
