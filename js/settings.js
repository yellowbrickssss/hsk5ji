'use strict';
/* 설정 창 · 앱 버전 · 이 기기 접속 해제 */
/* ---------- 설정 창 ---------- */
function renderSettings() {
  const el = $('#settingsBody');
  if (!el) return;
  const cur = settings.theme === 'custom' && isHex(settings.color) ? 'custom' : (THEMES.find((t) => t[0] === settings.theme) || THEMES[0])[0];
  const sw = THEMES.map(([id, name, c]) => `<button type="button" class="swatch${cur === id ? ' on' : ''}" data-action="set-theme" data-arg="${id}" style="--sw:${c}"><i></i>${name}</button>`).join('');
  const custom = `<label class="swatch${cur === 'custom' ? ' on' : ''}" style="--sw:${isHex(settings.color) ? readableAccent(settings.color) : themeColor()}"><input type="color" data-set="color" value="${isHex(settings.color) ? settings.color : themeColor()}"><i></i>직접</label>`;
  const dd = ddayList().map((d, i) => `<div class="set-row">
      <input class="f" data-set="ddays.${i}.label" value="${esc(d.label)}" placeholder="이름">
      <input class="f" type="date" data-set="ddays.${i}.date" value="${esc(d.date)}">
      <button type="button" class="x" data-action="set-del" data-arg="ddays.${i}" title="삭제">×</button>
    </div>`).join('');
  const qs = quoteList().map((q, i) => `<div class="set-row set-quote">
      <input class="f zh" lang="zh-CN" data-set="quotes.${i}.zh" value="${esc(q.zh)}" placeholder="원문">
      <input class="f" data-set="quotes.${i}.ko" value="${esc(q.ko)}" placeholder="번역">
      <input class="f" data-set="quotes.${i}.src" value="${esc(q.src)}" placeholder="출처">
      <button type="button" class="x" data-action="set-del" data-arg="quotes.${i}" title="삭제">×</button>
    </div>`).join('');
  const tone = [['', '검정', '#161616'], ['light', '화이트', '#ffffff']].map(([id, name, c]) => `<button type="button" class="swatch${(settings.tone || '') === id ? ' on' : ''}" data-action="set-tone" data-arg="${id}" style="--sw:${c}"><i></i>${name}</button>`).join('');
  el.innerHTML = `<section><h4>바탕</h4><div class="swatches">${tone}</div></section>
    <section><h4>포인트 색</h4><div class="swatches">${sw}${custom}</div></section>
    <section><h4>디데이</h4>${dd}<button type="button" class="mini" data-action="set-add" data-arg="ddays">+ 디데이</button></section>
    <section><h4>대사 · 인용</h4>${qs}<button type="button" class="mini" data-action="set-add" data-arg="quotes">+ 문구</button>${ttsOn() ? ' <button type="button" class="mini ghost" data-action="quote-tts">문구 음성 받기</button>' : ''}</section>
    ${web ? `<section><h4>접속 질문 · 답</h4><form class="rekey rekey-q" id="rekeyForm" action="#" autocomplete="on">
      <input type="text" name="username" autocomplete="username" value="我的中文本" hidden readonly>
      <input class="f rekey-question" type="text" id="rekeyQ" maxlength="100" placeholder="새 질문 (예: 처음 키운 강아지 이름은?)" autocomplete="off">
      <input class="f" type="password" id="rekeyNew" autocomplete="new-password" placeholder="새 답">
      <input class="f" type="password" id="rekeyConfirm" autocomplete="new-password" placeholder="답 한 번 더">
      <button type="submit" class="mini">바꾸기</button></form>
      <p class="set-ver" id="rekeyMsg">바꾸면 다른 기기에서는 새 질문이 뜨고, 새 답으로 다시 접속합니다.</p></section>
    <section><h4>이 기기</h4><p class="set-ver">${deviceKeyText()}</p>
      <button type="button" class="mini" data-action="device-signout">이 기기에서 접속 해제</button></section>` : ''}
    ${web ? `<section><h4>공유 링크</h4><div id="setShares">${setSharesHtml || '<p class="set-ver">불러오는 중…</p>'}</div></section>` : ''}
    ${aiSettings()}
    ${ttsSettings()}
    ${web ? `<section><h4>서버 파일 정리</h4><div class="set-line"><span class="lbl">mp3</span>
      <button type="button" class="mini" data-action="files-cleanup">안 쓰는 mp3 지우기</button></div>${aiFilesRow()}
      <p class="set-ver">mp3는 어느 학습지에도 없는 것만 지웁니다</p></section>` : ''}
    <section><h4>앱 버전</h4><p class="set-ver">${APP_VERSION} · 최근 수정 ${APP_UPDATED} · 기기마다 이 값이 같으면 같은 버전입니다</p>
      <p class="set-ver">버그 제보: <a href="mailto:yaobuyao@hsk5ji.study">yaobuyao@hsk5ji.study</a></p>
      <button type="button" class="mini" data-action="app-refresh">최신 버전으로 새로 고침</button></section>`;
  quoteTtsMark();
}
// 문구 음성을 다 받아 두었으면 버튼을 「문구 음성 다시 받기」로
async function quoteTtsMark() {
  const btn = document.querySelector('[data-action="quote-tts"]');
  const lines = btn && quoteLines();
  if (!lines?.length) return;
  try { await fetchLines(lines, { cachedOnly: true }); } catch (e) { return; }
  if (!btn.disabled) { btn.textContent = '문구 음성 다시 받기'; btn.dataset.again = '1'; }
}
// 접속 질문·답 바꾸기 (서버가 있을 때만): 지금 답으로 확인받고 새 질문과 답을 저장합니다.
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'rekeyForm') return;
  e.preventDefault();
  const q = $('#rekeyQ').value.trim(), k = $('#rekeyNew').value, msg = $('#rekeyMsg');
  if (!q) { msg.textContent = '질문을 적어 주십시오.'; $('#rekeyQ').focus(); return; }
  if ([...k.trim()].length < 2) { msg.textContent = '답은 2자 이상으로 정해 주십시오.'; $('#rekeyNew').focus(); return; }
  if ($('#rekeyConfirm').value !== k) { msg.textContent = '두 번 입력한 답이 다릅니다.'; $('#rekeyConfirm').select(); return; }
  if (!(await ensureAccess(true))) return;
  msg.textContent = '바꾸는 중…';
  try {
    const res = await fetch('./api.php?rekey=1', { method: 'POST', cache: 'no-store', redirect: 'error',
      headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()), 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, key: k }) });
    if (res.status === 401) { authLost(); msg.textContent = authErrorText(); return; }
    if (!res.ok) { msg.textContent = res.status === 500 ? '서버에 새 질문을 저장할 수 없습니다. secret.php 쓰기 권한을 확인해 주십시오.' : '바꾸지 못했습니다. 잠시 뒤 다시 시도해 주십시오.'; return; }
  } catch (_) { msg.textContent = '서버에 연결할 수 없습니다.'; return; }
  saveKey(k, keyRemembered());
  $('#rekeyQ').value = $('#rekeyNew').value = $('#rekeyConfirm').value = '';
  msg.textContent = '질문과 답을 바꿨습니다. 다른 기기에서는 새 질문에 새 답으로 다시 접속합니다.';
});
/* ---------- 앱 버전 · 강제 새로 고침 ---------- */
// APP_VERSION·APP_UPDATED는 version.js에 있습니다 (홈과 학습지가 함께 씀).
// 저장해 둔 화면 파일(서비스 워커·캐시)만 지우고 다시 받음. 학습 기록(이 기기 저장)은 그대로.
async function refreshApp() {
  persist();
  try {
    const scope = new URL('./', location.href).href;
    const script = new URL('sw.js', scope).href;
    if ('serviceWorker' in navigator) {
      const r = await navigator.serviceWorker.getRegistration(scope);
      if (r?.scope === scope && [r.installing, r.waiting, r.active].some((w) => w?.scriptURL === script)) await r.unregister();
    }
    const prefix = `zh-notepad:${encodeURIComponent(scope)}:`;
    if (window.caches) for (const k of await caches.keys()) if (k.startsWith(prefix)) await caches.delete(k);
  } catch (e) { /* 지원 안 하는 브라우저 */ }
  const u = new URL(location.href);
  u.searchParams.set('v', Date.now().toString(36));
  location.replace(u.toString());
}
/* ---------- 이 기기 접속 해제 ---------- */
function deviceKeyText() {
  if (!keyRemembered()) return cookieKey() ? '기억 안 함' : '접속 안 됨';
  const left = Math.max(1, KEY_DAYS - Math.floor((Date.now() - Number(lsGet(keyAtKey) || Date.now())) / 86400000));
  return `기억함 · ${left}일 남음`;
}
// 못 올린 내용이 있으면 먼저 올려 보고, 그래도 남으면 확인 창에 알립니다. 지운 뒤 새로 열면 접속 창이 뜹니다.
async function deviceSignOut(btn) {
  persist();
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '서버에 올리는 중…';
  const sent = await flushToServer();
  btn.disabled = false;
  btn.textContent = label;
  const left = !sent || isReviewing();
  const msg = left
    ? '서버에 못 올린 내용이 있습니다. 그래도 지우고 해제할까요?'
    : '접속을 해제하고 이 기기의 기록을 지울까요? 서버 기록은 그대로입니다.';
  if (!confirm(msg)) return;
  wipeDevice();
  location.replace(location.pathname);
}
/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'settings': () => {
    renderSettings();
    if (!$('#settingsDialog').open) $('#settingsDialog').showModal();
    loadAiStatus();
    loadSetShares();
  },
  'set-close': () => {
    $('#settingsDialog').close();
  },
  'set-theme': (arg) => {
    settings.theme = arg;
    settingsChanged(true);
  },
  'set-tone': (arg) => {
    if (arg) settings.tone = arg; else delete settings.tone;
    settingsChanged(true);
  },
  'set-add': (arg) => {
    ownSettingList(arg).push(arg === 'ddays' ? { label: '', date: today() } : { zh: '', ko: '', src: '' });
    settingsChanged(true);
    { const rows = $('#settingsBody').querySelectorAll(`[data-set^="${arg}."]`); if (rows.length) rows[rows.length - (arg === 'ddays' ? 2 : 3)].focus(); }
  },
  'set-del': (arg) => {
    const [key, idx] = splitPath(arg);
    ownSettingList(key).splice(idx, 1);
    settingsChanged(true);
  },
  'app-refresh': () => {
    refreshApp();
  },
  'device-signout': () => {
    deviceSignOut($('[data-action="device-signout"]'));
  },
  'set-reset': () => {
    if (!confirm('테마·디데이·대사를 기본값으로 되돌리시겠습니까?')) return;
    settings = {};
    settingsChanged(true);
  },
});
