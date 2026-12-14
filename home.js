'use strict';
/* =========================================================
   홈(시작 화면) — index.html
   이 기기에 저장된 기록(app.js가 쓴 localStorage)을 읽어서 요약만 보여 줍니다.
   기록을 고치거나 동기화하지는 않습니다. 학습지는 note.html에서 열립니다.
   ========================================================= */
(() => {
  const KEY = CONFIG.storageKey;
  const $ = (s) => document.querySelector(s);
  const has = (v) => String(v ?? '').trim() !== '';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장소 사용 불가 */ } };
  // 공용 PC(「이 기기 기억하기」 끔)에서 브라우저를 닫았다 다시 열었으면 남은 기록을 지웁니다 (app.js wipeDevice와 같은 목록).
  if (get(KEY + '.temp') === '1' && !document.cookie.split('; ').some((c) => c.startsWith(KEY.replace(/\W/g, '_') + '_key='))) {
    for (const k of ['', '.key', '.keyAt', '.settings', '.marksMigrated', '.backup']) { try { localStorage.removeItem(KEY + k); } catch (e) { /* 저장소 사용 불가 */ } }
  }
  const json = (k, fb) => { try { const v = JSON.parse(get(k) || 'null'); return v && typeof v === 'object' ? v : fb; } catch (e) { return fb; } };
  const list = (v) => (Array.isArray(v) ? v : []);
  const dot = (d) => String(d || '').replace(/-/g, '.');
  const DAY = 86400000;
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  /* ---------- 디데이 (설정에서 바꾼 값이 있으면 그것, 없으면 config.js) ---------- */
  const settings = json(KEY + '.settings', {});
  const ddays = Array.isArray(settings.ddays) ? settings.ddays : CONFIG.ddays;
  const t0 = new Date(today() + 'T00:00:00');
  $('#dday').innerHTML = ddays
    .filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date || ''))
    .map((d) => {
      const diff = Math.round((new Date(d.date + 'T00:00:00') - t0) / DAY);
      const tag = diff > 0 ? `D-${diff}` : diff === 0 ? 'D-DAY' : `D+${-diff}`;
      return `<div class="dd${diff < 0 ? ' past' : ''}"><span class="dd-l">${esc(d.label)}</span><span class="dd-n">${tag}</span><time class="dd-d" datetime="${d.date}">${dot(d.date)}</time></div>`;
    })
    .join('');

  /* ---------- 지금 학습지 요약 ---------- */
  const data = json(KEY, {});
  const lesson = data.lesson && typeof data.lesson === 'object' ? data.lesson : {};
  const library = list(data.library);
  const meta = lesson.meta || {};
  const count = (arr, f) => list(arr).filter((x) => x && has(x[f])).length;
  const words = count(lesson.words, 'hanzi');
  const filled = words || count(lesson.listening, 'question') || count(lesson.sentences, 'zh') || count(lesson.writing, 'prompt') || has(lesson.reading?.passage) || list(lesson.readingMore).some((P) => has(P?.passage)) || has(lesson.memo);
  const review = data.review && data.review.session ? data.review : null;
  const isNew = !filled && !library.length && !review;

  if (review) {
    const r = review.session;
    $('#enterLabel').textContent = r.vocab ? '단어 학습지' : r.collect ? '모아 복습' : '복습 중';
    $('#enterTitle').textContent = '이어서 하기';
    $('#enterMeta').textContent = [r.title, dot(r.date)].filter(has).join(' · ') || '하던 곳에서 계속합니다';
  } else if (filled) {
    const old = has(meta.date) && meta.date < today();
    $('#enterLabel').textContent = old ? `${dot(meta.date)} 학습지` : '오늘 학습지';
    $('#enterTitle').textContent = has(meta.title) ? meta.title : '학습지 열기';
    const left = list(lesson.review).length;
    $('#enterMeta').textContent = [words ? `단어 ${words}개` : '', left ? `지난 회차 단어 ${left}개` : '', library.length ? `보관 ${library.length}개` : ''].filter(Boolean).join(' · ') || '이어서 적기';
  } else {
    // 새 학습지: 아직 적은 건 없어도 지난 회차에서 넘어온 단어가 있을 수 있음
    const carried = count(lesson.review, 'hanzi');
    $('#enterLabel').textContent = carried ? '새 학습지' : '오늘 학습지';
    $('#enterTitle').textContent = isNew ? '첫 학습지 시작하기' : '학습지 열기';
    $('#enterMeta').textContent = carried
      ? [`지난 회차 단어 ${carried}개`, library.length ? `보관 ${library.length}개` : ''].filter(Boolean).join(' · ')
      : library.length ? `빈 학습지 · 보관 ${library.length}개` : '단어 · 듣기 · 독해 · 쓰기를 한 장에';
  }

  /* ---------- 쌓인 양: 단어 · 문장 · 학습지 ---------- */
  // 단어 = 학습지에 적은 단어 (같은 단어는 하나). 문장 = 학습지마다 적은 문장 합계. 학습지 = 보관함 (단어 학습지 빼고).
  // 외움은 통계 창에서만 보여 줍니다.
  // 서버 사이트: 서버 기록(api.php ?stats)으로만 셉니다. 기기에 남은 사본은 그 기기에서 학습지를 마지막으로 연 때에
  //   멈춰 있어서, 사본으로 세면 기기마다 수가 달라집니다. 서버에 닿지 않으면 세지 않습니다.
  // 서버 없이 쓰는 사이트: 이 기기 기록이 원본이므로 그것으로 셉니다.
  let onServer = get(KEY + '.server') === '1';
  let myWords = null; // 내 단어: 한자 → 외움 (통계 창에 넘김). 아직 못 셌으면 null
  // 단어 = 단어 + 지난 회차 단어 (모아 복습·api.php archiveMeta와 같은 기준)
  const wordsOf = (L) => [...list(L?.words), ...list(L?.review)];
  const hzOf = (L) => wordsOf(L).map((w) => String(w?.hanzi ?? '').trim()).filter(Boolean);

  // sheets: [{hz, sents}] · known(한자) → 외움
  function tally(sheets, sheetN, known) {
    const hz = new Set(sheets.flatMap((x) => x.hz));
    myWords = new Map([...hz].map((h) => [h, known(h)]));
    const parts = [['단어', hz.size], ['문장', sheets.reduce((n, x) => n + x.sents, 0)], ['학습지', sheetN]].filter(([, n]) => n > 0);
    $('#stats').innerHTML = parts.map(([l, n]) => `${l} <b>${n.toLocaleString()}</b>`).join('<span>·</span>');
    $('#stats').hidden = !parts.length;
  }
  // 서버 기록: 서버 학습지 + 보관함 목록(기록마다 hz·kn·sents).
  // 외움은 app.js isKnown과 같은 기준: 서버 marks, marks에 없는 단어만 기록 안의 외움 칸(kn)
  function serverCount(srv) {
    const sheet = (m) => ({ hz: list(m.hz), sents: Number(m.sents) || 0 });
    const slotLid = srv.lesson?.lid || '';
    const others = srv.library.filter((m) => !(slotLid && m.lid === slotLid)); // 같은 학습지의 보관본은 서버 학습지가 대신함
    const sheets = [...(srv.lesson ? [srv.lesson] : []), ...others];
    const kn = new Set(sheets.flatMap((m) => list(m.kn)));
    const marks = srv.marks && typeof srv.marks === 'object' ? srv.marks : {};
    tally(sheets.map(sheet), srv.library.filter((m) => m.kind !== 'vocab').length, (h) => (marks[h] ? marks[h].k === 1 : kn.has(h)));
  }
  // 이 기기 기록 (서버 없이 쓰는 사이트): app.js처럼 한자마다 하나인 marks, marks에 없는 단어만 known 칸
  function localCount() {
    const lessons = [lesson, data.review?.lesson].filter((L) => L && typeof L === 'object'); // 단어 학습지·복습 중이면 원래 학습지도
    const lids = new Set(lessons.map((L) => L.meta?.lid).filter(Boolean));
    const openIds = [data.session?.archiveId, data.review?.session?.archiveId].filter(Boolean);
    const others = library.filter((x) => x?.lesson && !lids.has(x.lesson.meta?.lid) && !openIds.includes(x.id)).map((x) => x.lesson);
    const all = [...lessons, ...others];
    const marks = data.marks && typeof data.marks === 'object' ? data.marks : {};
    const copies = new Map();
    all.forEach((L) => wordsOf(L).forEach((w) => { const h = String(w?.hanzi ?? '').trim(); if (h) copies.set(h, copies.get(h) || !!w.known); }));
    tally(all.map((L) => ({ hz: hzOf(L), sents: count(L.sentences, 'zh') })), library.filter((x) => x && x.kind !== 'vocab').length, (h) => (marks[h] ? marks[h].k === 1 : !!copies.get(h)));
  }
  function serverKey() {
    const m = document.cookie.match(new RegExp('(?:^|; )' + KEY.replace(/\W/g, '_') + '_key=([^;]*)'));
    try { return get(KEY + '.key') || (m ? decodeURIComponent(m[1]) : ''); } catch (e) { return ''; }
  }
  // 실패하면 원인 문구를 돌려줍니다 (통계 창을 열 때 알림에 씀)
  async function loadServerCount() {
    if (!serverKey()) return '접속 답이 이 기기에 없음 (학습지를 열어 접속해 주세요)';
    try {
      const res = await fetch('./api.php?stats=1', { cache: 'no-store', redirect: 'error', headers: { 'X-Lesson-Key': encodeURIComponent(serverKey()) } });
      if (res.status === 429) return '접속 답을 여러 번 틀려 잠시 막힘 (10분 뒤 다시)';
      if (res.status === 401 || res.status === 403) return '접속 답이 맞지 않음 (학습지를 열어 다시 접속해 주세요)';
      if (!res.ok || res.headers.get('X-Lesson-API') !== '1') return `서버 응답 오류 (HTTP ${res.status})`;
      const srv = await res.json();
      if (!Array.isArray(srv.library)) return '서버 응답 형식이 맞지 않음';
      serverCount(srv);
      return '';
    } catch (e) {
      return '서버에 연결하지 못함 (인터넷 연결을 확인해 주세요)';
    }
  }
  const recount = () => (onServer ? loadServerCount() : localCount());
  // 통계 창 (stats.js): 바로 가기 아이콘과 쌓인 양 줄에서 엽니다. 서버 사이트는 열 때 다시 셉니다.
  async function showStats() {
    if (onServer) {
      const fail = await loadServerCount();
      if (fail) { alert(`통계를 불러오지 못했습니다.\n원인: ${fail}`); return; }
    }
    openStats(myWords);
  }
  $('#statsOpen').addEventListener('click', showStats);
  $('#stats').addEventListener('click', showStats);

  /* ---------- 처음 온 사람 안내 ---------- */
  const welcomeKey = KEY + '.welcomed';
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  document.body.classList.toggle('is-ios', ios && !standalone);
  if (isNew && !get(welcomeKey)) $('#welcome').hidden = false;
  $('#welcomeClose').addEventListener('click', () => {
    set(welcomeKey, '1');
    $('#welcome').hidden = true;
  });

  /* ---------- 저장 위치 · 백업 ---------- */
  const backup = json(KEY + '.backup', {});
  function showStatus() {
    let status;
    if (onServer) status = '<b>서버에 저장</b> · 자동 동기화';
    else {
      const ago = backup.at ? Math.floor((Date.now() - backup.at) / DAY) : -1;
      const when = ago < 0 ? '아직 백업한 적 없음' : ago === 0 ? '오늘 백업함' : `마지막 백업 ${ago}일 전`;
      status = `<b>이 브라우저에만 저장</b> · ${isNew ? '가끔 「전체 백업」을 받아 두세요' : when}`;
      if (ios && !standalone && !isNew) status += '<br>아이폰은 「홈 화면에 추가」로 써야 기록이 안전해요';
      // 학습지의 백업 알림 띠와 같은 기준: 백업한 지 7일, 한 번도 안 했으면 쓰기 시작한 지 3일
      const due = backup.at ? Date.now() - backup.at > 7 * DAY : backup.since && Date.now() - backup.since > 3 * DAY;
      if (!isNew && due && !(backup.snooze && Date.now() < backup.snooze)) document.querySelector('a[href="note.html#backup"]').classList.add('nudge');
    }
    $('#status').innerHTML = status;
  }

  /* ---------- 서버가 있는 사이트인지 ---------- */
  // 학습지(app.js probeServer)가 확인해 둔 값을 씁니다. 이 기기에서 학습지를 한 번도 안 열었으면 여기서 같은 방법으로 확인
  async function probeServer() {
    if (!['http:', 'https:'].includes(location.protocol)) return false;
    try {
      const res = await fetch('./api.php?ping=1', { cache: 'no-store' });
      let ok = res.headers.get('X-Lesson-API') === '1';
      if (!ok && res.ok && (res.headers.get('Content-Type') || '').includes('json')) ok = (await res.json().catch(() => null))?.api === 1;
      set(KEY + '.server', ok ? '1' : '0');
      return ok;
    } catch (e) { return false; }
  }
  showStatus();
  recount();
  if (get(KEY + '.server') === null) probeServer().then((ok) => { if (!ok) return; onServer = true; showStatus(); recount(); });

  /* ---------- 버전 · 예전 주소 이사 안내 ---------- */
  $('#ver').textContent = `${APP_VERSION} · ${APP_UPDATED}`;
  if (typeof MOVED_FROM === 'string' && location.hostname === MOVED_FROM) {
    $('#movedGo').href = MOVED_TO + location.pathname;
    $('#moved').hidden = false;
  }

  // 학습지에서 「뒤로」로 돌아오면 저장해 둔 옛 화면이 보이므로 새로 읽음
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

  /* ---------- 홈 화면 앱 (서비스 워커) ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {}));
  }
})();
