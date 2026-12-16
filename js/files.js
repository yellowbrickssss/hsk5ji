'use strict';
/* 파일 백업 · 저장 버튼 · 서버 백업 · 듣기 파일 · 공유 링크 */
/* ========================= 파일 백업 ========================= */
// 저장 파일 · PDF 이름: 날짜 + 주제 (예: 중국어노트_2026-12-10_여행)
function fileBase() {
  const t = (state.meta.title || '').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_');
  return `중국어노트_${state.meta.date || today()}${t ? '_' + t : ''}`;
}
function download(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function saveFile() {
  download(fileBase() + '.json', { app: 'zh-notepad', version: 1, savedAt: new Date().toISOString(), lesson: state });
  setStatus('파일로 받았습니다');
}
/* ---------- 저장 버튼: 지금 화면을 보관함에 넣고 (비어 있어도), 서버 사이트면 자동 동기화를 기다리지 않고 바로 올림 ---------- */
let saving = false;
const waitIdle = async (busyNow) => { for (let i = 0; i < 150 && busyNow(); i++) await new Promise((r) => setTimeout(r, 100)); };
const unsent = () => (dirty && canSyncLesson()) || archivePending.size > 0 || marksPending.size > 0;
// 기다리던 동기화까지 지금 서버에 올립니다. 다 올렸으면 true.
async function flushToServer() {
  persist();
  if (!web) return true;
  clearTimeout(syncTimer);
  clearTimeout(marksTimer);
  try {
    if (dirty && canSyncLesson()) { await waitIdle(() => busy); due = 0; await syncLesson(); }
    if (archivePending.size) { await waitIdle(() => archiveBusy); await syncArchive(); await waitIdle(() => archiveBusy); }
    if (marksPending.size) { await waitIdle(() => marksBusy); await syncMarks(); }
  } catch (e) { /* 남은 것으로 판단 */ }
  return !unsent();
}
// 홈은 서버 기록으로 세므로, 홈으로 갈 때 못 올린 변경을 먼저 올립니다.
document.querySelector('.tb-home')?.addEventListener('click', async (e) => {
  if (!web || SHARE || !unsent()) return;
  e.preventDefault();
  const a = e.currentTarget;
  if (a.classList.contains('is-busy')) return;
  a.classList.add('is-busy');
  await flushToServer();
  location.href = a.href;
});
async function saveNow() {
  if (SHARE || saving) return;
  const owner = session;
  const current = () => session === owner && !deviceWiped;
  saving = true;
  const label = $('[data-action="save"] span');
  if (label) label.textContent = '저장 중';
  let done = false;
  try {
    clearTimeout(archiveTimer);
    ensureLid(); // 같은 학습지는 몇 번을 눌러도 보관함 기록 하나로
    if (isVocab()) upsertArchive(state, reviewSession.id, reviewSession.title); // 빈 단어 학습지도 보관
    if (isReviewing()) saveReviewResult(true); // 모아 복습은 원래 기록에 반영만 (학습지로 올리지 않음)
    else saveToLibrary(true, true);
    storeFailWarned = false; // 직접 누른 저장이 기기에 안 되면 늘 알림 창
    const localSaved = persist();
    renderShelf();
    if (!localSaved && !web) {
      setStatus('기기에 저장하지 못했습니다 · 창을 닫기 전에 파일로 저장하십시오');
      return;
    }
    let ok = true;
    if (web) {
      if (canSyncLesson()) {
        clearTimeout(syncTimer);
        await waitIdle(() => busy);
        if (!current()) return;
        due = 0;
        await syncLesson();
        if (!current()) return;
        ok = !dirty && !!baseAt;
      }
      // 보관함에 넣으면서 걸어 둔 동기화가 먼저 시작되게 한 박자 쉬고, 그게 끝난 뒤 한 번 더 (남은 것이 있으면 올림)
      await new Promise((r) => setTimeout(r, 0));
      await waitIdle(() => archiveBusy);
      if (!current()) return;
      await syncArchive(true);
      await waitIdle(() => archiveBusy);
      if (!current()) return;
      ok = ok && !archivePending.size;
    }
    if (!ok) {
      const msg = localSaved ? '서버에 저장하지 못했습니다.\n이 기기 보관함에는 저장됐습니다. 인터넷 연결을 확인하고 다시 눌러 주십시오.' : '기기와 서버에 저장했는지 확인하지 못했습니다. 창을 닫기 전에 파일로 저장하십시오.';
      setStatus(msg.replace('\n', ' '));
      alert(msg);
      return;
    }
    const serverStatus = `${where()}에 저장했습니다 ${new Date().toTimeString().slice(0, 5)}`;
    setStatus(web ? serverStatus + (localSaved ? '' : ' · 기기 저장은 확인되지 않았습니다') : '보관함에 저장했습니다');
    done = true;
    if (label) { label.textContent = '저장됨'; setTimeout(() => { label.textContent = '저장'; }, 1200); }
  } finally {
    saving = false;
    if (!done && label) label.textContent = '저장';
  }
}
/* ---------- 전체 백업: 지금 학습지 + 보관함 전체 + 설정을 한 파일로 ---------- */
const backupKey = CONFIG.storageKey + '.backup';
function backupInfo() {
  try { return JSON.parse(localStorage.getItem(backupKey) || '{}') || {}; } catch (e) { return {}; }
}
function setBackupInfo(patch) {
  try { localStorage.setItem(backupKey, JSON.stringify({ ...backupInfo(), ...patch })); } catch (e) { /* 저장소 사용 불가 */ }
}
// 서버 자동 백업에서 빠진 기록이 있었거나 백업을 못 만든 날: 그 날짜마다 한 번만 알림
function backupWarn(w) {
  const key = `${w.date}:${w.failed ? 'failed' : w.skipped}`;
  if (backupInfo().warned === key) return;
  setBackupInfo({ warned: key });
  const [, m, d] = String(w.date).split('-').map(Number);
  alert(w.failed
    ? `${m}월 ${d}일 서버 자동 백업을 만들지 못했습니다.\n\n원인: 서버의 지금 학습지·보관함 목록·설정 파일 중 읽지 못한 것이 있음`
    : `${m}월 ${d}일 서버 자동 백업에서 보관 기록 ${w.skipped}개를 빼고 백업했습니다.\n\n원인: 서버에 있는 그 기록 파일을 읽지 못함\n나머지 기록은 백업됐습니다. 「출력·백업 → 날짜별 자동 백업」에 「부분 백업」으로 보입니다.`);
}
// 서버 사이트: 못 올린 변경을 먼저 올리고 서버가 만든 백업을 받음 (서버 기록이 원본, 기록을 하나씩 받지 않아도 됨)
// 서버 없이 쓰거나 오프라인이면 이 기기 기록으로 만듦
async function saveFullBackup() {
  flushOpenArchive();
  if (web && navigator.onLine) {
    if (!(await flushToServer())) { alert('서버에 아직 못 올린 변경이 있어 전체 백업을 받지 못했습니다.\n인터넷 연결을 확인하고 다시 눌러 주십시오.'); return; }
    clearTimeout(settingsTimer);
    if (!(await syncSettings())) {
      alert('설정의 서버 반영을 확인하지 못해 전체 백업을 중단했습니다. 연결과 접속 상태를 확인하고 다시 시도해 주세요.');
      return;
    }
    await downloadServerBackup('', '전체백업');
    render();
    return;
  }
  if (!(await loadEverything())) return;
  const lesson = isReviewing() && draftState ? draftState : state;
  download(`중국어노트_전체백업_${today()}.json`, {
    app: 'zh-notepad', version: 2, kind: 'full', savedAt: new Date().toISOString(),
    lesson, library, settings, marks,
  });
  setBackupInfo({ at: Date.now(), snooze: 0 });
  render();
  setStatus(`전체 백업 · 보관 기록 ${library.length}개`);
}
function restoreFullBackup(p) {
  const list = Array.isArray(p.library) ? p.library.filter((x) => x && x.id && x.lesson && x.savedAt) : [];
  const when = String(p.savedAt || '').slice(0, 10).replace(/-/g, '.');
  const label = p.skippedEntries > 0 ? `부분 백업(기록 ${Number(p.skippedEntries)}개 제외)` : '전체 백업';
  if (!confirm(`${when} ${label}을 불러오시겠습니까?\n\n보관 기록 ${list.length}개를 보관함에 합치고, 지금 학습지와 설정을 백업한 것으로 바꿉니다.\n(지금 학습지는 보관함에 남겨 둡니다)`)) return;
  if (isReviewing()) closeReviewSession();
  flushOpenArchive();
  // 보관함: 같은 기록은 더 최근에 저장된 쪽을 남김
  let added = 0;
  for (const e of list) {
    const cur = library.find((x) => x.id === e.id);
    if (cur && cur.savedAt >= e.savedAt) {
      if (cur.savedAt === e.savedAt && !cur.lesson && !archivePending.has(e.id)) cur.lesson = e.lesson;
      continue;
    }
    const base = baseFor(e.id);
    archivePatches.delete(e.id);
    library = [e, ...library.filter((x) => x.id !== e.id)];
    archiveChange(e.id, true, base);
    added++;
  }
  library.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  if (p.lesson && typeof p.lesson === 'object') {
    if (hasContent()) backupLesson(state, '백업 불러오기 전');
    state = normalize(p.lesson);
    observed = '';
    session = { source: 'new', label: '새 학습지', syncable: true };
    ui.mode = 'edit';
    ui.wordOrder = null;
    trackLesson(); // 서버가 있으면 불러온 학습지를 올림
  }
  if (p.settings && typeof p.settings === 'object') settings = p.settings;
  if (p.marks && typeof p.marks === 'object') {
    // 단어 외움 상태: 단어마다 더 나중에 바꾼 쪽
    for (const [k, m] of Object.entries(p.marks)) {
      if (validMark(m) && (!marks[k] || m.at > marks[k].at)) { marks[k] = m; marksPending.add(k); }
    }
    planMarksSync();
  }
  if (marksPulled || (!web && serverChecked) || !onHttp) adoptMarks();
  applyMarks(state);
  settingsChanged();
  if (!(p.skippedEntries > 0)) setBackupInfo({ at: Date.now(), snooze: 0 });
  persist();
  render();
  setStatus(`${label} 불러오기 · 보관 기록 ${added}개 반영`);
}
/* ---------- 서버 백업 (PHP 서버가 있을 때만) ---------- */
// ?backup=now: 지금 서버 기록 전체 · ?backup=날짜: 그날 처음 저장하기 직전 자동 백업 · ?backups=1: 날짜 목록
async function serverGet(query, quiet = false) {
  if (!(await ensureAccess(!quiet))) return null;
  try {
    const res = await fetch(`./api.php?${query}`, { cache: 'no-store', redirect: 'error', headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()) } });
    if (!res.ok || res.headers.get('X-Lesson-API') !== '1') throw Object.assign(new Error(), { status: res.status });
    return await res.json();
  } catch (err) {
    if (err.status === 401) authLost();
    if (!quiet) alert(err.status === 401 ? authErrorText()
      : query === 'backup=now' && err.status === 409 ? '서버 기록을 모두 확인하지 못해 전체 백업을 만들지 않았습니다. 다시 시도해도 같으면 서버 기록을 확인해 주세요.'
      : '서버 백업을 받아오지 못했습니다. 잠시 뒤 다시 시도해 주십시오.');
    return null;
  }
}
async function downloadServerBackup(date, name = '서버백업') {
  setStatus('서버 백업 받는 중…');
  const p = await serverGet(`backup=${date || 'now'}`);
  setStatus(syncText);
  if (!p || p.kind !== 'full') return;
  const partial = p.skippedEntries > 0;
  download(`중국어노트_${partial ? '부분백업' : name}_${date || today()}.json`, p);
  if (!partial) setBackupInfo({ at: Date.now(), snooze: 0 });
  setStatus(`${partial ? '부분 백업' : date ? '서버 백업' : '전체 백업'} · 보관 기록 ${(p.library || []).length}개`);
}
async function restoreServerBackup(date) {
  const p = await serverGet(`backup=${date}`);
  if (!p || p.kind !== 'full') return;
  $('#backupsDialog').close();
  restoreFullBackup({ ...p, savedAt: date }); // 확인 창에 목록과 같은 날짜(한국 시간)가 보이도록
}
async function openServerBackups() {
  const data = await serverGet('backups=1');
  if (!data || !Array.isArray(data.backups)) return;
  const kb = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);
  $('#backupsBody').innerHTML = '<p class="bk-note">날짜마다 처음 저장하기 직전의 서버 기록을 최근 14일치 남겨 둡니다.</p>'
    + (data.backups.length
      ? data.backups.map((b) => `<div class="bk-row"><b>${esc(b.date.replace(/-/g, '.'))}</b><small>${b.partial ? '부분 백업 · ' : ''}${kb(b.size)}</small>`
        + `<button class="mini ghost" data-action="backup-get" data-arg="${esc(b.date)}">받기</button>`
        + `<button class="mini" data-action="backup-restore" data-arg="${esc(b.date)}">불러오기</button></div>`).join('')
      : '<p class="bk-note">아직 자동 백업이 없습니다. 내일부터 하루 한 번 쌓입니다.</p>');
  $('#backupsDialog').showModal();
}
// 어느 학습지·백업에도 없는 듣기 파일(하루 지난 것)과 옛 음성 파일을 서버에서 지움.
// AI 음성 키가 있으면 지금 학습지·보관함에서 읽는 줄을 보내, 그 밖의 AI 음성(14일 동안 안 들은 것)도 지움
async function filesCleanup(btn) {
  if (!confirm('서버에서 쓰지 않는 mp3와 AI 음성을 지울까요?\n다른 기기의 미동기화 기록이나 내려받은 백업에만 남은 파일은 보호되지 않습니다.')) return;
  btn.disabled = true;
  try {
    flushOpenArchive();
    if (!(await flushToServer())) throw new Error('아직 서버에 반영되지 않은 변경이 있습니다');
    const tts = !!(aiInfo?.set || aiInfo?.qwen?.set);
    if (tts && !(await loadAllEntries(true))) throw new Error('보관 기록을 모두 받지 못했습니다');
    const res = await fetch('./api.php?cleanup=1', {
      method: 'POST', cache: 'no-store', redirect: 'error',
      headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()), 'Content-Type': 'application/json' },
      body: JSON.stringify(tts ? { keep: ttsKeepLines() } : {}),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 401) { authLost(); return; }
    if (res.status === 409) throw new Error('모든 기록을 확인하지 못해 아무 파일도 지우지 않았습니다');
    if (!res.ok || !data) throw new Error(String(res.status));
    const msg = data.removed ? `${data.removed}개 · ${fmtSize(data.bytes)} 지움` : '지울 파일 없음';
    btn.textContent = msg;
    alert(data.removed ? `다 지웠습니다. (${msg})` : '지울 파일이 없습니다.');
  } catch (e) {
    btn.disabled = false;
    alert(`정리하지 못했습니다. 잠시 뒤 다시 시도해 주십시오. (${e.message || '연결 실패'})`);
  }
}
/* ---------- 듣기 파일 (PHP 서버가 있을 때만) ----------
   문항마다 파일 하나 (서버 data/audio/<id>, 문항에는 q.audio = { id, name, size, at }).
   접속 답이 필요해 받아서 메모리에서 재생. 재생기는 화면 밖 Audio 하나라 다시 그려도 안 끊김. */
const audioOn = () => web && !SHARE;
const AU_SPEEDS = [0.75, 0.9, 1, 1.25];
const au = new Audio();
au.preload = 'auto';
const player = { id: '', loading: '', request: null, speed: 1, up: null };
const auCache = new Map(); // id → blob URL (최근 8개)
const fmtTime = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
const fmtSize = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);
const newAudioId = () => 'a_' + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
function resetPlayer() {
  au.pause();
  au.removeAttribute('src');
  au.load();
  player.id = '';
}
// 듣기 칸 맨 위: 여러 개 한 번에 올리기 + 올리는 중 표시 (편집 화면)
function audioMulti() {
  if (!audioOn()) return '';
  const u = player.up;
  return `<div class="au-multi no-print">${u
    ? `<span class="au-msg">올리는 중${u.of > 1 ? ` ${u.n}/${u.of}` : ''} · <b class="au-pct">${u.pct}%</b></span>`
    : '<button class="mini ghost" data-action="audio-multi">mp3 여러 개 올리기</button><small>파일 이름 순서대로 빈 문항에 하나씩</small>'}</div>`;
}
function audioBar(q, path, edit) {
  if (!audioOn()) return '';
  const a = q.audio;
  if (!a?.id) return edit && !player.up ? `<button class="mini ghost au-add no-print" data-action="audio-pick" data-arg="${path}">+ mp3</button>` : '';
  return `<div class="au-bar no-print" data-au="${esc(a.id)}">
    <div class="au-ctl">
      <button class="au-play" data-action="audio-play" data-arg="${path}" data-st="play" aria-label="재생"></button>
      <button class="mini ghost" data-action="audio-back" data-arg="${esc(a.id)}"${player.id === a.id ? '' : ' disabled'} title="5초 뒤로">↺ 5초</button>
      <input type="range" class="au-seek" min="0" max="1000" value="0" step="1" aria-label="재생 위치">
      <span class="au-time">0:00</span>
      <select class="au-speed" aria-label="재생 속도">${AU_SPEEDS.map((v) => `<option value="${v}"${v === player.speed ? ' selected' : ''}>${v}×</option>`).join('')}</select>
    </div>
    ${edit ? `<div class="au-file"><small>${esc(a.name || '듣기 파일')}${a.size ? ` · ${fmtSize(a.size)}` : ''}</small>${player.up ? '' : `<button class="mini ghost" data-action="audio-pick" data-arg="${path}">바꾸기</button><button class="mini ghost" data-action="audio-remove" data-arg="${path}">지우기</button>`}</div>` : ''}
  </div>`;
}
// 다시 그리지 않고 재생 상태만 칠함
function paintPlayer() {
  const pct = document.querySelector('#sec-listen .au-pct');
  if (pct && player.up) pct.textContent = `${player.up.pct}%`;
  document.querySelectorAll('#app .au-bar[data-au]').forEach((bar) => {
    const id = bar.dataset.au, mine = id === player.id;
    const btn = bar.querySelector('.au-play');
    btn.dataset.st = player.loading === id ? 'load' : mine && !au.paused ? 'pause' : 'play'; // 모양은 CSS로 그림 (글자 ▶·❚❚는 기기마다 크기가 달라짐)
    btn.setAttribute('aria-label', mine && !au.paused ? '멈춤' : '재생');
    const d = mine ? au.duration : NaN, t = mine ? au.currentTime : 0;
    const back = bar.querySelector('[data-action="audio-back"]');
    if (back) back.disabled = !mine;
    const seek = bar.querySelector('.au-seek');
    if (document.activeElement !== seek) seek.value = Number.isFinite(d) && d > 0 ? Math.round((t / d) * 1000) : 0;
    bar.querySelector('.au-time').textContent = Number.isFinite(d) ? `${fmtTime(t)} / ${fmtTime(d)}` : fmtTime(t);
  });
}
['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'durationchange'].forEach((ev) => au.addEventListener(ev, paintPlayer));
// 다른 학습지로 바꾸거나 그 문항의 파일이 바뀌면 재생을 멈춤
// 이 학습지에서 재생할 수 있는 파일: 듣기 문항 파일 + 끼워 넣은 기능의 녹음
const lessonAudioIds = (L) => [...L.listening.map((q) => q.audio?.id), ...PLUG.audioIds.flatMap((f) => f(L))].filter(Boolean);
function syncPlayer() {
  const req = player.request;
  if (req && !req.current()) {
    req.ctl.abort();
    player.request = null;
    player.loading = '';
  }
  if (player.id && (!audioOn() || !lessonAudioIds(state).includes(player.id))) resetPlayer();
  paintPlayer();
}
function pauseFileAudio() {
  player.request?.ctl.abort();
  player.request = null;
  player.loading = '';
  au.pause();
  paintPlayer();
}
async function audioPlay(path) {
  const q = getPath(state, path), id = (q?.audio || q)?.id; // 듣기 문항(…audio) 또는 파일 정보 자체(말하기 녹음 speak.N.rec)
  if (!id || player.loading === id) return;
  const wasPlaying = player.id === id && !au.paused;
  pauseFileAudio();
  ++speakGen;
  waStop();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (wasPlaying) return;
  if (player.id === id) {
    if (au.paused) au.play().catch(() => {}); else au.pause();
    return;
  }
  let url = auCache.get(id);
  if (!url) {
    const owner = state, ctl = new AbortController();
    const current = () => !ctl.signal.aborted && state === owner && getPath(state, path) === q && (q?.audio || q)?.id === id;
    const req = { current, ctl };
    player.request = req;
    player.loading = id;
    paintPlayer();
    try {
      if (!(await ensureAccess(true)) || !current()) return;
      const res = await fetch(`./api.php?audio=${id}`, { signal: ctl.signal, cache: 'no-store', redirect: 'error', headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()) } });
      if (!res.ok || res.headers.get('X-Lesson-API') !== '1') throw Object.assign(new Error(), { status: res.status });
      const blob = await res.blob();
      if (!current()) return;
      url = URL.createObjectURL(blob);
      auCache.set(id, url);
      if (auCache.size > 8) { const [old, u] = auCache.entries().next().value; if (old !== player.id) { URL.revokeObjectURL(u); auCache.delete(old); } }
    } catch (err) {
      if (!current()) return;
      if (err.status === 401) authLost();
      alert(err.status === 401 ? authErrorText()
        : err.status === 404 ? (path.endsWith('.rec') ? '서버에 이 녹음 파일이 없습니다. 다시 녹음해 주십시오.' : '서버에 이 문항의 듣기 파일이 없습니다. 다시 올려 주십시오.')
        : `${path.endsWith('.rec') ? '녹음' : '듣기'} 파일을 받아오지 못했습니다. 잠시 뒤 다시 시도해 주십시오.\n\n원인: 서버 응답 ${err.status || '없음 (인터넷 연결)'}`);
      return;
    } finally {
      if (player.request === req) {
        player.request = null;
        player.loading = '';
        paintPlayer();
      }
    }
  }
  resetPlayer();
  player.id = id;
  au.src = url;
  au.defaultPlaybackRate = au.playbackRate = player.speed;
  au.play().catch(() => {}); // 아이폰 등에서 막히면 ▶를 한 번 더 누르면 됨
}
const auInput = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.ogg', hidden: true });
document.body.append(auInput);
let auTarget = null; // 한 문항에 올릴 때 그 문항 경로, 여러 개면 null
auInput.addEventListener('change', () => {
  const files = [...(auInput.files || [])];
  auInput.value = '';
  if (!files.length) return;
  if (auTarget) { audioUpload([getPath(state, auTarget)].filter(Boolean), files.slice(0, 1)); return; }
  // 여러 개: 파일 이름 순서(숫자는 숫자대로)로, 파일이 없는 문항에 차례로. 모자라면 문항을 늘림
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const free = state.listening.filter((q) => !q.audio?.id);
  while (free.length < files.length) { const q = blank.listening(); state.listening.push(q); free.push(q); }
  audioUpload(free.slice(0, files.length), files);
});
function pickAudio(path) {
  auTarget = path;
  auInput.multiple = !path;
  auInput.click();
}
// 파일 하나 올리기 → 성공하면 { id, name, size, at }
function sendAudio(file, onPct) {
  const id = newAudioId();
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `./api.php?audio=${id}`);
    xhr.setRequestHeader('X-Lesson-Key', encodeURIComponent(accessKey()));
    xhr.setRequestHeader('X-Audio-Name', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', /^audio\//.test(file.type) ? file.type : 'audio/mpeg');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onPct(Math.min(99, Math.floor((e.loaded / e.total) * 100))); };
    xhr.onerror = () => resolve({ error: '올리지 못했습니다. 연결을 확인하고 다시 시도해 주십시오.' });
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch (e) { /* 호스팅의 오류 페이지 */ }
      const api = xhr.getResponseHeader('X-Lesson-API') === '1';
      if (xhr.status === 200 && api && data?.at) return resolve({ id, name: data.name || file.name, size: data.size, at: data.at });
      if (xhr.status === 401) return resolve({ error: authErrorText(), auth: true });
      const limit = api && /limit (\S+)/.exec(data?.error || '')?.[1];
      resolve({ error: xhr.status === 413
        ? `「${file.name}」(${fmtSize(file.size)})이 이 서버가 받을 수 있는 크기를 넘었습니다${limit ? ` (서버 한도 ${limit})` : ''}.`
        : `「${file.name}」을 올리지 못했습니다 (서버 응답 ${xhr.status}).` });
    };
    xhr.send(file);
  });
}
const dropAudio = (id) => { if (id) fetch(`./api.php?audio=${id}&remove=1`, { method: 'POST', cache: 'no-store', headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()) } }).catch(() => {}); };
async function audioUpload(targets, files) {
  if (player.up || !targets.length || !(await ensureAccess(true))) return;
  const ref = state;
  player.up = { n: 1, of: files.length, pct: 0 };
  render();
  let err = null, ok = 0;
  for (let i = 0; i < files.length && !err; i++) {
    player.up = { n: i + 1, of: files.length, pct: 0 };
    paintPlayer();
    const at = $('#sec-listen .au-msg');
    if (at) at.innerHTML = `올리는 중${files.length > 1 ? ` ${i + 1}/${files.length}` : ''} · <b class="au-pct">0%</b>`;
    const r = await sendAudio(files[i], (p) => { player.up.pct = p; paintPlayer(); });
    if (r.error) { err = r; break; }
    const q = targets[i];
    if (state !== ref || !state.listening.includes(q)) { dropAudio(r.id); break; } // 올리는 사이 다른 학습지를 엶
    q.audio = { id: r.id, name: r.name, size: r.size, at: r.at };
    ok++;
    persist();
  }
  player.up = null;
  render();
  if (err) {
    alert(err.error + (ok ? `\n(앞의 ${ok}개는 올렸습니다)` : ''));
    if (err.auth) authLost();
  }
}
function audioRemove(path) {
  const q = getPath(state, path);
  if (!q?.audio?.id || !confirm('이 문항의 듣기 파일을 지우시겠습니까?')) return;
  if (player.id === q.audio.id) resetPlayer();
  delete q.audio; // 서버 파일은 남김 (되돌리기용). 설정 「서버 파일 정리」로 지움
  persist();
  render();
}
document.addEventListener('input', (e) => {
  if (e.target.id === 'genMine') {
    gen.mine = e.target.value;
    const stale = $('#genFbStale');
    if (stale) stale.hidden = gen.fb?.src === gen.mine;
    const n = [...gen.mine.replace(/\s/g, '')].length, target = gen.item?.part === 'write100' ? 100 : 200;
    const c = $('#genCount');
    if (c) { c.textContent = `${n} / ${target}자`; c.classList.toggle('ok', n >= target); }
    const b = $('[data-action="gen-fb"]');
    if (b && !gen.fbBusy) b.disabled = !has(gen.mine);
    return;
  }
  const bar = e.target.classList?.contains('au-seek') && e.target.closest('.au-bar');
  if (bar && bar.dataset.au === player.id && Number.isFinite(au.duration)) au.currentTime = (e.target.value / 1000) * au.duration;
});
document.addEventListener('change', (e) => {
  if (e.target.matches?.('[data-spkmodel]')) { gen.model = e.target.value || 'auto'; return; }
  if (!e.target.classList?.contains('au-speed')) return;
  player.speed = Number(e.target.value) || 1;
  au.defaultPlaybackRate = au.playbackRate = player.speed;
  document.querySelectorAll('.au-speed').forEach((s) => { s.value = String(player.speed); });
});
/* ---------- 공유 링크 (PHP 서버가 있을 때만) ---------- */
// 학습지마다 링크 하나 (사이트주소/s/코드). 받는 사람은 접속 문구 없이 최신 내용을 읽기만 합니다 (share.php).
let prettyShare = null; // /s/코드 주소가 되는 호스팅인지 (.htaccess)
async function shareUrl(code) {
  if (prettyShare === null) {
    try { prettyShare = (await fetch(`s/${code}`, { method: 'HEAD', cache: 'no-store' })).ok; } catch (_) { prettyShare = false; }
  }
  return new URL(prettyShare ? `s/${code}` : `share.php?t=${code}`, location.href).href;
}
// 서버에서 학습지를 못 찾을 때만 쓰는 예비 사본. 내 답·기록·메모는 빼고 보냅니다.
function shareableLesson(lesson) {
  const own = ['mine', 'attempts', 'lastResult', 'checked', 'wrong', 'grade', 'revealed', 'known', 'from'];
  const strip = (x) => {
    if (Array.isArray(x)) return x.map(strip);
    if (!x || typeof x !== 'object') return x;
    return Object.fromEntries(Object.entries(x).filter(([k]) => !own.includes(k)).map(([k, v]) => [k, strip(v)]));
  };
  const l = strip(JSON.parse(JSON.stringify(lesson)));
  for (const item of Array.isArray(l.writing) ? l.writing : []) {
    if (item && typeof item === 'object') delete item.ai;
  }
  l.memo = '';
  return l;
}
async function serverPost(query, payload) {
  if (!(await ensureAccess(true))) return null;
  try {
    const res = await fetch(`./api.php?${query}`, { method: 'POST', cache: 'no-store', redirect: 'error',
      headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!res.ok || res.headers.get('X-Lesson-API') !== '1') throw Object.assign(new Error(), { status: res.status });
    return await res.json();
  } catch (err) {
    if (err.status === 401) authLost();
    alert(err.status === 401 ? authErrorText() : '서버에 저장하지 못했습니다. 잠시 뒤 다시 시도해 주십시오.');
    return null;
  }
}
// 링크가 따라갈 학습지 id가 없는 예전 학습지: 이미 보관된 기록이 있으면 그 기록의 id에서 만들어
// 보관함에서 같은 기록으로 이어지게 합니다 (새 id를 붙이면 다음 보관 때 기록이 하나 더 생김).
function ensureLid() {
  if (state.meta.lid) return;
  const id = isReviewing() ? reviewSession.id : session.archiveId || sameLessonId(state);
  state.meta.lid = id ? `l_${id.slice(4)}` : newLid();
  const entry = id && library.find((x) => x.id === id);
  if (entry) {
    entry.lid = state.meta.lid;
    if (entry.lesson) entry.lesson.meta.lid = state.meta.lid;
    archiveChange(entry.id, true);
  }
  if (isReviewing()) saveReviewResult(true);
  else trackLesson();
  persist();
}
async function createShare() {
  const lesson = state; // 지금 화면에 보이는 학습지 (단어 학습지·복습 중인 기록 포함)
  if (!lessonHasContent(lesson)) { alert('빈 학습지는 공유할 수 없습니다.'); return; }
  ensureLid();
  const title = (lesson.meta.title || '').trim() || (lesson.meta.kind === 'vocab' ? '단어 학습지' : '학습지');
  const r = await serverPost('share=1', { lid: lesson.meta.lid, title, date: lesson.meta.date || today(), lesson: shareableLesson(lesson) });
  if (r && r.code) openShares(r.code);
}
// 방금 만든 링크만 창으로 보여 줌. 공유한 링크 목록은 설정 → 공유 링크에서 하나씩 관리
async function openShares(fresh) {
  $('#sharesBody').innerHTML = `<div class="share-new"><input class="f" id="shareLink" readonly value="${esc(await shareUrl(fresh))}"><button class="mini key-submit" data-action="share-copy">복사</button></div>
    <p class="bk-note">학습지를 고치면 이 링크에도 바로 반영돼요. 링크 지우기는 설정에서.</p>`;
  const dlg = $('#sharesDialog');
  if (!dlg.open) dlg.showModal();
  $('#shareLink').select();
}
let setSharesHtml = ''; // 설정을 다시 그려도 목록이 사라지지 않게
async function loadSetShares() {
  if (!$('#setShares')) return;
  const data = await serverGet('shares=1', true);
  const el = $('#setShares');
  if (!el) return;
  if (!data || !Array.isArray(data.shares)) { el.innerHTML = '<p class="set-ver">목록을 불러오지 못했어요.</p>'; return; }
  el.innerHTML = setSharesHtml = data.shares.length ? data.shares.map((x) => `<div class="bk-row"><span><b>${esc(x.title || '학습지')}</b> <small>${esc(String(x.date || '').replace(/-/g, '.'))}</small></span>`
      + `<button class="mini ghost" data-action="share-copy" data-arg="${esc(x.code)}">복사</button>`
      + `<button class="mini ghost" data-action="share-remove" data-arg="${esc(x.code)}">지우기</button></div>`).join('')
    : '<p class="set-ver">공유한 학습지가 없어요. 학습지 위 「공유」로 만들어요.</p>';
}
// 공유 창이 떠 있으면 아래 상태 줄이 가려지므로, 누른 「복사」 버튼 글자로 잠깐 알려 줍니다.
async function copyShare(code) {
  const btn = [...document.querySelectorAll('dialog[open] [data-action="share-copy"]')].find((b) => (b.dataset.arg || '') === (code || ''));
  const url = code ? await shareUrl(code) : $('#shareLink').value;
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch (_) {
    const t = document.createElement('textarea'); t.value = url; (document.querySelector('dialog[open]') || document.body).append(t); t.select();
    try { ok = document.execCommand('copy'); } catch (_) {} t.remove();
  }
  if (!ok) { prompt('링크를 복사해 주세요', url); return; }
  if (btn) { btn.textContent = '복사됨'; clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = '복사'; }, 1200); }
  else setStatus('링크를 복사했어요');
}
async function removeShare(code) {
  if (!confirm('이 링크를 지울까요? 받은 사람도 더 볼 수 없게 돼요.')) return;
  if (await serverPost('share=1', { remove: code })) loadSetShares();
}
function loadFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const p = JSON.parse(reader.result);
      if (p && p.app === 'zh-notepad' && p.kind === 'full') { restoreFullBackup(p); return; }
      const data = p && p.lesson ? p.lesson : p;
      if (!data || typeof data !== 'object' || !('words' in data || 'sentences' in data || 'meta' in data)) throw new Error('형식이 다름');
      if (isVocabLesson(data)) { enterVocab(normalize(data), null); setStatus('단어 학습지 파일을 불러왔습니다'); return; }
      const incoming = normalize(data);
      if (hasContent() && !confirm('현재 작업 대신 이 파일을 여시겠습니까?')) return;
      if (isReviewing()) {
        closeReviewSession();
        if (!isArchiveEdit() && hasContent() && session.archivedFp !== fingerprint(state)) saveToLibrary(true);
      }
      flushOpenArchive();
      state = incoming;
      observed = JSON.stringify(state);
      session = { source: 'file', label: '불러온 파일 편집', syncable: false };
      ui.mode = 'edit';
      ui.wordOrder = null;
      baseAt = null;
      dirty = false;
      syncText = localOnlyText;
      persist();
      render();
      setStatus('파일을 불러왔습니다');
    } catch (e) {
      alert('이 사이트에서 저장한 .json 파일이 아니거나 파일이 손상되었습니다.');
    }
  };
  reader.readAsText(file, 'utf-8');
}
// 이지 모드(서버 없음)에서 백업한 지 오래되면 알려 줍니다.
const DAY = 86400000;
function needBackupBar() {
  if (web || !serverChecked || isReviewing() || (!library.length && !hasContent())) return false;
  const b = backupInfo();
  if (!b.since) { setBackupInfo({ since: Date.now() }); return false; }
  const now = Date.now();
  if (b.snooze && now < b.snooze) return false;
  return b.at ? now - b.at > 7 * DAY : now - b.since > 3 * DAY;
}

/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'audio-pick': (arg) => {
    pickAudio(arg);
  },
  'audio-multi': () => {
    pickAudio(null);
  },
  'audio-play': (arg) => {
    audioPlay(arg);
  },
  'audio-back': (id) => {
    if (id && id === player.id) au.currentTime = Math.max(0, au.currentTime - 5);
  },
  'audio-remove': (arg) => {
    audioRemove(arg);
  },
  'save': () => {
    saveNow();
  },
  'save-file': () => {
    saveFile();
  },
  'save-full': () => {
    saveFullBackup();
  },
  'backup-later': () => {
    setBackupInfo({ snooze: Date.now() + 3 * DAY });
    render();
  },
  'load-file': () => {
    $('#fileInput').click();
  },
  'server-backups': () => {
    openServerBackups();
  },
  'backup-get': (arg) => {
    downloadServerBackup(arg);
  },
  'backup-restore': (arg) => {
    restoreServerBackup(arg);
  },
  'share': () => {
    createShare();
  },
  'share-copy': (arg) => {
    copyShare(arg);
  },
  'share-remove': (arg) => {
    removeShare(arg);
  },
  'shares-close': () => {
    $('#sharesDialog').close();
  },
  'files-cleanup': () => {
    filesCleanup($('[data-action="files-cleanup"]'));
  },
  'backups-close': () => {
    $('#backupsDialog').close();
  },
});
