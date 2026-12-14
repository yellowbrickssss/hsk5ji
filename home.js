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
  let myWords = new Map(); // 내 단어: 한자 → 외움 (통계 창에도 넘김)
  // 단어 = 학습지에 적은 단어 (같은 단어는 하나). 외움 = 그중 외움 체크된 단어. 문장 = 학습지마다 적은 문장 합계.
  // 서버 사이트는 오래된 기록 내용을 이 기기에 두지 않으므로 서버 목록의 단어 목록(hz)·문장 수(sents)를 씁니다.
  // 외움은 app.js처럼 한자마다 하나인 marks를 따르고, marks에 없는 단어만 학습지 안의 known 칸을 봅니다.
  {
    const lid = meta.lid || '';
    const cur = data.session?.archiveId || '';
    const others = library.filter((x) => x && !(lid && (x.lid || x.lesson?.meta?.lid) === lid) && x.id !== cur);
    const sents = count(lesson.sentences, 'zh') + others.reduce((n, x) => n + (x.lesson ? count(x.lesson.sentences, 'zh') : Number(x.sents) || 0), 0);
    const copies = new Map(); // 한자 → 학습지 안의 known 칸 (서버 목록의 hz만 있으면 false)
    const addWord = (h, known) => { h = String(h ?? '').trim(); if (h) copies.set(h, copies.get(h) || !!known); };
    const addWords = (L) => list(L?.words).forEach((w) => addWord(w?.hanzi, w?.known));
    addWords(lesson);
    others.forEach((x) => (x.lesson ? addWords(x.lesson) : list(x.hz).forEach((h) => addWord(h, false))));
    const marks = data.marks && typeof data.marks === 'object' ? data.marks : {};
    myWords = new Map([...copies].map(([h, known]) => [h, marks[h] ? marks[h].k === 1 : known]));
    const wordN = myWords.size;
    const knownN = [...myWords.values()].filter(Boolean).length;
    const sheets = library.filter((x) => x && x.kind !== 'vocab').length;
    const parts = [['단어', wordN], ['외움', knownN], ['문장', sents], ['학습지', sheets]].filter(([, n]) => n > 0);
    if (parts.length) {
      $('#stats').innerHTML = parts.map(([l, n]) => `${l} <b>${n.toLocaleString()}</b>`).join('<span>·</span>');
      $('#stats').hidden = false;
    }
  }
  // 통계 창 (stats.js): 바로 가기 아이콘과 쌓인 양 줄에서 엽니다.
  $('#statsOpen').addEventListener('click', () => openStats(myWords));
  $('#stats').addEventListener('click', () => openStats(myWords));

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
  const server = get(KEY + '.server') === '1';
  const backup = json(KEY + '.backup', {});
  let status;
  if (server) status = '<b>서버에 저장</b> · 자동 동기화';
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

  /* ---------- 개발자 안내 · 버전 ---------- */
  // 창 자체는 notice.js (학습지에서도 같은 창을 띄움). 홈에서는 새 버전이 나오면 한 번 띄웁니다.
  // 처음 온 사람에게는 띄우지 않고 (첫 화면은 시작 안내), 버전만 기억합니다. 예전 주소에서는 처음 온 사람에게도 띄움.
  const noticeKey = KEY + '.noticeSeen';
  $('#ver').textContent = `${APP_VERSION} · ${APP_UPDATED}`;
  $('#noticeOpen').addEventListener('click', openNotice);
  const moved = typeof MOVED_FROM === 'string' && location.hostname === MOVED_FROM;
  const seen = get(noticeKey) || '';
  if (location.hash === '#notice') { // 예전 학습지 메뉴 링크 · 북마크
    history.replaceState(null, '', location.pathname + location.search);
    openNotice();
  } else if (seen !== APP_VERSION) {
    if (isNew && !seen && !moved) set(noticeKey, APP_VERSION);
    else setTimeout(openNotice, 500);
  }

  // 학습지에서 「뒤로」로 돌아오면 저장해 둔 옛 화면이 보이므로 새로 읽음
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

  /* ---------- 홈 화면 앱 (서비스 워커) ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {}));
  }
})();
