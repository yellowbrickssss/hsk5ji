'use strict';
/* 보관함 · 서버 동기화 (학습지 칸·보관함·외움 표시) */
/* ========================= 보관함 ========================= */
// 이 기록을 고치기 전, 이 기기가 아는 서버 버전. 이미 안 올린 변경이 있으면 그때 기억한 값 (모르면 null = 확인 없이 올림)
function baseFor(id) {
  if (archivePending.has(id)) return archiveBase.has(id) ? archiveBase.get(id) : null;
  return library.find((x) => x.id === id)?.savedAt || '';
}
function archiveChange(id, add, base = baseFor(id)) {
  if (!archivePending.has(id) && base !== null) archiveBase.set(id, base);
  if (!add) archivePatches.delete(id);
  archivePending.set(id, add);
  if (web) queueMicrotask(() => syncArchive(true));
}
const newArchiveId = () => `arc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
function archiveEntry(lesson = state) {
  const copy = cloneLesson(lesson);
  const vocab = isVocabLesson(copy), free = isFreeLesson(copy), plug = plugKind(copy);
  const untitled = vocab ? '단어 학습지' : free ? '프리노트' : plug?.untitled || '제목 없음';
  return {
    id: newArchiveId(),
    savedAt: new Date().toISOString(),
    date: copy.meta.date || today(),
    title: (copy.meta.title || untitled).trim() || untitled,
    ...(vocab ? { kind: 'vocab' } : free ? { kind: 'free' } : plug ? { kind: copy.meta.kind } : copy.meta.ai ? { kind: 'ai' } : {}),
    ...(copy.meta.lid ? { lid: copy.meta.lid } : {}),
    lesson: copy,
  };
}
// 학습지 id: 새 학습지마다 하나. 두 기기가 같은 학습지를 각각 보관해도 같은 보관 기록으로 모입니다.
const newLid = () => `l_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const entryLid = (e) => e?.lid || e?.lesson?.meta?.lid || '';
const lidArchiveId = (lid) => (/^l_[a-z0-9]+$/.test(lid || '') ? `arc_${lid.slice(2)}` : '');
function sameLessonId(lesson) {
  const lid = lesson?.meta?.lid;
  if (lid) return lidArchiveId(lid); // 어느 기기에서 보관해도 같은 보관 기록 id
  // id가 없던 예전 학습지는 내용이 똑같은 기록만 같은 것으로 봅니다
  const fp = fingerprint(lesson);
  return library.find((x) => x.lesson && !entryLid(x) && fingerprint(x.lesson) === fp)?.id || '';
}
// 같은 id가 있으면 그 기록을 갱신하고, 없으면 새로 보관합니다.
// ops: 풀이 기록만 바꾼 경우 그 변경 목록 (applyOps). 다른 내용까지 고친 기록이면 ops는 버림
function upsertArchive(lesson, id, title, ops = null) {
  const entry = archiveEntry(lesson);
  if (id) entry.id = id;
  if (title) entry.title = title;
  // 내용·제목이 그대로면 새 버전을 만들지 않음 (같은 내용을 다시 올리면 다른 기기에는 「바뀐 기록」으로 보임)
  const prev = library.find((x) => x.id === entry.id);
  if (prev?.lesson && prev.title === entry.title && entryLid(prev) === entryLid(entry) && fingerprint(prev.lesson) === fingerprint(entry.lesson)) return prev;
  const base = baseFor(entry.id);
  const fresh = archivePending.get(entry.id) !== true;
  if (ops && (fresh || archivePatches.has(entry.id))) archivePatches.set(entry.id, [...(fresh ? [] : archivePatches.get(entry.id)), ...ops]);
  else archivePatches.delete(entry.id);
  library = [entry, ...library.filter((x) => x.id !== entry.id)];
  archiveChange(entry.id, true, base);
  return entry;
}
const archiveDone = (id) => { archivePending.delete(id); archiveBase.delete(id); archivePatches.delete(id); };
// 서버에서 밀려난 다른 버전을 보관함에 남겨 둡니다 (이미 같은 내용이 있으면 건너뜀).
function backupLesson(lesson, note) {
  if (!lessonHasContent(lesson)) return false;
  const fp = fingerprint(lesson);
  if (library.some((x) => x.lesson && fingerprint(x.lesson) === fp)) return false;
  const entry = archiveEntry(lesson);
  // 같은 학습지의 다른 버전이면 이름으로 구분하고, 원래 기록과 섞이지 않게 학습지 id는 떼어 둡니다
  const twin = entry.lid && library.some((x) => entryLid(x) === entry.lid);
  if (!note && twin) note = '다른 기기 버전';
  delete entry.lid;
  delete entry.lesson.meta.lid;
  if (note) entry.title += ` · ${note}`;
  library = [entry, ...library];
  archiveChange(entry.id, true, '');
  return true;
}
function saveToLibrary(silent = false, force = false) {
  if (isReviewing()) return saveReviewResult();
  if (!force && !hasContent()) return false;
  const id = isArchiveEdit() ? session.archiveId : (state.meta.lid && sameLessonId(state)) || session.archiveId || sameLessonId(state);
  const entry = upsertArchive(state, id);
  session.archiveId = entry.id;
  session.archivedFp = fingerprint(state);
  if (!silent) setStatus('보관함에 저장했습니다');
  return true;
}
// 복습 결과는 원래 기록에 합칩니다 (외움 체크·회독 기록이 그 기록에 쌓임).
function saveReviewResult(silent = false) {
  if (!isReviewing()) return false;
  if (reviewSession.collect) {
    const n = writeBackCollected();
    if (!silent) setStatus(n ? `모아 복습 결과를 원래 기록 ${n}개에 반영했습니다` : '반영할 새 결과가 없습니다');
  } else if (reviewSession.vocab) {
    if (!lessonHasContent(state) && !library.some((e) => e.id === reviewSession.id)) return false; // 새 빈 기록만 제외
    const entry = upsertArchive(state, reviewSession.id);
    reviewSession.title = entry.title;
    if (!silent) setStatus('단어 학습지를 보관함에 저장했습니다');
  } else {
    upsertArchive(state, reviewSession.id, reviewSession.title);
    const ds = draftUi?.session;
    if (ds && ds.archiveId === reviewSession.id && draftState && fingerprint(draftState) === ds.archivedFp) {
      // 지금 작업 중인 학습지를 복습한 경우: 학습지에도 복습 결과를 반영
      draftState = cloneLesson(state);
      ds.archivedFp = fingerprint(draftState);
    }
    if (!silent) setStatus('복습 결과를 원래 기록에 저장했습니다');
  }
  reviewSession.savedFp = fingerprint(state);
  persist();
  renderShelf();
  return true;
}
// 서버는 목록(제목·날짜)만 보내고, 내용은 열 때 받아 옵니다. 이 기기에 있는 내용은 그대로 둡니다.
// 서버에 목록은 있는데 파일이 깨졌거나 없어 본문을 받을 수 없는 보관 기록 id (api.php 「broken」)
const brokenEntries = new Set();
const brokenText = (ids, lead) => `${lead}\n${ids.map((id) => `「${library.find((e) => e.id === id)?.title || id}」`).join(' ')}\n\n원인: 서버에서 그 기록 파일을 읽을 수 없음\n(날짜별 자동 백업에 예전 내용이 있을 수 있습니다. 필요 없는 기록이면 보관함에서 지워 주세요)`;
function mergeLibrary(data) {
  for (const e of data.entries || []) brokenEntries.delete(e.id);
  for (const id of data.broken || []) brokenEntries.add(id);
  const local = new Map(library.map((x) => [x.id, x]));
  const merged = new Map(data.library.map((m) => {
    const l = local.get(m.id);
    return [m.id, l && l.savedAt === m.savedAt && l.lesson ? { ...m, lesson: l.lesson } : { ...m }];
  }));
  for (const e of data.entries || []) if (merged.has(e.id)) merged.set(e.id, e);
  for (const [id, added] of archivePending) {
    const entry = added && local.get(id);
    if (entry) merged.set(id, entry); else merged.delete(id);
  }
  library = [...merged.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  if (marksPulled || !web) adoptMarks(); // 새로 받은 기록에만 있는 한자
}
// 보관 기록의 내용이 이 기기에 없으면 서버에서 받아 옵니다.
async function fetchEntry(id) {
  const item = library.find((x) => x.id === id);
  if (!item || item.lesson) return item || null;
  if (!web || !navigator.onLine) { alert(`이 기록은 ${where()}에만 있습니다. 인터넷에 연결한 뒤 다시 열어 주십시오.`); return null; }
  if (!(await ensureAccess(true))) return null;
  try {
    setStatus('보관 기록을 받아오는 중');
    const data = await api({ add: [], remove: [], get: [id] }, 'archive');
    mergeLibrary(data);
    persist();
    const got = library.find((x) => x.id === id && x.lesson) || null;
    if (!got && brokenEntries.has(id)) alert(brokenText([id], '이 보관 기록을 서버에서 읽지 못했습니다.'));
    return got;
  } catch (err) {
    if (err.status === 401) authLost();
    alert(err.status === 401 ? authErrorText() : '보관 기록을 받아오지 못했습니다. 잠시 뒤 다시 시도해 주십시오.');
    return null;
  }
}
// 보관함 기록 중 내용이 이 기기에 없는 것을 서버에서 모두 받아 옵니다.
// 보관함 전체를 보는 화면(모아 복습·예문 모아보기·받아쓰기·전체 백업)은 열기 전에 서버의 최신 학습지·보관함 목록·외움 상태를 받습니다.
// 기기에 남은 사본은 그 기기에서 마지막으로 받은 때에 멈춰 있어서, 그대로 세면 기기마다 결과가 다릅니다.
async function loadEverything(quiet = false) {
  if (web && navigator.onLine) {
    setStatus('서버 기록 받는 중');
    await waitIdle(() => busy);
    if (canSyncLesson()) { clearTimeout(syncTimer); due = 0; await syncLesson(); }
    await waitIdle(() => archiveBusy);
    await syncArchive(!quiet);
    await waitIdle(() => marksBusy);
    clearTimeout(marksTimer);
    await syncMarks();
  }
  const ok = await loadAllEntries(quiet);
  if (ok) setStatus(syncText);
  return ok;
}
async function loadAllEntries(quiet = false) {
  const missing = library.filter((x) => !x.lesson).map((x) => x.id);
  if (!missing.length) return true;
  if (!web || !navigator.onLine) { if (quiet) return false; alert(`${where()}에만 있는 기록이 있습니다. 인터넷에 연결한 뒤 다시 시도해 주십시오.`); return false; }
  if (!(await ensureAccess(!quiet))) return false;
  try {
    for (let k = 0; k < missing.length; k += 50) {
      setStatus(`보관 기록 받는 중 · ${k}/${missing.length}`);
      mergeLibrary(await api({ add: [], remove: [], get: missing.slice(k, k + 50) }, 'archive'));
    }
    persist();
    // 서버가 읽지 못한다고 알린 기록만 빼고 진행 (그 밖에 본문이 빠졌으면 받지 못한 것)
    const lost = library.filter((entry) => !entry.lesson).map((entry) => entry.id);
    if (lost.some((id) => !brokenEntries.has(id))) throw new Error('보관 기록 본문 누락');
    if (lost.length && !quiet) alert(brokenText(lost, `서버 보관 기록 ${lost.length}개를 읽지 못해 빼고 진행합니다.`));
    return true;
  } catch (err) {
    if (err.status === 401) authLost();
    if (!quiet) alert(err.status === 401 ? authErrorText() : '보관 기록을 모두 받아오지 못했습니다. 잠시 뒤 다시 시도해 주십시오.');
    setStatus(syncText);
    return false;
  }
}

/* ========================= 동기화: PHP 서버 =========================
   요청·응답 형식은 api.php 기준. */
// 서버(api.php)가 있는 곳에서만 동기화합니다. 넷리파이 같은 정적 호스팅이나 파일로 열면 이 기기에만 저장 (이지 모드).
const onHttp = ['http:', 'https:'].includes(location.protocol);
const serverKey = CONFIG.storageKey + '.server';
let web = false; // 서버 확인 뒤에 정해짐
let serverChecked = false;
async function probeServer() {
  if (!onHttp) return false;
  let cached = null;
  try { cached = localStorage.getItem(serverKey); } catch (e) { /* 저장소 사용 불가 */ }
  try {
    const res = await fetch('./api.php?ping=1', { cache: 'no-store' });
    if (res.status >= 500) return res.headers.get('X-Lesson-API') === '1' || cached === '1';
    let ok = res.headers.get('X-Lesson-API') === '1';
    if (!ok && res.ok && (res.headers.get('Content-Type') || '').includes('json')) ok = (await res.json().catch(() => null))?.api === 1;
    try { localStorage.setItem(serverKey, ok ? '1' : '0'); } catch (e) { /* 저장소 사용 불가 */ }
    return ok;
  } catch (e) {
    return cached === '1'; // 오프라인이면 지난번 확인 결과를 따름
  }
}
let backend = null; // 'php' | null(이 기기에만)
const where = () => '서버';
async function ensureAccess(interactive) {
  return !!accessKey() || (interactive && !!(await requestKey()));
}
// 쓰는 도중 답이 틀렸다고 나오면(다른 기기에서 질문·답을 바꿈) 바로 학습지를 가리고 접속 창을 띄웁니다.
function authLost() {
  forgetKey();
  if (web) unlock().then(() => startServerSync());
}
const authErrorText = () => '접속이 끊겼습니다 · 답을 다시 넣어 주십시오';
// 접속 답: 「이 기기 기억하기」를 켜면 localStorage에 두고 30일 동안 다시 묻지 않습니다.
// 끄면(공용 PC) 세션 쿠키에만 둬서 브라우저를 닫으면 풀리고, 다음에 열 때 이 기기에 남은 기록도 지웁니다(.temp).
const keyKey = CONFIG.storageKey + '.key';
const keyAtKey = keyKey + 'At';
const tempKey = CONFIG.storageKey + '.temp';
const KEY_DAYS = 30;
const keyCookie = CONFIG.storageKey.replace(/\W/g, '_') + '_key';
const keyCookiePath = location.pathname.replace(/[^/]*$/, '') || '/';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장소 사용 불가 */ } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* 저장소 사용 불가 */ } };
function cookieKey() {
  const m = document.cookie.match(new RegExp('(?:^|; )' + keyCookie + '=([^;]*)'));
  try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; }
}
function setKeyCookie(v, expire) {
  document.cookie = `${keyCookie}=${encodeURIComponent(v)}; path=${keyCookiePath}; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}${expire ? '; max-age=0' : ''}`;
}
const keyRemembered = () => !!lsGet(keyKey);
const tempDevice = () => lsGet(tempKey) === '1';
function accessKey() {
  return lsGet(keyKey) || cookieKey();
}
function saveKey(k, remember) {
  forgetKey();
  if (remember) {
    lsSet(keyKey, k);
    lsSet(keyAtKey, String(Date.now()));
    lsDel(tempKey);
  } else {
    setKeyCookie(k);
    lsSet(tempKey, '1');
  }
}
// 기억한 지 30일이 지나면 다시 묻습니다 (예전에 기억한 기기는 지금부터 30일).
let keyExpired = false;
function expireKey() {
  if (!keyRemembered()) return;
  const at = Number(lsGet(keyAtKey));
  if (!at) lsSet(keyAtKey, String(Date.now()));
  else if (Date.now() - at > KEY_DAYS * 86400000) { forgetKey(); keyExpired = true; }
}
// 이 기기에 남은 기록(학습지·보관함 사본·설정)을 지웁니다. 바탕색·안내를 본 기록 같은 것만 남깁니다.
const DEVICE_DATA = ['', '.key', '.keyAt', '.settings', '.marksMigrated', '.backup'];
let deviceWiped = false;
function wipeDevice() {
  deviceWiped = true;
  forgetKey();
  for (const k of DEVICE_DATA) lsDel(CONFIG.storageKey + k);
}
// 접속 창: 서버에 정해 둔 질문을 보여 주고 답을 받아, 서버에서 맞는지 확인한 뒤에만 기억합니다.
// 서버가 있는 사이트에서는 접속해야 쓸 수 있으므로 「나중에」가 없습니다 (Esc로도 안 닫힘).
// 일반 로그인 칸이라 브라우저 비밀번호 관리자가 저장·자동 채우기를 해 줍니다.
let keyPrompt = null;
// 서버 응답 → 사람이 읽을 말 (틀린 답: 남은 기회 / 5번 틀림: 잠긴 시간)
function keyFailText(res) {
  if (res.status === 429) {
    const min = Math.max(1, Math.ceil(Number(res.headers.get('Retry-After') || 600) / 60));
    return `5번 틀려서 잠겼습니다. ${min}분 뒤에 다시 해 주십시오.`;
  }
  const left = res.headers.get('X-Tries-Left');
  return left !== null ? `답이 맞지 않습니다 · 남은 기회 ${left}번` : '답이 맞지 않습니다.';
}
function requestKey() {
  if (keyPrompt) return keyPrompt;
  const dlg = $('#keyDialog');
  if (!dlg || typeof dlg.showModal !== 'function') return Promise.resolve('');
  keyPrompt = new Promise((resolve) => {
    const form = $('#keyForm'), input = $('#keyInput'), err = $('#keyError');
    const done = (k) => {
      form.removeEventListener('submit', onSubmit);
      dlg.removeEventListener('cancel', onCancel);
      if (dlg.open) dlg.close();
      keyPrompt = null;
      resolve(k);
    };
    const onCancel = (e) => e.preventDefault();
    const title = $('#keyTitle'), submit = form.querySelector('.key-submit'), confirmRow = $('#keyConfirmRow'), confirmIn = $('#keyConfirm'), note = $('#keyNote');
    const qShow = $('#keyQuestion'), qRow = $('#keyQRow'), qIn = $('#keyQ'), label = $('#keyLabel'), remember = $('#keyRemember');
    let setup = false;
    // 처음 설정: 서버에 아직 질문이 없으면 여기서 정합니다 (FTP로 파일만 올린 직후)
    const setMode = (on, question = '') => {
      setup = on;
      title.textContent = on ? '처음 설정' : '서버 접속';
      submit.textContent = on ? '설정하기' : '접속';
      confirmRow.hidden = note.hidden = qRow.hidden = !on;
      qShow.hidden = on || !question;
      qShow.textContent = question;
      label.textContent = on || question ? '답' : '접속 문구(비밀번호)'; // 질문이 없으면 예전 방식 접속 문구
      input.autocomplete = on ? 'new-password' : 'current-password';
    };
    const onSubmit = async (e) => {
      e.preventDefault();
      const k = input.value;
      if (!k.trim()) return;
      if (setup) {
        const q = qIn.value.trim();
        if (!q) { err.textContent = '질문을 적어 주십시오.'; qIn.focus(); return; }
        if ([...k.trim()].length < 2) { err.textContent = '답은 2자 이상으로 정해 주십시오.'; input.focus(); return; }
        if (confirmIn.value !== k) { err.textContent = '두 번 입력한 답이 다릅니다.'; confirmIn.select(); return; }
        err.textContent = '설정 중…';
        try {
          const res = await fetch('./api.php?setup=1', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, key: k }) });
          if (res.status === 409) { loadQuestion(); err.textContent = '이미 설정되어 있습니다. 정해 둔 답으로 접속하십시오.'; return; }
          if (!res.ok) { err.textContent = res.status === 500 ? '서버의 data 폴더에 쓸 수 없습니다. 폴더 권한을 확인해 주십시오.' : '설정하지 못했습니다. 잠시 뒤 다시 시도해 주십시오.'; return; }
        } catch (_) { err.textContent = '서버에 연결할 수 없습니다.'; return; }
        saveKey(k, remember.checked);
        done(k);
        return;
      }
      err.textContent = '확인 중…';
      try {
        const res = await fetch('./api.php?settings=1', { cache: 'no-store', headers: { 'X-Lesson-Key': encodeURIComponent(k) } });
        if (res.status === 401 || res.status === 429) { err.textContent = keyFailText(res); input.select(); return; }
        if (!res.ok) {
          if (res.status === 503) { setMode(true); err.textContent = '아직 접속 질문이 없습니다. 새로 정해 주십시오.'; return; }
          err.textContent = '서버 오류입니다. 잠시 뒤 다시 시도해 주십시오.';
          return;
        }
      } catch (_) { err.textContent = '서버에 연결할 수 없습니다.'; return; }
      saveKey(k, remember.checked);
      done(k);
    };
    const loadQuestion = () => fetch('./api.php?setup=1', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) setMode(!!j.setup, j.question || ''); }).catch(() => {});
    err.textContent = keyExpired ? `${KEY_DAYS}일이 지나 다시 묻습니다.` : '';
    keyExpired = false;
    input.value = confirmIn.value = '';
    remember.checked = !tempDevice();
    setMode(false);
    loadQuestion();
    form.addEventListener('submit', onSubmit);
    dlg.addEventListener('cancel', onCancel);
    dlg.showModal();
    input.focus();
  });
  return keyPrompt;
}
// 서버가 있는 사이트: 기억한 답이 맞는지 먼저 확인하고, 없거나 틀리면 학습지를 가린 채 접속 창을 띄웁니다.
// 인터넷이 끊겨 확인할 수 없을 때만 기억한 답으로 그냥 엽니다 (이 기기에 있는 기록).
let unlocking = null;
function unlock() {
  if (unlocking) return unlocking;
  unlocking = (async () => {
    expireKey();
    let k = accessKey();
    if (k) {
      try {
        const res = await fetch('./api.php?settings=1', { cache: 'no-store', headers: { 'X-Lesson-Key': encodeURIComponent(k) } });
        if (res.status === 401) { forgetKey(); k = ''; }
        else if (res.status === 429 || res.status === 503) k = '';
      } catch (_) { /* 오프라인 */ }
    }
    if (!k) {
      document.body.classList.add('locked');
      await requestKey();
      document.body.classList.remove('locked');
    }
    unlocking = null;
  })();
  return unlocking;
}
function forgetKey() {
  lsDel(keyKey);
  lsDel(keyAtKey);
  if (cookieKey()) setKeyCookie('', true);
}
const canSyncLesson = () => web && session.syncable && !isReviewing();
function planSync(delay = 3000) {
  clearTimeout(syncTimer);
  const owner = session;
  if (canSyncLesson()) syncTimer = setTimeout(() => { if (session === owner) syncLesson(); }, delay);
}
// target: 'lesson'(지금 학습지) · 'archive'(보관함) · 'settings'(설정). payload가 없으면 읽기.
async function api(payload, target = 'lesson') {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const headers = { 'X-Lesson-Key': encodeURIComponent(accessKey()) }; // 한글 문구도 헤더로 보낼 수 있게 인코딩
    const opts = { signal: ctl.signal, cache: 'no-store', redirect: 'error', headers };
    if (payload) Object.assign(opts, { method: 'POST', body: JSON.stringify(payload) }, { headers: { ...headers, 'Content-Type': 'application/json' } });
    const res = await fetch(target === 'lesson' ? './api.php' : `./api.php?${target}=1`, opts);
    if (!res.ok) throw Object.assign(new Error((await res.json().catch(() => null))?.error || ''), { status: res.status });
    if (res.headers.get('X-Lesson-API') !== '1') throw new Error();
    if (!payload && res.status === 204) return null;
    const data = await res.json();
    if (target === 'archive') {
      if (!Array.isArray(data.library)) throw new Error('Invalid archive response');
      return data;
    }
    if (target === 'settings') return data;
    if (target === 'words') {
      if (!data.marks || typeof data.marks !== 'object') throw new Error('Invalid words response');
      return data;
    }
    if (typeof data.savedAt !== 'string' || !Number.isFinite(Date.parse(data.savedAt)) || (!payload && !Array.isArray(data.lesson?.words))) throw new Error();
    return data;
  } finally { clearTimeout(timer); }
}
function synced(at) {
  baseAt = at;
  const hhmm = new Date(at).toTimeString().slice(0, 5);
  if (!isReviewing()) syncText = dirty ? `이 기기에 저장됨 · ${where()} 동기화 대기` : `${where()} 동기화됨 ${hhmm}`; // 복습 중엔 복습 안내 유지
  persist();
}
async function syncLesson() {
  if (!canSyncLesson()) {
    if (!isReviewing()) setStatus(syncText = session.syncable ? offlineText : localText());
    return;
  }
  const owner = session;
  const current = () => session === owner && canSyncLesson() && !deviceWiped;
  if (busy) { queued = owner; return; }
  busy = true;
  try {
    const allowed = await ensureAccess(true);
    if (!current()) return;
    if (!allowed) { setStatus(syncText = '이 기기에만 저장됨 · 접속 문구(비밀번호) 미입력'); return; }
    if (!settingsPulled) syncSettings(); // 접속 문구를 막 넣은 경우: 설정도 바로 맞춤
    if (!marksPulled) syncMarks();
    const remote = await api();
    if (!current()) return; // 새 일반 학습지도 동기화 가능하므로 세션까지 비교
    if (remote?.backupWarn) backupWarn(remote.backupWarn);
    trackLesson();
    const at = remote?.savedAt || null;
    if (remote && at !== baseAt) {
      const incoming = normalize(remote.lesson);
      const equal = JSON.stringify(incoming) === observed;
      // 새로 시작한 학습지는 서버의 이전 노트로 덮어쓰지 않습니다.
      // 단, 아직 아무것도 안 적었고 마지막 동기화 뒤 다른 기기가 서버를 바꿨으면 그쪽을 따릅니다.
      const useRemote = equal || (!dirty && (!session.fresh || !!baseAt));
      if (!useRemote) {
        if (!dirty) { setStatus(syncText = '새 학습지'); return; }
        if (Date.now() < due) { planSync(due - Date.now()); return; }
        // 묻지 않고 이 기기 버전을 올리되, 서버에 있던 버전은 보관함에 남깁니다.
        if (!isGone(incoming) && backupLesson(incoming, session.fresh ? '' : '다른 기기 버전')) {
          persist();
          renderShelf();
          setStatus(`${where()}에 있던 다른 버전을 보관함에 남겼습니다`);
        }
      }
      if (useRemote) {
        // 처음 연결한 기기의 학습지(아직 한 번도 동기화 안 됨)는 덮어쓰기 전에 보관함에 남깁니다.
        if (!equal && !baseAt && lessonHasContent(state) && backupLesson(state, '이 기기 버전')) renderShelf();
        if (!equal) { state = incoming; observed = JSON.stringify(state); ui.wordOrder = null; renderWhenIdle(); }
        dirty = false;
        session.fresh = false;
        synced(at);
        return;
      }
    }
    if (!remote && !baseAt && lessonHasContent(state)) dirty = true; // 비어 있는 곳에 처음 연결: 이 기기 학습지를 올림
    if (!dirty && (remote || !baseAt)) {
      if (remote) synced(at);
      else setStatus(syncText = `${where()}에 저장된 노트 없음`);
      return;
    }
    if (Date.now() < due) { planSync(due - Date.now()); return; }
    const sent = observed;
    const reply = await api({ baseAt: at, lesson: state });
    if (!current()) return;
    trackLesson();
    dirty = observed !== sent;
    session.fresh = false;
    synced(reply.savedAt);
  } catch (err) {
    if (err.status === 401) {
      if (!deviceWiped) authLost(); // 접속 상태는 기기 공통, 안내 문구는 요청한 화면에만 표시
      if (current()) setStatus(syncText = authErrorText());
    } else if (current()) {
      if (err.status === 409) planSync(Math.max(0, due - Date.now()));
      else setStatus(syncText = offlineText);
    }
  } finally {
    busy = false;
    const retry = queued;
    queued = false;
    if (retry === session && !deviceWiped) planSync(Math.max(0, due - Date.now()));
  }
}
// 설정(테마·디데이·대사): 기기마다 바꾼 시각(_at)을 비교해 더 나중 것을 따릅니다.
let settingsTimer = null, settingsPulled = false;
function planSettingsSync() {
  clearTimeout(settingsTimer);
  if (web) settingsTimer = setTimeout(syncSettings, 1500);
}
let settingsQueue = Promise.resolve();
function syncSettings() {
  settingsQueue = settingsQueue.then(syncSettingsOnce, syncSettingsOnce);
  return settingsQueue;
}
async function syncSettingsOnce() {
  try {
    if (!web || !navigator.onLine || !(await ensureAccess(false))) return false;
    const stamp = (s) => Number(s?._at) > 0 ? Number(s._at) : (s && Object.keys(s).length ? 1 : 0);
    let remote = (await api(null, 'settings'))?.settings;
    if (stamp(settings) > stamp(remote)) remote = (await api({ settings }, 'settings')).settings;
    settingsPulled = true;
    if (remote && typeof remote === 'object' && stamp(remote) >= stamp(settings) && JSON.stringify(remote) !== JSON.stringify(settings)) {
      settings = remote;
      saveSettings();
      applyTheme();
      renderDday();
      renderQuote();
    }
    return true;
  } catch (e) {
    if (e.status === 401) authLost();
    return false;
  }
}
async function hydrateReviewPatches() {
  const ids = [...archivePatches.keys()].filter((id) => archivePending.get(id) === true && !library.find((e) => e.id === id)?.lesson);
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const data = await api({ add: [], remove: [], get: batch }, 'archive');
    for (const id of batch) {
      const ops = archivePatches.get(id);
      if (!ops || archivePending.get(id) !== true || library.find((e) => e.id === id)?.lesson) continue;
      const src = (data.entries || []).find((e) => e.id === id);
      if (!src?.lesson) {
        if (data.library.some((e) => e.id === id)) throw new Error('복습 원본을 받지 못했습니다');
        archiveDone(id);
        library = library.filter((e) => e.id !== id);
        continue;
      }
      const updated = { ...archiveEntry(applyOps(cloneLesson(src.lesson), ops)), id, title: src.title };
      archiveBase.set(id, src.savedAt);
      library = [updated, ...library.filter((e) => e.id !== id)];
    }
  }
}
async function syncArchive(interactive = false) {
  const status = (text) => { const el = $('#archiveStatus'); if (el) el.textContent = text; };
  if (archiveBusy) return;
  if (!web || !navigator.onLine) { status('오프라인 · 이 기기에만 저장됨'); return; }
  archiveBusy = true;
  try {
    // 단어 학습지를 열어 둔 동안에는 학습지 동기화(접속 창을 띄우는 쪽)가 쉬므로, 여기서 접속 문구를 묻습니다.
    if (!(await ensureAccess(interactive || isVocab()))) {
      status('동기화하려면 접속 문구(비밀번호)가 필요합니다.');
      if (isVocab()) setStatus(syncText = '단어 학습지 · 접속 문구가 없어 동기화 안 됨 · 이 기기에만 저장');
      return;
    }
    status('보관함 동기화 중');
    await refreshOpen(); // 올리기 전에: 열어 둔 단어 학습지·보관 기록이 다른 기기에서 바뀌었는지
    let rounds = 0, kept = false;
    do {
      if (++rounds > 8) throw new Error('보관함 버전이 계속 엇갈림');
      await hydrateReviewPatches();
      const sent = new Map(), add = [], remove = [];
      let bytes = 0;
      // sent: id → 보낸 버전(savedAt) / 'remove' / null(보낼 내용 없음)
      for (const [id, added] of archivePending) {
        const entry = added && library.find(x => x.id === id);
        if (entry && entry.lesson) {
          const size = new Blob([JSON.stringify(entry)]).size;
          if (bytes && bytes + size > 1024 * 1024) break;
          add.push(archiveBase.has(id) ? { ...entry, base: archiveBase.get(id) } : entry); bytes += size;
          sent.set(id, entry.savedAt);
        } else if (!added) {
          remove.push({ id, base: archiveBase.get(id) ?? null });
          sent.set(id, 'remove');
        } else if (!archivePatches.has(id)) sent.set(id, null); // 본문을 기다리는 풀이 변경은 다음 차례로
      }
      const data = await api({ add, remove }, 'archive');
      const conflicts = new Set(Array.isArray(data.conflicts) ? data.conflicts : []);
      // 보내는 사이에 다시 바뀐 기록은 대기열에 남겨 다음 차례에 다시 보냅니다 (방금 올린 버전이 그 기록의 서버 버전).
      for (const [id, v] of sent) {
        if (conflicts.has(id)) continue;
        const cur = archivePending.get(id);
        const now = library.find((x) => x.id === id);
        const done = v === 'remove' ? cur === false : v === null ? cur === true : cur === true && now?.savedAt === v;
        if (done) archiveDone(id);
        else if (v && v !== 'remove' && cur !== undefined) archiveBase.set(id, v);
      }
      mergeLibrary(data);
      for (const id of conflicts) {
        const server = (data.entries || []).find((e) => e.id === id);
        if (sent.get(id) !== 'remove') { resolveConflict(id, server); continue; }
        if (archivePending.get(id) !== false) continue;
        archiveDone(id);
        const entry = server || data.library.find((e) => e.id === id);
        if (entry) library = [entry, ...library.filter((e) => e.id !== id)];
        kept = true;
      }
      if (isVocab()) {
        // 이 기기에서 고친 단어 학습지가 서버에 올라갔으면, 그 버전을 「마지막으로 본 버전」으로
        const m = data.library.find((x) => x.id === reviewSession.id);
        if (m && m.savedAt === library.find((x) => x.id === reviewSession.id)?.savedAt) reviewSession.loadedAt = m.savedAt;
      }
      if (isArchiveEdit()) {
        const m = data.library.find((x) => x.id === session.archiveId);
        if (m && m.savedAt === library.find((x) => x.id === session.archiveId)?.savedAt) session.loadedAt = m.savedAt;
      }
      persist(); renderShelf();
    } while (archivePending.size);
    status(kept ? '최신본 확인이 필요한 학습지는 지우지 않았습니다.' : `보관함 ${where()} 동기화됨`);
    if (kept) alert('최신본 확인이 필요한 학습지는 보관함에 남겼습니다. 확인 후 다시 지워 주세요.');
    if (isVocab()) setStatus(syncText = vocabText);
  } catch (err) {
    if (err.status === 401) authLost();
    status(err.status === 401 ? authErrorText() : '보관함 동기화 실패 · 로컬 기록을 유지합니다.');
    if (isVocab()) {
      setStatus(syncText = '단어 학습지 · 동기화 실패 · 이 기기에만 저장');
    }
  } finally { archiveBusy = false; }
}

// 열어 둔 보관 기록: 단어 학습지(reviewSession) 또는 보관함에서 연 학습지(session.source 'archive', 예: AI 문제·프리노트).
// loadedAt = 이 화면이 마지막으로 본 서버 버전, keptFp = 그때(또는 마지막 보관 때) 내용의 지문
const isArchiveEdit = () => !isReviewing() && session.source === 'archive' && !!session.archiveId;
const openId = () => (isVocab() ? reviewSession.id : isArchiveEdit() ? session.archiveId : '');
const openRef = () => (isVocab() ? reviewSession : session);
const openKeptFp = () => (isVocab() ? reviewSession.savedFp : session.archivedFp);
function openSeen(at) {
  const r = openRef();
  r.loadedAt = at;
  if (isVocab()) r.savedFp = fingerprint(state); else r.archivedFp = fingerprint(state);
}
// 열어 둔 기록을 서버 사본으로 바꿔 끼움. edited면 이 기기에서 고친 것을 보관함에 「이 기기 버전」으로 남김
function openIncoming(server) {
  if (!isVocab()) return normalize(server.lesson);
  const L = padVocab(normalize(server.lesson));
  L.meta.kind = 'vocab';
  return L;
}
function swapOpen(server, edited) {
  const vocab = isVocab();
  const incoming = openIncoming(server);
  if (fingerprint(incoming) !== fingerprint(state)) {
    clearTimeout(archiveTimer);
    library = library.filter((x) => x.id !== server.id); // 안 올린 이 기기 사본은 아래 백업이 대신합니다
    if (edited) backupLesson(state, '이 기기 버전');
    state = incoming;
    if (vocab) { applyMarks(state); ui.card = null; reviewSession.title = server.title || reviewSession.title; }
    observed = JSON.stringify(state);
    ui.wordOrder = null;
    setStatus(edited ? '다른 기기에서 고친 내용으로 바꿨습니다 · 이 기기에서 고친 것은 보관함에 「이 기기 버전」으로 남김' : '다른 기기에서 고친 내용을 받아 왔습니다');
    render();
  }
  archiveDone(server.id);
  library = [server, ...library.filter((x) => x.id !== server.id)].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  openSeen(server.savedAt);
  persist();
  renderShelf();
}
// 열어 둔 기록이 다른 기기에서 바뀌었으면 (예: 휴대폰에서 AI 문제 학습지에 넣기) 올리기 전에 서버 내용으로 바꿔 끼움
async function refreshOpen() {
  const id = openId();
  if (!id) return;
  const data = await api({ add: [], remove: [], get: [id] }, 'archive');
  if (openId() !== id) return;
  const meta = data.library.find((m) => m.id === id);
  const server = (data.entries || []).find((e) => e.id === id);
  const seen = openRef().loadedAt;
  if (!meta && seen && !archivePending.has(id)) { goneElsewhere(); return; }
  if (!meta || !server?.lesson) return;
  const local = library.find((x) => x.id === id);
  if (meta.savedAt === seen || (archivePending.get(id) && (local?.savedAt === meta.savedAt || !seen))) {
    openRef().loadedAt = meta.savedAt; // 이 기기 변경이 서버와 엇갈렸으면 올릴 때 버전 확인(resolveConflict)이 잡음
    return;
  }
  // 서버 버전은 바뀌었지만 내용은 이 화면이 마지막으로 본 것과 같음: 이 기기에서 고친 것을 그대로 두고 그 버전 위에 올림
  if (fingerprint(openIncoming(server)) === openKeptFp()) {
    openRef().loadedAt = meta.savedAt;
    if (archivePending.get(id) === true) archiveBase.set(id, meta.savedAt);
    return;
  }
  swapOpen(server, archivePending.has(id) || fingerprint(state) !== openKeptFp());
}
// 올린 기록이 그사이 다른 기기에서 바뀌었음 (서버가 덮어쓰지 않고 돌려보냄): 서버 최신본에 맞춥니다.
// 풀이 기록만 바꾼 기록(ops)은 최신본에 그 변경만 다시 적용해 올리고, 그 밖에는 서버 쪽을 따르고 이 기기 것은 「이 기기 버전」으로 남김
function resolveConflict(id, server) {
  const local = library.find((x) => x.id === id);
  const ops = archivePatches.get(id);
  if (archivePending.get(id) !== true || !local?.lesson) { archiveDone(id); return; }
  if (!server?.lesson) { // 그사이 다른 기기에서 지움
    if (ops) { archiveDone(id); library = library.filter((x) => x.id !== id); } // 풀이 기록만 바뀐 기록은 지운 쪽을 따름
    else archiveBase.set(id, ''); // 내용을 고친 기록은 다시 만듦
    return;
  }
  if (id === openId()) { swapOpen(server, true); return; }
  if (ops) {
    const entry = { ...archiveEntry(applyOps(cloneLesson(server.lesson), ops)), id, title: server.title };
    library = [entry, ...library.filter((x) => x.id !== id)];
    archiveBase.set(id, server.savedAt);
    return;
  }
  archiveDone(id);
  library = [server, ...library.filter((x) => x.id !== id)];
  backupLesson(local.lesson, '이 기기 버전');
}

/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'sync-archive': () => {
    syncArchive(true);
  },
});
