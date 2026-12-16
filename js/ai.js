'use strict';
/* AI 도우미 (Gemini) · 문제 만들기 · 사진으로 풀기 */
// 프리노트 AI: 내가 쓴 글이면 첨삭(한국어는 옮기고 중국어는 고침), 옮겨 온 글(가사·기사…)이면 고치지 않고 줄마다 해석.
//  낱말·표현을 눌러 골라 이 노트 「단어」에 넣음. 예전 결과(zh 한 덩어리)도 그대로 보여 줌
let freeSel = new Set();
const FREE_KIND = { mine: 'AI 첨삭', source: 'AI 풀이', mixed: 'AI 풀이·첨삭' };
const freeZh = (d) => (Array.isArray(d.lines) ? aiList(d.lines).map((l) => String(l.zh || '')).join('\n') : String(d.zh || ''));
function freeTokens(zh, seg) {
  const dict = new Set(String(seg || '').split('|').map((x) => x.trim()).filter((x) => x.length > 1));
  return zhTokens(String(zh || ''), dict).map((w) => isHan(w)
    ? `<span class="gw${freeSel.has(w) ? ' on' : ''}" data-action="free-word" data-arg="${esc(w)}">${esc(w)}</span>`
    : esc(w).replace(/\n/g, '<br>')).join('');
}
function aiFreeBox(F) {
  const a = F.ai, d = a.data;
  if (SHARE) return '';
  const lines = Array.isArray(d.lines);
  const body = lines
    ? `<ol class="ai-sents free-lines">${aiList(d.lines).filter((l) => has(l.zh)).map((l, k) => `<li><p class="zh ai-zh" lang="zh-CN">${freeTokens(l.zh, l.seg)}${sayBtn(`free.ai.data.lines.${k}.zh`)}</p>
      ${has(l.ko) ? `<p class="ai-ko">${esc(l.ko)}</p>` : ''}${has(l.note) ? `<p class="ai-st">${esc(l.note)}</p>` : ''}</li>`).join('')}</ol>`
    : `<div class="ai-row"><span class="lbl">중국어로</span><p class="zh ai-zh" lang="zh-CN">${freeTokens(d.zh, d.seg)}${sayBtn('free.ai.data.zh')}</p></div>`;
  const fixes = aiList(d.fixes).map((f) => `<li><span class="zh"><del>${esc(f.from)}</del> → <b>${esc(f.to)}</b></span><small>${esc(f.why)}</small></li>`).join('');
  const better = aiList(d.better).filter((b) => has(b.zh)).map((b, k) => { const z = String(b.zh).trim();
    return `<li><span class="gp zh${freeSel.has(z) ? ' on' : ''}" lang="zh-CN" data-action="free-word" data-arg="${esc(z)}">${esc(z)}</span>${sayBtn(`free.ai.data.better.${k}.zh`)}<small>${esc([b.py, b.ko].filter(has).join(' · '))}</small></li>`; }).join('');
  // AI가 글 종류를 잘못 봤을 때 바꿔서 다시
  const busy = aiBusy.has('free') ? ' disabled' : '';
  const redo = !lines ? '' : [d.kind !== 'source' && ['source', '풀이로 다시'], d.kind !== 'mine' && ['mine', '첨삭으로 다시']].filter(Boolean)
    .map(([m, t]) => `<button class="mini" data-action="ai-ask" data-arg="free|${m}"${busy}>${t}</button>`).join('');
  return `<details class="ai-box no-print" open>${aiHead(a, 'free', FREE_KIND[d.kind] || 'AI 첨삭', a.src !== F.text ? '고치기 전 글 기준' : '')}
    ${has(d.comment) ? `<p class="ai-comment">${nl2br(d.comment)}</p>` : ''}
    ${body}
    ${fixes ? `<div class="ai-row"><span class="lbl">고친 곳</span><ul class="ai-fixes">${fixes}</ul></div>` : ''}
    ${better ? `<div class="ai-row"><span class="lbl">외워 둘 표현</span><ul class="ai-better">${better}</ul></div>` : ''}
    <p class="hint-s free-pick">낱말이나 표현을 눌러 고르면 단어에 넣을 수 있어요 <button class="mini" id="freeWords" data-action="free-words"${freeSel.size ? '' : ' hidden'}>단어 ${freeSel.size}개 넣기</button></p>
    ${redo ? `<div class="wq-tools free-redo">${redo}</div>` : ''}
  </details>`;
}
function freeWord(w) {
  if (freeSel.has(w)) freeSel.delete(w); else freeSel.add(w);
  document.querySelectorAll('#sec-free .gw, #sec-free .gp').forEach((el) => { if (el.dataset.arg === w) el.classList.toggle('on', freeSel.has(w)); });
  const b = $('#freeWords');
  if (b) { b.hidden = !freeSel.size; b.disabled = false; b.textContent = `단어 ${freeSel.size}개 넣기`; }
}
// 고른 낱말·외워 둘 표현 → 이 노트 「단어」 (병음·품사·뜻은 AI가 채움, 실패하면 한자만). 표현은 받은 병음·뜻을 그대로 씀
async function freeAddWords() {
  const host = state, words = [...freeSel].filter((w) => !state.words.some((x) => x.hanzi === w));
  const b = $('#freeWords');
  if (!words.length) { freeSel = new Set(); render(); return; }
  if (!(await ensureAccess(true))) return;
  if (b) { b.disabled = true; b.textContent = '넣는 중…'; }
  const info = {};
  for (const x of aiList(state.free?.ai?.data?.better)) if (has(x.zh) && has(x.py)) info[String(x.zh).trim()] = { py: x.py, pos: '표현', ko: x.ko };
  const ask = words.filter((w) => !info[w]);
  try {
    for (let i = 0; i < ask.length; i += 30) {
      const r = await aiAskFetch({ task: 'words', words: ask.slice(i, i + 30), ctx: freeZh(state.free?.ai?.data || {}), model: 'auto' });
      for (const x of aiList(r.data.items)) if (has(x.w)) info[String(x.w).trim()] = x;
    }
  } catch (err) {
    if (err.status === 401) authLost();
    aiAlert(err, `병음·뜻을 받지 못해 한자만 넣습니다.\n\n${aiErrorText(err)}`);
  }
  for (const x of aiList(state.free?.ai?.data?.better)) { const z = String(x.zh || '').trim(); if (info[z] && !x.py) Object.assign(info[z], { pos: '표현', ko: x.ko || info[z].ko }); }
  if (host !== state) return;
  appendAfterLast(state.words, words.map((w) => { const x = info[w] || {}; return { ...blank.word(), hanzi: w, pinyin: String(x.py || ''), pos: String(x.pos || ''), meaning: String(x.ko || '') }; }));
  relearn(words);
  freeSel = new Set();
  freeOpen.words = true;
  persist();
  render();
  setStatus(`단어 ${words.length}개를 넣었습니다`);
}

/* ---------- AI 도우미 (Gemini · PHP 서버 · 설정에 키를 넣었을 때만) ----------
   키는 서버에만 있고 api.php?ai=…가 대신 부름. 결과는 문항·지문에 저장해 다른 기기에서도 봄. */
const AI_GUIDE = 'https://github.com/yellowbrickssss/hsk5ji/blob/main/AI-학습모드.md';
let aiInfo = null;
const aiBusy = new Set();
const aiBusyAt = new Map(); // 누른 시각 → 버튼에 지난 초를 보여 줌 (기다리는 중인지 알 수 있게)
const aiBusyText = (path) => `AI ${path.startsWith('spk-') ? '만드는' : '보는'} 중… ${Math.round((Date.now() - (aiBusyAt.get(path) || Date.now())) / 1000)}초`;
setInterval(() => document.querySelectorAll('.ai-btn[data-busy]').forEach((b) => { b.textContent = aiBusyText(b.dataset.arg); }), 1000);
const aiOn = () => web && !SHARE && !!aiInfo?.set && !!aiInfo.model;
async function aiFetch(q, payload, wait = 10000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), wait);
  try {
    const headers = { 'X-Lesson-Key': encodeURIComponent(accessKey()) };
    const opts = { signal: ctl.signal, cache: 'no-store', redirect: 'error', headers };
    if (payload) Object.assign(opts, { method: 'POST', body: JSON.stringify(payload), headers: { ...headers, 'Content-Type': 'application/json' } });
    const res = await fetch(`./api.php?ai=${q}`, opts);
    const data = await res.json().catch(() => null);
    if (!res.ok || res.headers.get('X-Lesson-API') !== '1') throw Object.assign(new Error(), { status: res.status, data });
    if (data?.aiFail && data.error === 'Disk full') throw Object.assign(new Error(), { status: 507, data, asked: diskFullAsk() });
    if (data?.aiFail) throw Object.assign(new Error(), { status: 502, data }); // Gemini 오류는 200 + aiFail로 옴
    return data;
  } catch (err) {
    if (err.name === 'AbortError') err.status = 'timeout';
    throw err;
  } finally { clearTimeout(timer); }
}
// 서버 저장 공간이 모자라 음성을 저장하지 못함: 받아 둔 음성을 지울지 한 번 물음 (물었으면 다른 알림은 띄우지 않음)
let diskAsked = false;
function diskFullAsk() {
  if (diskAsked) return true;
  diskAsked = true;
  if (confirm('서버 저장 공간이 부족해 음성을 저장하지 못했습니다.\n\n받아 둔 AI 음성을 모두 지울까요?\n(지운 음성은 다시 누르면 새로 받습니다)'))
    aiFetch('tts-clear', {}, 60000).then((r) => alert(`받아 둔 음성 ${r.removed}개를 지웠습니다.`)).catch(() => {});
  return true;
}
const aiAlert = (err, msg) => { if (!err?.asked) alert(msg); };
async function loadAiStatus() {
  if (!web || SHARE || !accessKey()) return;
  try {
    const was = aiOn();
    aiInfo = await aiFetch('status');
    if (was !== aiOn()) render();
    if ($('#settingsDialog')?.open) renderSettings();
    renderQuote();
    setTimeout(wavSweep, 8000);
  } catch (err) { if (err.status === 401) authLost(); }
}
// 음성 실패 알림에 덧붙이는 서버 기록 (최근 2개)
async function ttsLogText() {
  try {
    const { log } = await aiFetch('log');
    const rows = (log || []).slice(-2).map((e) => {
      const hm = new Date(e.t * 1000).toTimeString().slice(0, 8);
      if (e.s === 'start') return `${hm} ${e.e || 'Gemini'} 요청 시작 (${e.v} · ${e.n}자 · 호스팅 PHP 시간 제한 ${e.lim ? e.lim + '초' : '없음'})`;
      if (e.s === 'done') return `${hm} ${e.e || 'Gemini'} 답 ${e.g || '연결 실패'}${e.m ? ` · ${e.m}` : ''} · ${e.sec}초 걸림`;
      if (e.s === 'fallback') return `${hm} Qwen이 못 받은 ${e.n}줄은 Gemini로`;
      if (e.s === 'split') return `${hm} 줄 나누기가 글자 수와 맞지 않아 ${e.n}줄은 하나씩 다시 받음`;
      if (e.s === 'fatal') return `${hm} PHP 멈춤 (${e.sec}초 뒤): ${e.m}`;
      return '';
    }).filter(Boolean);
    if (!rows.length) return '';
    const last = log[log.length - 1];
    const hint = last.s === 'start' ? `\n→ ${last.e || 'Gemini'} 답을 기다리다 끝나지 못함 (호스팅이 PHP를 멈춘 것으로 보임)` : '';
    return `\n\n서버 기록:\n${rows.join('\n')}${hint}`;
  } catch (e) { return ''; }
}
// AI 오류 알림: 무슨 일 + 원인(어디서 · 코드)
function aiErrorText(err) {
  if (err.status === 401) return authErrorText();
  const [msg, cause] = aiErrorCause(err);
  const detail = err.data?.detail ? `\n${err.data.qwen !== undefined ? 'Qwen' : 'Gemini'} 메시지: ${String(err.data.detail).slice(0, 200)}` : '';
  return `${msg}\n\n원인: ${cause}${detail}`;
}
function aiErrorCause(err) {
  const st = err.status, d = err.data || null, g = d?.gemini, e = d?.error || '';
  if (e === 'TTS cooldown') return ['AI 음성이 대기 중입니다.', `${Math.max(1, Math.ceil(Number(d.retryAfter) / 60))}분 후 다시 시도해 주세요.`];
  if (st === 'timeout') return ['AI 응답이 오지 않았습니다.', '기다리는 시간 안에 서버 답이 없음 (잠시 뒤 다시)'];
  if (!st) return ['서버에 연결하지 못했습니다.', `이 기기의 인터넷 연결이 끊김${err.message ? ` (${String(err.message).slice(0, 80)})` : ''}`];
  if (d?.qwen !== undefined) return qwenErrorCause(d.qwen, e === 'Key check failed');
  if (e === 'Key check failed') return g ? ['Gemini가 이 키를 받지 않았습니다.', `Gemini ${g} · 키가 틀렸거나 쓸 수 없는 키 (AI Studio에서 키를 다시 복사)`]
    : ['키를 확인하지 못했습니다.', '서버가 Gemini에 연결하지 못함 (잠시 뒤 다시)'];
  if (g !== undefined) {
    if (g === 429) return ['Gemini 사용 한도에 걸렸습니다.', 'Gemini 429 · Google이 정한 1분·하루 요청 수를 넘음. 하루 한도는 한국 시간 오후 4~5시에 풀림 (무료 키는 음성이 하루 10번 안팎)'];
    if (g === 400) return ['Gemini가 요청을 거절했습니다.', 'Gemini 400 · 키가 틀렸거나 받을 수 없는 요청 (아래 Gemini 메시지 참고)'];
    if (g === 401 || g === 403) return ['Gemini가 키를 받지 않았습니다.', `Gemini ${g} · 키가 틀렸거나 이 키에 권한이 없음 (설정 → AI 도우미에서 키 확인)`];
    if (g === 404) return ['모델을 찾을 수 없습니다.', 'Gemini 404 · 없어진 모델 (설정 → AI 도우미에서 다른 모델 고르기)'];
    if (g === 503) return ['Gemini가 지금 붐빕니다.', 'Gemini 503 · Google 서버 혼잡 (잠시 뒤 다시)'];
    if (g === 0) return ['서버가 Gemini에 연결하지 못했습니다.', '서버 → Gemini 연결 실패 또는 3분 넘게 답 없음'];
    return ['Gemini가 답을 주지 못했습니다.', `Gemini ${g} · Google 쪽 오류 (잠시 뒤 다시)`];
  }
  if (st === 409 && e === 'TTS not configured') return ['AI 음성이 꺼져 있습니다.', '설정 → 읽어 주기가 「기기 음성」'];
  if (e === 'Disk full') return ['서버 저장 공간이 부족합니다.', '호스팅 용량이 거의 다 차서 음성 파일을 저장하지 못함 (설정 → 음성 지우기)'];
  if (st === 409) return ['AI 도우미가 꺼져 있습니다.', '설정 → AI 도우미에 API 키가 없음'];
  if (st === 429 && e === 'Daily limit') return ['오늘 쓸 수 있는 횟수를 다 썼습니다.', '이 사이트의 하루 제한 (글 1000번 · 음성 3000번, 한국 시간 자정에 풀림)'];
  if (st === 429) return ['요청이 너무 잦습니다.', '이 사이트의 10분 제한 (글 100번 · 음성 300번). 10분쯤 뒤 다시'];
  if (st === 502 && e === 'Empty answer') return ['AI가 빈 답을 보냈습니다.', 'Gemini 답이 비어 있음 (다시 시도)'];
  if (!d && [502, 503, 504].includes(st)) return ['호스팅이 연결을 끊었습니다.', `호스팅 ${st} · 답이 오래 걸려 호스팅이 먼저 끊음 (Gemini 한도와는 무관, 잠시 뒤 다시)`];
  if (!d && st === 500) return ['서버 PHP에서 오류가 났습니다.', '호스팅 500 · PHP 실행 오류 (메모리·시간 제한 등)'];
  return ['AI 답을 받지 못했습니다.', `서버 ${st}${e ? ` · ${e}` : ''}`];
}
// Qwen(DashScope) 오류. 코드·메시지는 aiErrorText가 「Qwen 메시지」로 덧붙임
function qwenErrorCause(q, keyCheck) {
  if (q === 401 || q === 403) return ['Qwen이 이 키를 받지 않았습니다.', `Qwen ${q} · 키가 틀렸거나 싱가포르 리전 키가 아님 (Model Studio에서 키를 다시 복사)`];
  if (keyCheck && q) return ['Qwen이 이 키로 읽지 못했습니다.', `Qwen ${q} · 키는 맞아도 쓸 수 없는 상태 (아래 Qwen 메시지 참고)`];
  if (q === 429) return ['Qwen 사용 한도에 걸렸습니다.', 'Qwen 429 · 1분 요청 수나 무료 사용량을 넘음 (잠시 뒤 다시)'];
  if (q === 400) return ['Qwen이 요청을 거절했습니다.', 'Qwen 400 · 받을 수 없는 요청이거나 잔액·권한 문제 (아래 Qwen 메시지 참고)'];
  if (q === 0) return ['서버가 Qwen에 연결하지 못했습니다.', '서버 → Alibaba Cloud 연결 실패 또는 1분 넘게 답 없음'];
  return ['Qwen이 답을 주지 못했습니다.', `Qwen ${q} · Alibaba Cloud 쪽 오류 (잠시 뒤 다시)`];
}
// 설정 창 한 줄용
const aiErrorLine = (err) => { if (err.status === 401) return authErrorText(); const [m, c] = aiErrorCause(err); return `${m} 원인: ${c}`; };
// 호스팅이 끊거나(5xx) 서버가 만드는 중(202)이면 10초 뒤 다시 물음 (최대 약 5분).
// 처음 요청은 again: 서버에 저장된 예전 답 대신 새로 받음. 다시 묻는 요청은 만들어 둔 답을 받음.
async function aiAskFetch(payload) {
  const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
  for (let n = 0; ; n++) {
    let r;
    try { r = await aiFetch('ask', n ? payload : { ...payload, again: true }, 150000); } catch (err) {
      const hostCut = !err.data && (!err.status || err.status === 'timeout' || [502, 503, 504].includes(err.status));
      if (!hostCut || n >= 30) throw err;
      await nap(10000);
      continue;
    }
    if (!r?.busy) return r;
    if (n >= 30) throw Object.assign(new Error('서버가 5분 넘게 만드는 중'), { status: 'timeout' });
    await nap(10000);
  }
}
// 답지 없는 문항: 「AI 풀이」 → 정답(q.answer)과 풀이(q.aiSolve). 정답 옆에 (AI) 표시, ×로 되돌림.
const isListenPath = (p) => p.startsWith('listening.');
function solvePayload(path, q) {
  const listen = isListenPath(path);
  const P = listen ? null : getPath(state, path.replace(/\.questions\.\d+$/, ''));
  return { task: 'solve', type: q.type === 'ox' ? 'ox' : 'choice', ctxKind: listen ? '듣기 대본' : '독해 지문',
    ctx: listen ? q.script : P?.passage, question: listen ? q.question : q.q, options: q.type === 'ox' ? [] : q.options };
}
function solveText(d) {
  const wrong = aiList(d.wrong).filter((w) => has(w.why)).map((w) => `${w.opt}: ${w.why}`).join('\n');
  return [has(d.evidence) ? `근거: ${d.evidence}` : '', d.explain, wrong, d.sure === 'low' ? '(AI가 확신하지 못함)' : ''].filter(has).join('\n');
}
// AI 요청 종류: 경로로 고름. { item, need(없으면 알림), skip(조용히 그만), src, payload, save(r), clear(), box(결과 칸) }
// 끼워 넣은 기능(말하기 등)은 PLUG.ai에 같은 모양을 돌려주는 함수를 넣음
function aiJob(path, mode) {
  for (const f of PLUG.ai) { const j = f(path); if (j) return j; }
  const model = path.endsWith('|model'), free = path === 'free';
  const solve = /\.questions\.\d+$/.test(path) || /^listening\.\d+$/.test(path);
  const item = getPath(state, path.replace(/\|model$/, ''));
  if (!item) return null;
  const keep = (src) => (r) => { item.ai = { at: r.at, model: r.model, src, data: r.data }; };
  if (model) return {
    item, src: '', box: null,
    payload: { task: 'model', kind: [item.label, item.guide].filter(has).join(' · '), target: item.target || 0, prompt: item.prompt, hints: item.hints },
    save: (r) => { item.answer = String(r.data.answer || '').trim(); item.aiAns = { at: r.at, model: r.model, ko: r.data.ko || '', points: aiList(r.data.points) }; },
    clear: () => { if (item.aiAns) { item.answer = ''; item.revealed = false; delete item.aiAns; } },
  };
  if (solve) return {
    item, src: String(item.passage ?? ''), box: null, payload: solvePayload(path, item),
    save: (r) => { item.answer = r.data.answer; item.aiSolve = { at: r.at, model: r.model, text: solveText(r.data) }; },
    clear: () => { if (item.aiSolve) { item.answer = ''; delete item.aiSolve; } else delete item.ai; },
  };
  const clear = () => { delete item.ai; };
  if (free) {
    const src = String(item.text ?? '');
    return { item, src, box: '.ai-box', need: has(src) ? '' : '먼저 글을 써 주세요.', payload: { task: 'free', mine: src, ...(mode ? { mode } : {}) },
      save: (r) => { keep(src)(r); freeSel = new Set(); }, clear }; // 새 결과: 고른 낱말 비움
  }
  if (path.startsWith('writing.')) {
    const src = String(item.mine ?? '');
    return { item, src, box: '.ai-box', save: keep(src), clear,
      payload: { task: 'write', kind: [item.label, item.guide].filter(has).join(' · '), target: item.target || 0, prompt: item.prompt, hints: item.hints, mine: src } };
  }
  const src = String(item.passage ?? '');
  return { item, src, box: '.ai-box', save: keep(src), clear, payload: { task: 'read', title: item.title, passage: src } };
}
async function aiAsk(path) {
  const mode = path.match(/^free\|(mine|source)$/)?.[1]; // 프리노트: 글 종류를 정해서 다시
  if (mode) path = 'free';
  if (aiBusy.has(path) || !(await ensureAccess(true))) return;
  const host = state, job = aiJob(path, mode);
  if (!job || job.skip) return;
  if (job.need) { alert(job.need); return; }
  aiBusy.add(path);
  aiBusyAt.set(path, Date.now());
  render();
  let done = false;
  try {
    const r = await aiAskFetch(job.payload);
    done = true;
    job.save(r);
    if (host === state) persist();
  } catch (err) {
    if (err.status === 401) authLost();
    aiAlert(err, aiErrorText(err));
  } finally {
    aiBusy.delete(path);
    aiBusyAt.delete(path);
    render();
    // 결과 칸이 보이게 (휴대폰에서 아래로 밀려 안 보일 때)
    if (done && job.box) document.querySelector(`[data-action="ai-ask"][data-arg="${path}"]`)?.closest('.wq, .sec')?.querySelector(job.box)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
const aiAt = (a) => { const d = new Date(a.at); return Number.isFinite(+d) ? `${d.getMonth() + 1}.${d.getDate()} ${d.toTimeString().slice(0, 5)}` : ''; };
const aiList = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
function aiBtn(path, label) {
  if (!aiOn()) return '';
  const busy = aiBusy.has(path);
  return `<button class="mini ai-btn" data-action="ai-ask" data-arg="${path}"${busy ? ' disabled data-busy="1"' : ''}>${busy ? aiBusyText(path) : label}</button>`;
}
function aiHead(a, path, title, stale) {
  return `<summary><b>${title}</b><small>${esc(aiAt(a))} · ${esc(a.model || '')}${stale ? ` · <em>${stale}</em>` : ''}</small></summary>
    <button class="x ai-x" data-action="ai-clear" data-arg="${path}" title="AI 결과 지우기">×</button>`;
}
// 쓰기 첨삭 결과
function aiWriteBox(w, i, now = w.mine) {
  const a = w.ai;
  if (!a?.data || SHARE) return '';
  const d = a.data, path = i === 'free' ? 'free' : `writing.${i}`;
  const fixes = aiList(d.fixes).map((f) => `<li><span class="zh"><del>${esc(f.from)}</del> → <b>${esc(f.to)}</b></span><small>${esc(f.why)}</small></li>`).join('');
  const better = aiList(d.better).map((b, k) => `<li><span class="zh" lang="zh-CN">${esc(b.zh)}</span>${sayBtn(`${path}.ai.data.better.${k}.zh`)}<small>${esc(b.ko)}</small></li>`).join('');
  return `<details class="ai-box no-print" open>${aiHead(a, path, 'AI 첨삭', a.src !== now ? '고치기 전 글 기준' : '')}
    ${has(d.comment) ? `<p class="ai-comment">${nl2br(d.comment)}</p>` : ''}
    ${has(d.corrected) ? `<div class="ai-row"><span class="lbl">고친 글</span><p class="zh ai-zh" lang="zh-CN">${nl2br(d.corrected)}${sayBtn(`${path}.ai.data.corrected`)}</p></div>` : ''}
    <div class="ai-row"><span class="lbl">고친 곳</span>${fixes ? `<ul class="ai-fixes">${fixes}</ul>` : '<p class="muted">틀린 곳 없음</p>'}</div>
    ${better ? `<div class="ai-row"><span class="lbl">더 좋은 표현</span><ul class="ai-better">${better}</ul></div>` : ''}
  </details>`;
}
// AI 모범답안의 해석·외울 표현 (모범답안을 펼쳤을 때만)
function aiAnsNote(w, i) {
  const a = w.aiAns;
  if (!a || !w.revealed || !has(w.answer) || SHARE) return '';
  const x = `<button class="x ai-x" data-action="ai-clear" data-arg="writing.${i}|model" title="AI 모범답안 지우기">×</button>`;
  const pts = aiList(a.points).map((b, k) => `<li><span class="zh" lang="zh-CN">${esc(b.zh)}</span>${sayBtn(`writing.${i}.aiAns.points.${k}.zh`)}<small>${esc(b.ko)}</small></li>`).join('');
  return `<details class="ai-box no-print" open><summary><b>AI 모범답안</b><small>${esc(aiAt(a))} · ${esc(a.model || '')}</small></summary>${x}
    ${has(a.ko) ? `<div class="ai-row"><span class="lbl">해석</span><p class="ai-comment">${nl2br(a.ko)}</p></div>` : ''}
    ${pts ? `<div class="ai-row"><span class="lbl">외울 표현</span><ul class="ai-better">${pts}</ul></div>` : ''}
  </details>`;
}
// 독해 문장 풀이 결과
function aiReadBox(R, base) {
  const a = R.ai;
  if (!a?.data || SHARE) return '';
  const d = a.data;
  const rows = aiList(d.sentences).map((s, k) => {
    const words = aiList(s.words).map((x) => `<span class="ai-word"><b class="zh" lang="zh-CN">${esc(x.w)}</b> ${esc(x.py)} · ${esc(x.ko)}</span>`).join('');
    return `<li><p class="zh ai-zh" lang="zh-CN">${esc(s.zh)}${sayBtn(`${base}.ai.data.sentences.${k}.zh`)}</p>
      <p class="ai-ko">${esc(s.ko)}</p>
      ${has(s.structure) ? `<p class="ai-st">${nl2br(s.structure)}</p>` : ''}
      ${words ? `<p class="ai-words">${words}</p>` : ''}</li>`;
  }).join('');
  // 덩어리 표현은 보여 주기만 (직접 쓴 학습지: 단어는 손으로 옮겨 적음)
  const phr = aiList(d.phrases).filter((p) => has(p.zh)).map((p, k) => `<li><span class="zh" lang="zh-CN">${esc(p.zh)}</span>${sayBtn(`${base}.ai.data.phrases.${k}.zh`)}<small>${esc([p.py, p.ko].filter(has).join(' · '))}</small></li>`).join('');
  return `<details class="ai-box no-print" open>${aiHead(a, base, 'AI 문장 풀이', a.src !== R.passage ? '지문을 고치기 전 기준' : '')}
    ${has(d.gist) ? `<p class="ai-comment"><span class="lbl">요지</span>${esc(d.gist)}</p>` : ''}
    <ol class="ai-sents">${rows}</ol>
    ${phr ? `<div class="ai-row"><span class="lbl">덩어리 표현</span><ul class="ai-better">${phr}</ul></div>` : ''}
  </details>`;
}
// AI 읽어 주기 (설정에서 Gemini 또는 Qwen을 골랐을 때). 소리는 줄마다 서버에 저장 (막 받은 wav는 이 기기에서 32kbps mp3로 바꿔 다시 올림).
// 실패하면 기기 음성으로 읽고 한 번만 알림. 재생기는 Web Audio 하나(wa): 하나를 누르면 앞의 것이 멈춤.
const ttsOn = () => web && !SHARE && !!aiInfo?.tts; // Qwen만 켜도 됨 (Gemini 키와 따로)
const ttsName = () => (aiInfo?.tts === 'qwen' ? 'Qwen' : 'Gemini');
const wa = { ctx: null, src: null, buf: null, key: '', at: 0, off: 0, playing: false };
const waCtx = () => (wa.ctx = wa.ctx || new (window.AudioContext || window.webkitAudioContext)());
function waStop() {
  if (wa.src) { wa.src.onended = null; try { wa.src.stop(); } catch (e) { /* 이미 끝남 */ } }
  wa.src = null;
  wa.playing = false;
  if (typeof paintTtsAll === 'function') paintTtsAll();
}
// 아이폰 사파리는 소리 장치(AudioContext)를 누른 그 순간에만 켜 줍니다. 음성을 받은 뒤(await 뒤)에 켜면 막혀 소리가 나지 않으므로
// ▶를 누르자마자 부르는 beginTtsPlayback에서 미리 켜 둡니다. ('interrupted': 전화·다른 앱 소리로 멈춘 상태)
function waWake() {
  const ctx = waCtx();
  if (ctx.state !== 'running') ctx.resume().catch(() => { /* 누른 순간이 아니면 거절될 수 있음 → 다음 ▶에서 다시 */ });
  return ctx;
}
function beginTtsPlayback() {
  const ticket = ++speakGen;
  pauseFileAudio();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  waStop();
  waWake();
  return ticket;
}
async function waPlay(buf, key, from = 0, dur, rate = 1) {
  const ticket = beginTtsPlayback();
  const ctx = waCtx();
  if (ctx.state !== 'running') await ctx.resume();
  if (ticket !== speakGen) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  // 앞뒤 10ms 페이드 (자른 곳 「지직」 방지)
  const amp = ctx.createGain(), t = ctx.currentTime, len = (dur ?? buf.duration - from) / rate, f = Math.min(0.01, len / 4);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(1, t + f);
  amp.gain.setValueAtTime(1, t + Math.max(f, len - f));
  amp.gain.linearRampToValueAtTime(0, t + len);
  src.connect(amp).connect(ctx.destination);
  src.onended = () => { if (wa.src === src) { wa.src = null; wa.playing = false; wa.off = 0; paintTtsAll(); } };
  src.start(0, from, dur);
  Object.assign(wa, { src, buf, key, at: ctx.currentTime - from, off: from, playing: true });
  paintTtsAll();
  return src;
}
function waPause() {
  if (!wa.playing) return;
  wa.off = wa.ctx.currentTime - wa.at;
  waStop();
}
let lameLoad = null;
const loadLame = () => (lameLoad = lameLoad || new Promise((ok, no) => {
  const s = Object.assign(document.createElement('script'), { src: 'lame.min.js', onload: () => ok(window.lamejs), onerror: no });
  document.head.append(s);
}));
function toMp3(lame, buf) {
  const d = buf.getChannelData(0), pcm = new Int16Array(d.length);
  for (let i = 0; i < d.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(d[i] * 32767)));
  const enc = new lame.Mp3Encoder(1, buf.sampleRate, 32), out = [];
  for (let i = 0; i < pcm.length; i += 1152) { const b = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (b.length) out.push(b); }
  out.push(enc.flush());
  return new Blob(out, { type: 'audio/mpeg' });
}
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
async function saveMp3(list) { // [{ line, buf }]
  try {
    const lame = await loadLame();
    const items = [];
    for (const { line, buf } of list) items.push({ line, d: b64(new Uint8Array(await toMp3(lame, buf).arrayBuffer())) });
    for (let i = 0; i < items.length; i += 40) await aiFetch('tts-save', { items: items.slice(i, i + 40) }, 60000);
  } catch (e) { /* 다음에 다시 바꿈 */ }
}
// 서버에 wav로 남은 소리(받는 도중 닫혔거나 오류)를 앱이 열릴 때 조용히 mp3로 바꿔 올림. 한 번 열 때 최대 80개
let wavSweeping = false;
async function wavSweep() {
  if (wavSweeping || !ttsOn()) return;
  wavSweeping = true;
  try {
    const lame = await loadLame(), ctx = waCtx();
    for (let round = 0; round < 20; round++) {
      const r = await aiFetch('tts-wavs', {}, 60000);
      if (!r?.items?.length) break;
      const items = [];
      for (const it of r.items) {
        const bytes = Uint8Array.from(atob(it.d), (c) => c.charCodeAt(0));
        const buf = quietGaps(await ctx.decodeAudioData(bytes.buffer));
        items.push({ h: it.h, d: b64(new Uint8Array(await toMp3(lame, buf).arrayBuffer())) });
      }
      await aiFetch('tts-save', { items }, 60000);
      if (r.left <= items.length) break;
    }
  } catch (e) { /* 다음에 열 때 다시 */ }
  wavSweeping = false;
}
const lineBufs = new Map(); // 줄 → AudioBuffer (최근 400개)
// 줄들의 소리 → AudioBuffer. 서버에 없는 줄은 묶음씩 받게 하고(202) 남은 수를 onMore로 알림.
const ttsWaitText = (n) => typeof n === 'number' ? `받는 중… ${n}개 남음` : `${ttsName()}가 만드는 중…`;
// 학습지 단어의 병음을 성조 참고로 함께 보냄 (그 줄에 나오는 단어만)
function ttsPinyin(lines) {
  const all = lines.join('\n'), seen = new Set();
  return lessonWords(state).filter((w) => has(w?.hanzi) && has(w?.pinyin) && !seen.has(w.hanzi) && seen.add(w.hanzi) && all.includes(String(w.hanzi).trim()))
    .slice(0, 40).map((w) => [String(w.hanzi).trim(), String(w.pinyin).trim()]);
}
async function fetchLines(lines, { cachedOnly = false, onMore } = {}) {
  const want = [...new Set(lines)].filter((l) => !lineBufs.has(l));
  if (want.length) {
    let r, cut = 0, last = Infinity;
    const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
    for (;;) {
      try {
        r = await aiFetch('tts', { lines: want, cachedOnly, py: cachedOnly ? undefined : ttsPinyin(want) }, 100000);
      } catch (err) {
        // 호스팅이 끊어도 서버는 계속 만듦 → 20초 뒤 다시 물음
        const hostCut = !err.data && (!err.status || err.status === 'timeout' || [502, 503, 504].includes(err.status));
        if (cachedOnly || !hostCut || ++cut > 12) throw err;
        onMore?.('만드는 중');
        await nap(20000);
        continue;
      }
      if (r?.items) break;
      if (!r?.more) throw new Error();
      if (!r.busy && r.more < last) { last = r.more; cut = 0; } // 줄어드는 동안은 기다린 횟수를 다시 셈
      onMore?.(r.busy ? '만드는 중' : r.more);
      if (r.busy) { if (++cut > 60) throw Object.assign(new Error('서버가 10분 넘게 만드는 중'), { status: 'timeout' }); await nap(10000); }
    }
    const ctx = waCtx(), fresh = [];
    for (let k = 0; k < want.length; k++) {
      const it = r.items[k];
      const bytes = Uint8Array.from(atob(it.d), (c) => c.charCodeAt(0));
      const buf = quietGaps(await ctx.decodeAudioData(bytes.buffer));
      lineBufs.set(want[k], buf);
      if (it.t === 'wav') fresh.push({ line: want[k], buf });
    }
    while (lineBufs.size > 400) lineBufs.delete(lineBufs.keys().next().value);
    if (fresh.length) saveMp3(fresh);
  }
  return lines.map((l) => lineBufs.get(l));
}
// 잡음 정리: 0.1초 넘는 쉼은 0으로, 쉼 속 짧은 「파밧」·줄 끝에 묻은 옆 줄 조각·끝 「딸깍」을 지움 (말소리는 그대로)
function quietGaps(buf) {
  const d = buf.getChannelData(0), win = Math.round(buf.sampleRate * 0.01);
  const rms = [];
  for (let o = 0; o + win <= d.length; o += win) { let e = 0; for (let j = o; j < o + win; j++) e += d[j] * d[j]; rms.push(Math.sqrt(e / win)); }
  const quiet = Math.max(0.004, Math.max(...rms) * 0.04);
  const gate = (a, b) => { // 프레임 a~b(끝 제외)를 조용히
    const s0 = a * win, s1 = Math.min(d.length, b * win);
    for (let j = s0; j < s1; j++) d[j] = 0;
    for (let k = 1; k <= win; k++) { const g = k / win; if (s0 - k >= 0) d[s0 - k] *= g; if (s1 - 1 + k < d.length) d[s1 - 1 + k] *= g; }
  };
  let st = -1;
  rms.forEach((v, k) => {
    if (v < quiet) { if (st < 0) st = k; }
    else { if (st >= 0 && k - st >= 10) gate(st, k); st = -1; }
  });
  if (st >= 0 && rms.length - st >= 10) gate(st, rms.length);
  const loud = rms.map((v) => v >= quiet);
  const zcr = (a, b) => { let z = 0; for (let j = a * win + 1; j < Math.min(d.length, b * win); j++) if ((d[j] >= 0) !== (d[j - 1] >= 0)) z++; return z / Math.max(1, (b - a) * win); };
  const calm = (a, b) => { for (let k = Math.max(0, a); k < Math.min(rms.length, b); k++) if (loud[k]) return false; return true; };
  // 말소리보다 훨씬 크고 지글거리는 짧은 소리 (영교차가 많음)
  const med = rms.filter((v, k) => loud[k]).sort((a, b) => a - b)[Math.floor(loud.filter(Boolean).length / 2)] || quiet;
  for (let k = 0; k < rms.length;) {
    if (!loud[k]) { k++; continue; }
    let e = k;
    while (e < rms.length && loud[e]) e++;
    if (e - k <= 20 && Math.max(...rms.slice(k, e)) > med * 3.5 && zcr(k, e) > 0.12) { gate(k, e); loud.fill(false, k, e); }
    k = e;
  }
  for (let k = 0; k < rms.length;) {
    if (!loud[k]) { k++; continue; }
    let e = k;
    while (e < rms.length && loud[e]) e++;
    const n = e - k;
    // 쉼 속 짧은 소리, 또는 줄 끝·처음에 잘린 채 붙은 옆 줄 조각
    const cutEdge = (e >= rms.length && k > 0 && calm(k - 15, k)) || (k === 0 && e < rms.length && calm(e, e + 15));
    if ((n <= 25 && calm(k - 15, k) && calm(e, e + 15) && (n <= 8 || zcr(k, e) > 0.35)) || (cutEdge && n <= 30)) { gate(k, e); loud.fill(false, k, e); }
    k = e;
  }
  // 끝 0.08초 페이드아웃 뒤는 비움, 처음 0.02초 페이드인
  let lastL = loud.lastIndexOf(true), firstL = loud.indexOf(true);
  if (lastL >= 0) {
    const end = Math.min(d.length, (lastL + 1) * win), fo = Math.min(Math.round(buf.sampleRate * 0.08), end);
    for (let j = 0; j < fo; j++) d[end - 1 - j] *= 0.5 - 0.5 * Math.cos(Math.PI * j / fo);
    d.fill(0, end);
    const st0 = firstL * win, fi = Math.round(buf.sampleRate * 0.02);
    d.fill(0, 0, st0);
    for (let j = 0; j < fi && st0 + j < d.length; j++) d[st0 + j] *= j / fi;
  }
  return buf;
}
// 여러 줄을 0.5초 쉼으로 이음
function joinBufs(bufs) {
  const ctx = waCtx(), sr = bufs[0].sampleRate, gap = Math.round(sr * 0.5);
  const out = ctx.createBuffer(1, bufs.reduce((n, b) => n + Math.round(b.duration * sr) + gap, 0), sr);
  const d = out.getChannelData(0);
  let at = 0;
  const fade = Math.round(sr * 0.012);
  for (const b of bufs) {
    const n = Math.round(b.duration * sr);
    d.set(b.getChannelData(0).subarray(0, n), at);
    for (let k = 0; k < Math.min(fade, n / 2); k++) { const g = k / fade; d[at + k] *= g; d[at + n - 1 - k] *= g; }
    at += n + gap;
  }
  return out;
}
let gTtsWarned = false;
// 음성을 받지 못함 → 기기 음성으로 읽는다고 알림 (원인 + 서버 기록). Once: 한 번 알린 뒤로는 조용히
// Gemini 음성 한도(429)면 Qwen 함께 쓰기를 권함
const QWEN_TIP = '\n\n음성 한도에 자주 걸리면 설정 → 읽어 주기에서 Qwen3-TTS를 함께 쓰세요. Qwen이 먼저 읽고, 안 되는 줄만 Gemini가 읽습니다.';
async function ttsFailAlert(err, what = '') {
  const tip = err.data?.gemini === 429 && aiInfo?.tts !== 'qwen' ? QWEN_TIP : '';
  aiAlert(err, `${ttsName()} 음성을 받지 못해 기기 음성으로 ${what}읽습니다.\n\n${aiErrorText(err)}${tip}${await ttsLogText()}`);
}
function ttsFailOnce(err) {
  if (gTtsWarned) return;
  gTtsWarned = true;
  ttsFailAlert(err);
}
// 글 하나 (▶ 지문 듣기)
async function geminiSpeak(text, rate, gen) {
  waStop();
  let bufs;
  const t0 = Date.now();
  try { bufs = await fetchLines([text]); } catch (err) {
    if (err.status === 401) { authLost(); return true; }
    ttsFailOnce(err);
    return false;
  }
  if (gen !== speakGen) return true; // 그사이 다른 ▶를 누름
  ttsReadyAlert(t0);
  waPlay(bufs[0], 'say', 0, undefined, rate < 0.85 ? rate / 0.9 : 1); // 「천천히」만 느리게
  return true;
}
const aiLine = (t) => zhOnly(t).replace(/…+|\.{2,}/g, '，').trim();
async function aiGroupSay(dataPath, arg) {
  const d = getPath(state, dataPath) || {}, text = aiLine(getPath(state, arg));
  if (!has(text)) return;
  const lines = [...aiList(d.sentences), ...aiList(d.lines), ...aiList(d.phrases), ...aiList(d.better)].map((x) => aiLine(x.zh)).filter(has);
  const gen = beginTtsPlayback();
  const t0 = Date.now();
  try { await fetchLines(lines.includes(text) ? lines : [text]); } catch (err) {
    if (err.status === 401) { authLost(); return; }
    ttsFailOnce(err);
    if (gen === speakGen) speak(text, false, 0.9, true);
    return;
  }
  if (gen !== speakGen) return;
  ttsReadyAlert(t0);
  waPlay(lineBufs.get(text), 'say', 0);
}
// 3초 넘게 걸렸으면 갑자기 소리 나지 않게 알린 뒤 읽음
const ttsReadyAlert = (t0) => { if (Date.now() - t0 > 3000) alert(`${ttsName()} 음성이 준비됐습니다.\n확인을 누르면 읽습니다.`); };
// 단어 전체 듣기: 단어마다 「단어。예문。」 한 줄, 원래 순서로
let ttsAllLoading = '';
function wordLine(w) {
  const parts = [['hanzi', zhOnly(w.hanzi).replace(/[\/／]|…+|\.{2,}/g, '，')], ['example', zhOnly(w.example)]]
    .map(([k, t]) => [k, t.replace(/[。.!?！？\s]+$/, '')]).filter(([, t]) => has(t));
  return { line: parts.map(([, t]) => t).join('。') + '。', kinds: parts.map(([k]) => k) };
}
function wordsReadText() {
  const lines = state.words.filter((w) => has(w.hanzi)).slice(0, 300).map((w) => wordLine(w).line);
  return { lines, text: lines.join('\n'), n: lines.length };
}
const ttsAllPlaying = () => wa.playing && wa.key === 'all:' + wordsReadText().text;
function ttsAllLabel() {
  return ttsAllLoading || (ttsAllPlaying() ? '❚❚ 멈춤' : '▶ 전체 듣기');
}
function ttsAllBtn() {
  if (!ttsOn() || !wordsReadText().n) return '';
  return `<button class="mini tts-all" data-action="tts-all"${ttsAllLoading ? ' disabled' : ''}>${esc(ttsAllLabel())}</button>`;
}
function paintTtsAll() { document.querySelectorAll('.tts-all').forEach((b) => { b.textContent = ttsAllLabel(); b.disabled = !!ttsAllLoading; }); }
async function ttsAll() {
  const { lines, text } = wordsReadText();
  const key = 'all:' + text;
  if (!lines.length || ttsAllLoading) return;
  if (wa.key === key && wa.buf) { // 같은 목록: 멈춤 / 이어서
    if (wa.playing) waPause(); else waPlay(wa.buf, key, wa.off);
    return;
  }
  const gen = beginTtsPlayback();
  const t0 = Date.now();
  let bufs;
  ttsAllLoading = '받는 중…';
  paintTtsAll();
  try {
    bufs = await fetchLines(lines, { onMore: (n) => { ttsAllLoading = ttsWaitText(n); paintTtsAll(); } });
  } catch (err) {
    if (err.status === 401) authLost();
    aiAlert(err, aiErrorText(err) + (err.status === 401 ? "" : await ttsLogText()));
    return;
  } finally {
    ttsAllLoading = '';
    paintTtsAll();
  }
  if (gen !== speakGen) return;
  ttsReadyAlert(t0);
  waPlay(joinBufs(bufs), key, 0);
}
// 듣기 문항 (mp3 없는 것): 「男：」「女：」 대화는 말마다 한 줄, 남 Charon · 여 Kore · 그 밖(问 등) Puck.
// 「듣기 음성 미리 받기」는 같은 목소리끼리 묶어 받아 요청 수가 적음.
const TURN_RE = /(?:^|\s)(男[一二12]?|女[一二12]?|问|答|旁白|[AB甲乙])\s*[:：]/g;
function scriptLines(q) {
  const raw = String(q.script ?? '');
  const marks = [...raw.matchAll(TURN_RE)];
  if (!marks.length) { const t = zhOnly(raw); return has(t) ? [t] : []; }
  const out = [];
  const add = (who, t) => { t = zhOnly(t); if (has(t)) out.push(`@${/男/.test(who) ? 'Charon' : /女/.test(who) ? 'Kore' : 'Puck'}@${t}`); };
  add('', raw.slice(0, marks[0].index));
  marks.forEach((m, k) => add(m[1], raw.slice(m.index + m[0].length, k + 1 < marks.length ? marks[k + 1].index : raw.length)));
  return out;
}
const listenGemQs = () => state.listening.filter((q) => has(q.script) && !q.audio?.id);
let ttsListenLoading = '';
function ttsListenBtn() {
  if (!ttsOn() || !listenGemQs().length) return '';
  return `<div class="word-tools no-print"><button class="mini tts-listen" data-action="tts-listen"${ttsListenLoading ? ' disabled' : ''}>${esc(ttsListenLoading || '듣기 음성 미리 받기')}</button></div>`;
}
const paintTtsListen = () => document.querySelectorAll('.tts-listen').forEach((b) => { b.textContent = ttsListenLoading || '듣기 음성 미리 받기'; b.disabled = !!ttsListenLoading; });
// 다 받으면 알림창 대신 버튼에 1.5초 「받음 ✓」
const doneFlash = (btn, label) => { if (!btn) return; btn.textContent = '받음 ✓'; setTimeout(() => { if (btn.textContent === '받음 ✓') btn.textContent = label; }, 1500); };
async function ttsListenAll() {
  const qs = listenGemQs();
  if (!qs.length || ttsListenLoading) return;
  ttsListenLoading = '받는 중…';
  paintTtsListen();
  try {
    await fetchLines(qs.flatMap(scriptLines), { onMore: (n) => { ttsListenLoading = ttsWaitText(n); paintTtsListen(); } });
    ttsListenLoading = '';
    paintTtsListen();
    document.querySelectorAll('.tts-listen').forEach((b) => doneFlash(b, '듣기 음성 미리 받기'));
  } catch (err) {
    if (err.status === 401) authLost();
    aiAlert(err, aiErrorText(err) + (err.status === 401 ? '' : await ttsLogText()));
  } finally {
    if (ttsListenLoading) { ttsListenLoading = ''; paintTtsListen(); }
  }
}
// 대사 · 인용 문구
const quoteLines = () => [...new Set(shownQuotes().map((q) => String(q.zh || '').trim()).filter(Boolean))];
async function quoteSay() {
  const list = shownQuotes();
  const line = String(list[quoteIdx % list.length]?.zh || '').trim();
  if (!line) return;
  const gen = beginTtsPlayback();
  let buf;
  try { [buf] = await fetchLines([line]); } catch (err) {
    if (err.status === 401) { authLost(); return; }
    ttsFailOnce(err);
    if (gen === speakGen) speak(line, false, 0.9, true);
    return;
  }
  if (gen === speakGen) waPlay(buf, 'quote');
}
async function quoteTtsAll(btn = document.querySelector('[data-action="quote-tts"]')) {
  const lines = quoteLines();
  if (!lines.length || btn?.disabled) return;
  const label = btn?.textContent, again = btn?.dataset.again === '1';
  if (btn) { btn.disabled = true; btn.textContent = '받는 중…'; }
  try {
    if (again) { await aiFetch('tts-clear', { lines }, 30000); lines.forEach((l) => lineBufs.delete(l)); }
    await fetchLines(lines, { onMore: (n) => { if (btn) btn.textContent = ttsWaitText(n); } });
    if (btn) { btn.disabled = false; btn.dataset.again = '1'; doneFlash(btn, '문구 음성 다시 받기'); }
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = label; }
    if (err.status === 401) authLost();
    aiAlert(err, aiErrorText(err) + (err.status === 401 ? '' : await ttsLogText()));
  }
}
async function listenSay(q) {
  const lines = scriptLines(q);
  if (!lines.length) return;
  const gen = beginTtsPlayback();
  const t0 = Date.now();
  let bufs;
  try { bufs = await fetchLines(lines); } catch (err) {
    if (err.status === 401) { authLost(); return; }
    ttsFailOnce(err);
    if (gen === speakGen) speak(q.script, false, 0.9, true);
    return;
  }
  if (gen !== speakGen) return;
  ttsReadyAlert(t0);
  waPlay(bufs.length > 1 ? joinBufs(bufs) : bufs[0], 'say', 0);
}
// 낱개 ▶: 따로 받은 소리(꾹 누르기 · Shift+클릭으로 받음)가 있으면 그것을, 없으면 「전체 듣기」로 받아 둔
// 「단어。예문。」 소리를 쉼에서 잘라 그 부분만. 둘 다 없으면 기기 음성 (새로 받지 않음: 음성 모델 하루 한도가 작아서)
const cutMemo = new WeakMap(); // AudioBuffer → [단어 끝, 예문 시작] | null
// 「단어。예문。」 소리에서 단어 끝: 단어 글자 수(n)로 본 범위(글자당 0.12~0.45초) 안의 가장 긴 쉼.
// 범위 안에 쉼이 없으면 글자당 0.3초 자리에서 자름 (예문 속 쉼표 쉼을 단어 끝으로 잘못 고르지 않게)
function lineCut(buf, n = 2) {
  if (cutMemo.has(buf)) return cutMemo.get(buf);
  const d = buf.getChannelData(0), win = Math.round(buf.sampleRate * 0.01);
  const rms = [];
  for (let o = 0; o + win <= d.length; o += win) { let e = 0; for (let j = o; j < o + win; j++) e += d[j] * d[j]; rms.push(Math.sqrt(e / win)); }
  const quiet = Math.max(0.003, Math.max(...rms) * 0.03);
  const first = Math.max(0, rms.findIndex((v) => v >= quiet));
  const lo = first + n * 12, hi = first + n * 45 + 30;
  let best = null, st = -1;
  rms.forEach((v, k) => {
    if (v < quiet) { if (st < 0) st = k; return; }
    if (st > 0 && k - st >= 5 && st >= lo && st <= hi && (!best || k - st > best[1] - best[0])) best = [st, k];
    st = -1;
  });
  const at = first + n * 30;
  const cut = best ? [Math.min(best[0] + 8, best[1]) / 100, Math.max(best[0], best[1] - 5) / 100] : at < rms.length - 20 ? [at / 100, at / 100] : null;
  cutMemo.set(buf, cut);
  return cut;
}
const segText = (w, k) => zhOnly(k === 'hanzi' ? String(w?.hanzi ?? '').replace(/[\/／]/g, '，') : w?.example).replace(/[。.!?！？\s]+$/, '');
async function saySegment(w, k, again = false) {
  if (!w || !has(w.hanzi)) return false;
  const t = segText(w, k);
  if (!has(t)) return false;
  const gen = beginTtsPlayback();
  const one = t + '。';
  if (again) {
    // 다시 받기: 단어·예문 둘 다 지우고 한 줄씩 따로 받음 (한 요청에 묶으면 또 잘라야 하므로)
    const both = ['hanzi', 'example'].map((x) => segText(w, x)).filter(has).map((x) => x + '。');
    both.forEach((l) => lineBufs.delete(l));
    const t0 = Date.now();
    let buf;
    try {
      await aiFetch('tts-clear', { lines: both }, 30000).catch(() => {});
      for (const l of both) await fetchLines([l]);
      buf = lineBufs.get(one);
    } catch (err) {
      if (err.status === 401) { authLost(); return true; }
      if (!err.asked) aiAlert(err, aiErrorText(err) + await ttsLogText());
      return true;
    }
    if (gen !== speakGen) return true;
    ttsReadyAlert(t0);
    waPlay(buf, 'seg', 0);
    return true;
  }
  try { const [buf] = await fetchLines([one], { cachedOnly: true }); if (gen === speakGen) waPlay(buf, 'seg', 0); return true; } catch (e) { /* 따로 받은 소리 없음 */ }
  const { line, kinds } = wordLine(w);
  const at = kinds.indexOf(k);
  if (at < 0) return gen !== speakGen;
  let buf;
  try { [buf] = await fetchLines([line], { cachedOnly: true }); } catch (err) { return gen !== speakGen; }
  if (gen !== speakGen) return true;
  const cut = kinds.length > 1 ? lineCut(buf, Math.max(1, [...line.slice(0, line.indexOf('。'))].filter((c) => /\p{Script=Han}/u.test(c)).length)) : null;
  if (kinds.length > 1 && !cut) return false;
  const [a, b] = kinds.length < 2 ? [0, buf.duration] : at === 0 ? [0, cut[0]] : [cut[1], buf.duration];
  waPlay(buf, 'seg', a, b - a);
  return true;
}
// 단어·예문 ▶ 꾹 누르기(0.6초) 또는 Shift+클릭: 그 줄만 다시 받기
const SEG_SAY = /^(words|review|exr)\.(\d+)\.(hanzi|example)$/;
// exr.N = 예문 모아보기 N번째 카드의 단어
const segWord = (m) => (m[1] === 'exr' ? exr && exList()[Number(m[2])]?.w : state[m[1]][Number(m[2])]);
let segHold = null, segHeld = false;
const segBusy = new Set(); // 다시 받는 중인 단어 ('words.3') → 그동안 ▶ 누름 무시
const segKey = (arg) => arg.replace(/\.(hanzi|example)$/, '');
function segBtns(key, on) {
  document.querySelectorAll(`[data-action="say"][data-arg^="${key}."]`).forEach((b) => {
    if (on) { b.dataset.label = b.textContent; b.textContent = '받는 중'; } else if (b.dataset.label) { b.textContent = b.dataset.label; delete b.dataset.label; }
    b.classList.toggle('busy', on);
  });
}
function sayAgain(arg) {
  const m = arg.match(SEG_SAY);
  if (!m || !ttsOn()) return false;
  const key = segKey(arg);
  if (segBusy.has(key)) return true;
  segBusy.add(key); segBtns(key, true);
  saySegment(segWord(m), m[3], true).finally(() => { segBusy.delete(key); segBtns(key, false); });
  return true;
}
// 다른 ▶ (지문·듣기 대본·AI 상자·말하기·문구)도 꾹 누르기 / Shift+클릭: 그 ▶가 읽는 줄을 서버에서 지우고 새로 받아 재생
const GEM_SAY = /\.passage$|^free\.ai\.data\.zh$/; // Gemini로 읽는 ▶ (나머지는 기기 음성. 끼워 넣은 기능은 PLUG.gemSay)
const gemSay = (path) => GEM_SAY.test(path) || PLUG.gemSay.some((re) => re.test(path));
const sayBtnSel = () => ['say', 'quote-say', ...Object.keys(PLUG.sayBtns)].map((x) => `[data-action="${x}"]`).join(',');
function sayLines(b) {
  if (!ttsOn()) return null;
  const act = b.dataset.action, arg = b.dataset.arg || '';
  if (act === 'quote-say') { const list = shownQuotes(), l = String(list[quoteIdx % list.length]?.zh || '').trim(); return l ? [l] : null; }
  if (PLUG.sayBtns[act]) return PLUG.sayBtns[act](arg);
  const lq = /^listening\.\d+\.script$/.test(arg) && getPath(state, arg.replace(/\.script$/, ''));
  if (lq) return lq.audio?.id ? null : scriptLines(lq);
  const t = /\.ai\.data\.(?:sentences|phrases|better)\.\d+\.zh$/.test(arg) ? aiLine(getPath(state, arg)) : gemSay(arg) ? zhOnly(getPath(state, arg)) : '';
  return has(t) ? [t] : null;
}
// 서버 파일 정리: 학습지에서 AI 음성으로 읽을 수 있는 줄 모두 (▶가 그 줄을 뽑는 방식 그대로). 서버는 이 줄들의 음성만 남김
function lessonTtsLines(L) {
  const out = [];
  const walk = (v, path) => {
    if (typeof v === 'string') { if (AI_SAY_RE.test(path)) out.push(aiLine(v)); else if (gemSay(path)) out.push(zhOnly(v)); return; }
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  };
  walk(L, '');
  [...(L.words || []), ...(L.review || [])].filter((w) => has(w?.hanzi))
    .forEach((w) => out.push(wordLine(w).line, ...['hanzi', 'example'].map((k) => segText(w, k)).filter(has).map((t) => t + '。')));
  (L.listening || []).forEach((q) => out.push(...scriptLines(q))); // mp3를 올린 문항도 (mp3를 빼면 다시 씀)
  PLUG.ttsLines.forEach((f) => out.push(...f(L)));
  return out.filter(has);
}
// 지금 학습지(복습 중이면 원래 학습지도) · 보관함 모든 기록 · 대사 문구. 보관함 본문을 다 받아 둔 뒤에 부름
const ttsKeepLines = () => [...new Set([state, draftState, ...library.map((e) => e.lesson)].filter(Boolean).flatMap(lessonTtsLines).concat(quoteLines()))];
let againBusy = false;
async function sayAgainLines(b) {
  const lines = sayLines(b);
  if (!lines?.length || againBusy) return;
  againBusy = true;
  const label = b.textContent;
  b.textContent = '받는 중';
  b.classList.add('busy');
  try {
    await aiFetch('tts-clear', { lines }, 30000);
    lines.forEach((l) => lineBufs.delete(l));
  } catch (err) {
    if (err.status === 401) authLost();
    aiAlert(err, `음성을 다시 받지 못했습니다.\n\n${aiErrorText(err)}`);
    return;
  } finally {
    againBusy = false;
    b.textContent = label;
    b.classList.remove('busy');
  }
  handleAction(b.dataset.action, b.dataset.arg); // 지운 줄은 새로 받고 재생
}
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.(sayBtnSel());
  segHeld = false;
  if (!b || !ttsOn()) return;
  const seg = b.dataset.action === 'say' && SEG_SAY.test(b.dataset.arg || '');
  if (seg ? segBusy.has(segKey(b.dataset.arg)) : !sayLines(b)) return;
  clearTimeout(segHold);
  segHold = setTimeout(() => { segHeld = true; if (navigator.vibrate) navigator.vibrate(15); if (seg) sayAgain(b.dataset.arg); else sayAgainLines(b); }, 600);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => document.addEventListener(t, () => clearTimeout(segHold), true));
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.(sayBtnSel()) && ttsOn()) e.preventDefault(); });
/* ---------- 문제 만들기 (연필 버튼 · AI) ----------
   분야를 고르고 「문제 풀기」 → AI가 HSK 5급 새 문제 하나를 만듦. 듣기는 설정의 음성 모델로 읽음 (꺼져 있으면 기기 음성).
   마음에 들면 「학습지에 넣기」. 만든 문제는 창을 닫으면 사라짐. */
const GEN_PARTS = [['mix', '섞어서'], ['listen', '듣기'], ['read', '독해'], ['write100', '쓰기 · 100자'], ['write200', '쓰기 · 200자'], ['wrong', '오답 변주']];
const GEN_THEMES = ['일상생활', '직장', '건강·운동', '여행', '환경', '전통문화', '과학기술', '교육·학교', '가족', '쇼핑·소비', '음식', '인간관계', '인터넷·SNS', '경제', '자연·동물', '예술·취미', '교통·도시', '심리', '역사 이야기', '사회 현상'];
// 카드 섞기: 한 벌을 섞어 하나씩 꺼내고, 다 쓰면 다시 섞음. 같은 종류(kind)가 붙어 나오지 않게 섞음. 남은 카드는 기기에 둠
function bagDraw(name, cards, kind = (c) => c) {
  const k = 'zhNotepad.v1.bag.' + name;
  let b;
  try { b = JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { b = {}; }
  let left = (b.left || []).filter((c) => cards.includes(c));
  for (let t = 0; !left.length || t && t < 50; t++) {
    left = cards.slice();
    for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
    if (left.every((c, i) => kind(c) !== kind(i ? left[i - 1] : b.last ?? ''))) break;
  }
  const c = left.shift();
  localStorage.setItem(k, JSON.stringify({ left, last: c }));
  return c;
}
const GEN_READ = [['long', '장문 이해'], ['blank', '빈칸 채우기'], ['order', '순서 배열']];
const GEN_RQ = ['detail', 'main', 'inference', 'word']; // 장문 질문: 세부·주제·추론·어휘 뜻
let gen = { part: '', model: '', item: null, loading: false, err: '', picks: {}, mine: '', fb: null, fbBusy: false, saved: '', audio: '', sel: new Set() };
const genRecent = () => { try { return JSON.parse(localStorage.getItem('zhNotepad.v1.genTopics')) || []; } catch (e) { return []; } };
// 창 하나를 두 가지로 씀: gen.mode 'gen'(문제 만들기) · 'photo'(사진으로 풀기). 바꾸면 보던 문제는 비움
function genMode(mode) {
  if (gen.mode === mode) return;
  waStop();
  Object.assign(gen, { mode, item: null, err: '', picks: {}, mine: '', fb: null, saved: '', audio: '', sel: new Set() });
}
function genModelOpts(sel) { sel.innerHTML = genModelHtml(); }
// 출제 모델 고르기 (문제 만들기 · 사진 · 말하기 AI 문제가 함께 씀)
function genModelHtml() {
  const lite = (aiInfo.lite || []).filter((m) => m !== aiInfo.model);
  if (!gen.model || (gen.model !== 'auto' && gen.model !== aiInfo.model && !lite.includes(gen.model))) gen.model = 'auto';
  return [['auto', '자동'], [aiInfo.model, `${aiInfo.model} (도우미)`], ...lite.map((m) => [m, `${m} (경량)`])]
    .map(([v, l]) => `<option value="${esc(v)}"${v === gen.model ? ' selected' : ''}>${esc(l)}</option>`).join('');
}
function genOpen() {
  if (!aiOn() || gen.loading) return;
  genMode('gen');
  if (!gen.part) gen.part = localStorage.getItem('zhNotepad.v1.genPart') || 'mix';
  const d = $('#genDialog');
  $('#genPart').innerHTML = GEN_PARTS.map(([v, l]) => `<option value="${v}"${v === gen.part ? ' selected' : ''}>${l}</option>`).join('');
  genModelOpts($('#genModel'));
  genShow();
  if (!d.open) d.showModal();
}
// 보기 순서를 섞어 정답이 한쪽에 몰리지 않게
function genShuffle(q) {
  const k = 'ABCD'.indexOf(q.answer), opts = (q.options || []).slice(0, 4).map(String);
  if (k < 0 || opts.length < 4) return q;
  const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
  return { ...q, options: order.map((i) => opts[i].replace(/^[A-D][.、．:：)]\s*/, '')), answer: 'ABCD'[order.indexOf(k)] };
}
async function genGo() {
  if (gen.loading || !(await ensureAccess(true))) return;
  const sel = $('#genPart').value;
  localStorage.setItem('zhNotepad.v1.genPart', sel);
  gen.part = sel;
  gen.model = $('#genModel').value || 'auto';
  waStop();
  Object.assign(gen, { item: null, loading: true, err: '', picks: {}, mine: '', fb: null, saved: '', audio: '', sel: new Set() });
  genShow();
  let part = sel === 'mix' ? bagDraw('part', ['listen', 'listen*', 'read', 'write100', 'write200'], (c) => c.replace('*', '')).replace('*', '') : sel, base = null;
  if (sel === 'wrong') {
    base = await genWrongPick();
    if (!base) {
      Object.assign(gen, { loading: false, err: '변주할 오답이 없습니다.\n「학습」에서 정답 확인을 하다 틀리거나, 쓰기를 ✕·△로 매기면 오답으로 모입니다.' });
      genShow();
      return;
    }
    part = base.part;
  }
  try {
    gen.item = await genMake(part, gen.model, base);
  } catch (err) {
    if (err.status === 401) authLost();
    gen.err = aiErrorText(err);
  } finally {
    gen.loading = false;
    genShow();
  }
}
// AI 문제 한 개 받기 (문제 만들기 창 · 모의시험 공통). base = 오답 변주의 원래 문제
async function genMake(part, model, base = null, sub = '') { // sub: 모의시험이 정한 부 (듣기 talk|mono, 독해 blank|order|long)
  // 유형은 앱이 정해 줌: 듣기 = 4유형 × 대화/독백 8장, 독해 = 장문 2 · 빈칸 1 · 배열 1, 장문 질문 3개는 4종류에서 차례로
  let form = '', qtype = '', rkind = '', rq = [];
  if (base) form = base.script ? (/[男女][一二12]?\s*[:：]/.test(base.script) ? 'talk' : 'mono') : '';
  else if (part === 'listen') {
    [qtype, form] = bagDraw('listen', LISTENING_TYPES.flatMap(([t]) => [t + '|talk', t + '|mono']), (c) => c.split('|')[0]).split('|');
    if (sub) form = sub;
  } else if (part === 'read') {
    rkind = sub || bagDraw('read', ['long', 'long*', 'blank', 'order'], (c) => c.replace('*', '')).replace('*', '');
    if (rkind === 'long') while (rq.length < 3) { const x = bagDraw('rq', GEN_RQ); if (!rq.includes(x)) rq.push(x); }
  }
  const r = await aiAskFetch({ task: 'gen', part, form, qtype, rkind, rq, model, theme: base ? '' : bagDraw('theme', GEN_THEMES),
    avoid: genRecent(), seed: Math.floor(Math.random() * 1e6), ...(base ? { base } : {}) });
  const d = r.data || {};
  if (qtype) d.type = qtype;
  if (rkind) d.rkind = rkind;
  if (part === 'listen') Object.assign(d, genShuffle(d));
  if (part === 'read') d.questions = aiList(d.questions).slice(0, 5).map(genShuffle);
  if (has(d.topic)) localStorage.setItem('zhNotepad.v1.genTopics', JSON.stringify([String(d.topic).slice(0, 20), ...genRecent()].slice(0, 20)));
  return { part, at: r.at, model: r.model, ...d, from: base?.label || '', dict: new Set(String(d.seg || '').split(/[|\s]+/).map((w) => w.replace(/[^\p{Script=Han}]/gu, '')).filter((w) => [...w].length > 1)) };
}
// 오답 변주: 모아 복습과 같은 오답(듣기·독해 문항, ✕·△ 쓰기) 가운데 하나. 방금 쓴 것은 되도록 피함
async function genWrongPick() {
  await loadEverything(true);
  const L = collectLesson();
  const cut = (t, n) => String(t ?? '').slice(0, n);
  const pool = [
    ...L.listening.filter((q) => q._wrong0 && (has(q.question) || has(q.script))).map((q) => ({ part: 'listen', kind: '듣기', question: q.question, options: q.options, answer: q.answer, script: cut(q.script, 1500), from: q._from })),
    ...L.reading.questions.filter((q) => q._wrong0 && has(q.q)).map((q) => ({ part: 'read', kind: '독해', question: q.q, options: q.type === 'ox' ? ['O', 'X'] : q.options, answer: q.answer, passage: cut(q._passage, 1500), from: q._from })),
    ...L.writing.map((w) => ({ part: w.kind === 'essay100' || w.target === 100 ? 'write100' : 'write200', kind: '쓰기', prompt: cut(w.prompt, 600), hints: w.hints, from: w._from })),
  ];
  if (!pool.length) return null;
  const key = (b) => b.part + (b.question || b.prompt);
  const fresh = pool.filter((b) => key(b) !== gen.lastWrong);
  const b = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
  gen.lastWrong = key(b);
  b.label = `${String(b.from || '').replace(/-/g, '.')} ${b.kind} 오답`.trim();
  return b;
}
const genLines = () => scriptLines({ script: gen.item?.script });
async function genAudio(play = false, ticket = speakGen) {
  const it = gen.item;
  if (!it || gen.audio === 'loading') return;
  gen.audio = 'loading';
  genPaintSay('음성 받는 중…');
  const t0 = Date.now();
  try {
    const bufs = await fetchLines(genLines(), { onMore: (n) => genPaintSay(ttsWaitText(n)) });
    if (gen.item !== it) return;
    gen.audio = 'ok';
    genPaintSay();
    if (play && ticket === speakGen && $('#genDialog').open) { ttsReadyAlert(t0); waPlay(bufs.length > 1 ? joinBufs(bufs) : bufs[0], 'gen', 0); }
  } catch (err) {
    if (gen.item !== it) return;
    gen.audio = 'fail';
    genPaintSay();
    if (err.status === 401) authLost();
    if (play && ticket === speakGen && $('#genDialog').open) {
      if (err.status !== 401) ttsFailAlert(err);
      speak(it.script, false, 0.9, true);
    }
  }
}
const genPaintSay = (t) => document.querySelectorAll('.gen-say').forEach((b) => { b.textContent = t || '▶ 듣기'; b.disabled = !!t; });
async function genSay(what) {
  const it = gen.item;
  if (!it) return;
  if (what !== 'script') { speak(String(getPath(it, what) ?? ''), false, 0.9); return; }
  if (!ttsOn() || gen.audio === 'fail') { speak(it.script, false, 0.9, !ttsOn()); return; }
  if (wa.playing && wa.key === 'gen') { waStop(); return; }
  if (gen.audio === 'loading') return;
  const ticket = beginTtsPlayback();
  await genAudio(true, ticket);
}
// 중국어 글을 낱말로 나눠 누를 수 있게 (고른 낱말은 테마색). 문제 창에서만 씀.
// 낱말 경계는 AI가 준 seg(「我|昨天|去」)로 가장 긴 것부터 맞춤. 없으면 브라우저 낱말 나누기.
const zhSeg = (() => { try { return new Intl.Segmenter('zh', { granularity: 'word' }); } catch (e) { return null; } })();
const isHan = (c) => /\p{Script=Han}/u.test(c);
function zhTokens(t, dict = gen.item?.dict) {
  if (!dict?.size) return zhSeg ? [...zhSeg.segment(t)].map((x) => x.segment) : [...t];
  const cs = [...t], out = [];
  for (let i = 0; i < cs.length;) {
    let n = 1;
    if (isHan(cs[i])) for (let k = Math.min(8, cs.length - i); k > 1; k--) if (dict.has(cs.slice(i, i + k).join(''))) { n = k; break; }
    out.push(cs.slice(i, i + n).join(''));
    i += n;
  }
  return out;
}
function genZh(text) {
  return zhTokens(String(text ?? '')).map((w) => isHan(w)
    ? `<span class="gw${gen.sel.has(w) ? ' on' : ''}" data-action="gen-word" data-arg="${esc(w)}">${esc(w)}</span>`
    : esc(w).replace(/\n/g, '<br>')).join('');
}
function genWord(w) {
  if (gen.sel.has(w)) gen.sel.delete(w); else gen.sel.add(w);
  document.querySelectorAll('#genBody .gw, #genBody .gp').forEach((el) => { if (el.dataset.arg === w) el.classList.toggle('on', gen.sel.has(w)); });
  genPaintWords();
}
function genPaintWords(label) {
  const b = $('#genWords');
  if (!b) return;
  b.hidden = !gen.sel.size && !label;
  b.disabled = !!label;
  b.textContent = label || `단어 ${gen.sel.size}개 넣기`;
}
// 덩어리 표현 (성어·관용구·짝): 낱말로 누르면 놓치는 것. 눌러 고르면 단어와 함께 넣음
const genPhr = (it) => aiList(it?.phrases).filter((p) => has(p.zh)).slice(0, 6);
function genPhrases(it) {
  const ps = genPhr(it);
  return ps.length ? `<div class="ai-row gen-phr"><span class="lbl">덩어리 표현</span><div class="phr">${ps.map((p) => { const z = String(p.zh).trim();
    return `<button type="button" class="gp${gen.sel.has(z) ? ' on' : ''}" data-action="gen-word" data-arg="${esc(z)}"><span class="zh" lang="zh-CN">${esc(z)}</span><small>${esc([p.py, p.ko].filter(has).join(' · '))}</small></button>`; }).join('')}</div></div>` : '';
}
const genCtx = (it) => [it.script, it.title, it.passage, it.prompt, ...aiList(it.questions).map((q) => [q.q, ...(q.options || [])].join(' ')), it.answer].filter(has).join('\n');
// 고른 낱말 → 오늘 AI 문제 학습지의 단어 칸 (병음·품사·뜻은 AI, 예문은 넣지 않음)
async function genAddWords() {
  const it = gen.item, words = [...gen.sel];
  if (!it || !words.length || !(await ensureAccess(true))) return;
  genPaintWords('넣는 중…');
  const ctx = genCtx(it);
  let info = {};
  for (const p of genPhr(it)) info[String(p.zh).trim()] = { py: p.py, pos: '표현', ko: p.ko }; // 덩어리 표현은 받은 병음·뜻 그대로
  const ask = words.filter((w) => !info[w]);
  try {
    for (let i = 0; i < ask.length; i += 30) { // 서버는 한 번에 40개까지: 30개씩 나눠 받음
      if (ask.length > 30) genPaintWords(`넣는 중… ${i}/${ask.length}`);
      const r = await aiAskFetch({ task: 'words', words: ask.slice(i, i + 30), ctx, model: gen.model || 'auto' });
      for (const x of aiList(r.data.items)) if (has(x.w)) info[String(x.w).trim()] = x;
    }
  } catch (err) {
    if (err.status === 401) { authLost(); genPaintWords(); return; }
    aiAlert(err, `병음·뜻을 받지 못해 한자만 넣습니다.\n\n${aiErrorText(err)}`);
  }
  const title = await intoAiLesson((L) => {
    for (const w of words) {
      if (L.words.some((x) => x.hanzi === w)) continue;
      const x = info[w] || {};
      L.words.push({ ...blank.word(), hanzi: w, pinyin: String(x.py || ''), pos: String(x.pos || ''), meaning: String(x.ko || '') });
      relearn([w]);
    }
  });
  if (!title) { genPaintWords(); return; }
  gen.sel = new Set();
  document.querySelectorAll('#genBody .gw.on').forEach((el) => el.classList.remove('on'));
  genPaintWords(`「${title}」에 넣음 ✓`);
  setTimeout(() => { if (!gen.sel.size) genPaintWords(); }, 1800);
}
const genSayBtn = (path) => `<button type="button" class="say" data-action="gen-say" data-arg="${path}" title="듣기">▶</button>`;
function genChoice(q, key, { title, no = '' } = {}) {
  const pick = gen.picks[key];
  const opts = (q.options || []).map((o, k) => {
    const v = 'ABCD'[k];
    const cls = !pick ? '' : v === q.answer ? ' ok' : v === pick ? ' ng' : ' dim';
    return `<button type="button" class="gen-opt${cls}" data-action="gen-pick" data-arg="${key}|${v}"${pick ? ' disabled' : ''}><span class="L">${v}</span><span class="zh">${esc(o)}</span></button>`;
  }).join('');
  const res = pick ? `<div class="gen-res"><p>${pick === q.answer ? '<span class="ok">✓ 정답</span>' : `<span class="ng">✗ 오답</span> · 정답 <b>${esc(q.answer)}</b>`}</p>${has(q.explain) ? `<p class="q-exp">${nl2br(q.explain)}</p>` : ''}</div>` : '';
  return `<div class="gen-q"><p class="gen-qq${no ? '' : ' solo'}">${no ? `<span class="s-no">${no}</span>` : ''}<span class="zh">${esc(title)}</span></p><div class="gen-opts">${opts}</div>${res}</div>`;
}
function genWriteView(it) {
  const n = [...String(gen.mine).replace(/\s/g, '')].length, target = it.part === 'write100' ? 100 : 200;
  const fb = gen.fb;
  const fbHtml = fb ? `<div class="ai-box"><small id="genFbStale"${fb.src === gen.mine ? ' hidden' : ''}>수정 전 답안 기준</small><p class="ai-comment">${nl2br(fb.comment || '')}</p>
      ${has(fb.corrected) ? `<div class="ai-row"><span class="lbl">고친 글</span><p class="zh ai-zh">${nl2br(fb.corrected)}</p></div>` : ''}
      <div class="ai-row"><span class="lbl">고친 곳</span>${aiList(fb.fixes).length ? `<ul class="ai-fixes">${aiList(fb.fixes).map((f) => `<li><span class="zh"><del>${esc(f.from)}</del> → <b>${esc(f.to)}</b></span><small>${esc(f.why)}</small></li>`).join('')}</ul>` : '<p class="muted">틀린 곳 없음</p>'}</div></div>` : '';
  const task = it.part === 'write100'
    ? `<ol class="pic-scenes">${(it.scenes || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`
    : `<p class="gen-prompt zh">${esc(it.prompt)}</p>${has(it.ko) ? `<p class="muted gen-ko">${esc(it.ko)}</p>` : ''}`;
  return `${task}
    ${has(it.hints) ? `<div class="hints">${String(it.hints).split(/[,，、]/).filter(has).map((h) => `<span class="chip zh">${esc(h.trim())}</span>`).join('')}</div>` : ''}
    <textarea class="f lined zh" id="genMine" lang="zh-CN" rows="5" placeholder="${target}자 이상 써 보기" spellcheck="false">${esc(gen.mine)}</textarea>
    <div class="gen-wtools"><span class="gen-count${n >= target ? ' ok' : ''}" id="genCount">${n} / ${target}자</span>
      <button type="button" class="mini" data-action="gen-fb"${gen.fbBusy || !has(gen.mine) ? ' disabled' : ''}>${gen.fbBusy ? 'AI 보는 중…' : 'AI 첨삭'}</button></div>
    ${fbHtml}
    <details class="pic-ans"><summary>모범답안 보기</summary><p class="zh">${genZh(it.answer)} ${genSayBtn('answer')}</p>${genPhrases(it)}</details>`;
}
function genShow() {
  const it = gen.item, photo = gen.mode === 'photo';
  $('#genTitle').textContent = photo ? '사진으로 풀기' : '문제 만들기';
  $('#genBar').hidden = photo;
  $('#snapBar').hidden = !photo;
  if (photo) { snapShow(); return; }
  const go = $('#genGo');
  go.disabled = gen.loading;
  go.textContent = gen.loading ? '만드는 중…' : it ? '다음 문제' : '문제 풀기';
  const save = $('#genSave');
  save.hidden = !it;
  save.disabled = gen.saved;
  save.textContent = gen.saved ? `「${gen.saved}」에 넣음 ✓` : 'AI 문제 학습지에 넣기';
  let html;
  if (gen.loading) html = `<p class="gen-wait">AI가 문제를 만드는 중… <small>(10~30초)</small></p>`;
  else if (gen.err) html = `<p class="gen-err">${nl2br(gen.err)}</p>`;
  else if (!it) html = `<p class="gen-wait">분야를 고르고 「문제 풀기」를 누르세요.</p>`;
  else {
    const label = labelOf(GEN_PARTS, it.part);
    let body = '';
    if (it.part === 'listen') {
      const pick = gen.picks.q;
      body = `${has(it.cue) ? `<p class="q-exp"><span class="lbl">상황</span>${esc(it.cue)}</p>` : ''}
        <div class="dict-play"><button type="button" class="mini gen-say" data-action="gen-say" data-arg="script">▶ 듣기</button></div>
        ${genChoice(it, 'q', { title: it.question })}
        ${pick ? `<div class="ai-row"><span class="lbl">대본</span><p class="zh gen-script">${genZh(it.script)}</p></div>${genPhrases(it)}` : '<details class="pic-ans"><summary>대본 보기</summary><p class="zh gen-script">' + genZh(it.script) + '</p>' + genPhrases(it) + '</details>'}`;
    } else if (it.part === 'read') {
      body = `${has(it.title) ? `<p class="gen-title zh">${esc(it.title)}</p>` : ''}<p class="zh gen-passage">${genZh(it.passage)}</p>
        ${it.questions.map((q, k) => genChoice(q, 'q' + k, { title: q.q, no: k + 1 })).join('')}
        ${has(it.translation) ? `<details class="pic-ans"><summary>해석 보기</summary><p>${nl2br(it.translation)}</p></details>` : ''}${genPhrases(it)}`;
    } else body = genWriteView(it);
    const sub = it.part === 'listen' && !it.from ? labelOf(LISTENING_TYPES, it.type) : it.rkind ? labelOf(GEN_READ, it.rkind) : '';
    html = `<p class="gen-meta">${esc(label)}${sub ? ` · ${esc(sub)}` : ''}${has(it.topic) ? ` · ${esc(it.topic)}` : ''}${it.from ? ` · <b>${esc(it.from)} 변주</b>` : ''}<span>낱말·표현을 누르면 단어장에 넣을 수 있음</span></p>${body}`;
  }
  $('#genBody').innerHTML = html;
  genPaintWords();
  if (it?.part === 'listen' && gen.audio === 'loading') genPaintSay('음성 받는 중…');
}
function genPick(arg) {
  const [key, v] = arg.split('|');
  if (gen.picks[key]) return;
  gen.picks[key] = v;
  genShow();
}
async function genFeedback() {
  const it = gen.item;
  if (!it || gen.fbBusy || !has(gen.mine)) return;
  const src = gen.mine;
  gen.fbBusy = true;
  genShow();
  try {
    const r = await aiAskFetch({ task: 'write', kind: labelOf(GEN_PARTS, it.part), target: it.part === 'write100' ? 100 : 200,
      prompt: genPrompt(it), hints: it.hints || '', mine: src });
    if (gen.item === it) gen.fb = { ...r.data, at: r.at, model: r.model, src };
  } catch (err) {
    if (err.status === 401) authLost();
    aiAlert(err, aiErrorText(err));
  } finally {
    gen.fbBusy = false;
    genShow();
  }
}
const genPrompt = (it) => it.part === 'write100' ? (it.scenes || []).map((x, k) => `${k + 1}. ${x}`).join('\n') : [it.prompt, it.ko].filter(has).join('\n');
// AI 문제 학습지: 날짜마다 하나 (제목 「AI 문제」, meta.ai). 단어·문장 칸 없이 문제 칸만.
function newAiLesson() {
  const L = newLesson();
  Object.assign(L.meta, { lid: newLid(), title: 'AI 문제', ai: 1 });
  Object.assign(L, { words: [], sentences: [], listening: [] });
  L.reading.questions = [];
  return L;
}
const aiLessonTitle = (L) => `${L.meta.title || 'AI 문제'} · ${String(L.meta.date || '').slice(5).replace('-', '.')}`;
// 문제 하나를 학습지 L에 넣기: 빈 칸이 있으면 거기에, 없으면 한 칸 더함
function genInsert(L, it) {
  if (it.part === 'listen') {
    const q = { ...blank.listening(), type: it.type || 'detail', cue: it.cue || '', script: it.script, question: it.question, options: it.options.slice(0, 4), answer: it.answer, explain: it.explain || '' };
    const i = L.listening.findIndex((x) => !has(x.question) && !has(x.script) && !x.options.some(has) && !x.audio?.id);
    if (i >= 0) L.listening[i] = q; else L.listening.push(q);
  } else if (it.part === 'read') {
    const P = { title: it.title || '', passage: it.passage, translation: it.translation || '',
      questions: it.questions.map((x) => ({ ...blank.question(), q: x.q, options: x.options.slice(0, 4), answer: x.answer, explain: x.explain || '' })) };
    const R = L.reading;
    if (!has(R.passage) && !has(R.title) && !R.questions.some((x) => has(x.q) || x.options.some(has))) L.reading = P;
    else (L.readingMore = L.readingMore || []).push(P);
  } else {
    const w100 = it.part === 'write100';
    const w = { ...blank.writing(), kind: w100 ? 'essay100' : 'essay200', label: w100 ? '100자 서술' : '200자 서술', guide: w100 ? '그림·자료 기반' : '주제 제시형',
      target: w100 ? 100 : 200, prompt: genPrompt(it), hints: it.hints || '', answer: it.answer || '', mine: it.mine || '' };
    const fb = it.fb;
    if (fb) w.ai = { at: fb.at, model: fb.model, src: fb.src, data: { corrected: fb.corrected, fixes: fb.fixes, better: fb.better, comment: fb.comment } };
    const i = L.writing.findIndex((x) => x.kind === w.kind && !has(x.prompt) && !has(x.mine));
    if (i >= 0) L.writing[i] = w; else L.writing.push(w);
  }
}
// 오늘 AI 문제 학습지를 고침 (fn(L)): 열려 있으면 그 화면을, 아니면 보관함의 오늘 것을 (없으면 새로 만듦). 지금 열린 학습지는 그대로. → 제목
async function intoAiLesson(fn) {
  const day = today();
  if (web && isArchiveEdit() && state.meta.ai) { // 열어 둔 AI 학습지가 다른 기기에서 바뀌었을 수 있음: 먼저 최신으로
    if (archivePending.size) await syncArchive(); else await refreshOpen().catch(() => {});
  }
  if (!isReviewing() && state.meta.ai && state.meta.date === day) {
    fn(state);
    saveToLibrary(true, true);
    persist();
    render();
    return aiLessonTitle(state);
  }
  // 다른 기기가 오늘 AI 학습지를 만들었거나 고쳤을 수 있음: 보관함 목록을 먼저 맞춤 (안 그러면 둘이 생기거나 그쪽에서 넣은 문제가 덮어써짐)
  if (web && navigator.onLine) { await waitIdle(() => archiveBusy); await syncArchive(); await waitIdle(() => archiveBusy); }
  const e = library.find((x) => (x.kind === 'ai' || x.lesson?.meta?.ai) && x.date === day);
  const full = e ? await fetchEntry(e.id) : null;
  if (e && !full?.lesson) {
    setStatus('기존 AI 학습지를 열지 못했습니다. 다시 시도해 주세요.');
    return null;
  }
  const L = full ? normalize(JSON.parse(JSON.stringify(full.lesson))) : newAiLesson();
  fn(L);
  upsertArchive(L, full ? full.id : lidArchiveId(L.meta.lid));
  persist();
  renderShelf();
  return aiLessonTitle(L);
}
async function genSave() {
  const it = gen.item;
  if (!it || gen.saved || gen.saving) return;
  gen.saving = true;
  try { gen.saved = await intoAiLesson((L) => (it.part === 'photo' ? snapInsert(L, it) : genInsert(L, { ...it, mine: gen.mine, fb: gen.fb }))); } finally {
    gen.saving = false;
    genShow();
  }
}
$('#genDialog')?.addEventListener('close', () => {
  ++speakGen;
  if (wa.key === 'gen') waStop();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (isMock() && reviewSession.mock.step < 0) mockRedraw(); // 모의시험 「AI로 채우기」로 넣은 문제도 뽑히게
});
$('#exDialog')?.addEventListener('close', () => { if (wa.key === 'seg') waStop(); examplesClosed(); });

/* ---------- 사진으로 풀기 (카메라 버튼 · AI) ----------
   문제집 사진 → 줄여서 Gemini에 보냄 → 문제 원문·정답·해설·오답 이유. 사진은 서버에 남기지 않음 (이 창에서만 보임).
   「AI 문제 학습지에 넣기」·낱말 골라 넣기는 문제 만들기와 같음. 듣기는 소리가 없어 보기만 보고 추측. */
const SNAP_PARTS = [['listen', '듣기'], ['read', '독해'], ['write', '쓰기'], ['other', '문제']];
const touchy = () => matchMedia('(pointer: coarse)').matches;
function snapOpen(pick = true) {
  if (!aiOn() || gen.loading) return;
  genMode('photo');
  genModelOpts($('#snapModel'));
  $('#genBody').closest('dialog').querySelector('.snap-cam').hidden = !touchy();
  genShow();
  const d = $('#genDialog');
  if (!d.open) d.showModal();
  if (pick) $('#snapFile').click(); // 누르면 바로 사진 고르기 (휴대폰은 카메라도 고를 수 있음). 취소하면 보던 풀이 그대로
}
// 긴 변 1800px JPEG로 줄임 (작은 한자도 읽히는 크기, 올리는 양은 수백 KB)
async function snapShrink(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('사진을 열지 못함')); i.src = url; });
  const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return { url, data: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
}
async function snapFile(file) {
  if (!file || !/^image\//.test(file.type || 'image/')) return;
  let p;
  try { p = await snapShrink(file); } catch (err) { alert(`사진을 열지 못했습니다.\n\n원인: ${err.message}`); return; }
  if (gen.photo) URL.revokeObjectURL(gen.photo.url);
  gen.photo = p;
  snapGo();
}
async function snapGo() {
  if (gen.loading || !gen.photo || !(await ensureAccess(true))) return;
  gen.model = $('#snapModel').value || 'auto';
  const ph = gen.photo;
  Object.assign(gen, { item: null, loading: true, err: '', picks: {}, saved: '', sel: new Set() });
  genShow();
  try {
    const r = await aiAskFetch({ task: 'photo', image: ph.data, mime: 'image/jpeg', note: $('#snapNote').value.trim(), model: gen.model });
    if (gen.photo !== ph) return;
    const d = r.data || {};
    d.questions = aiList(d.questions).slice(0, 8);
    gen.item = { ...d, kind: d.part, part: 'photo', at: r.at, model: r.model,
      dict: new Set(String(d.seg || '').split(/[|\s]+/).map((w) => w.replace(/[^\p{Script=Han}]/gu, '')).filter((w) => [...w].length > 1)) };
  } catch (err) {
    if (err.status === 401) authLost();
    gen.err = err.status === 413 ? '사진이 너무 큽니다. 다른 사진으로 해 주세요.' : aiErrorText(err);
  } finally {
    gen.loading = false;
    genShow();
  }
}
const snapChoice = (q) => (q.options || []).filter(has).length >= 2 && /^[A-H]$/.test(String(q.answer || '').trim());
function snapQ(q) {
  const ans = String(q.answer || '').trim(), choice = snapChoice(q);
  const opts = choice ? `<div class="gen-opts">${q.options.map((o, k) => {
    const v = 'ABCDEFGH'[k];
    return `<div class="gen-opt${v === ans ? ' ok' : ' dim'}"><span class="L">${v}</span><span class="zh">${genZh(o)}</span></div>`;
  }).join('')}</div>` : '';
  const why = aiList(q.wrong).filter((w) => has(w.why));
  return `<div class="gen-q">${has(q.q) || has(q.no) ? `<p class="gen-qq${has(q.no) ? '' : ' solo'}">${has(q.no) ? `<span class="s-no">${esc(q.no)}</span>` : ''}<span class="zh">${genZh(q.q)}</span></p>` : ''}${opts}
    <div class="gen-res"><p><span class="ok">정답 ${choice ? esc(ans) : `<span class="zh">${genZh(ans)}</span>`}</span>${q.sure === 'low' ? ' <small class="muted">· 확실하지 않음</small>' : ''}</p>
    ${has(q.explain) ? `<p class="q-exp">${nl2br(q.explain)}</p>` : ''}
    ${why.length ? `<ul class="snap-why">${why.map((w) => `<li><b>${esc(w.opt)}</b> ${esc(w.why)}</li>`).join('')}</ul>` : ''}</div></div>`;
}
function snapShow() {
  const it = gen.item;
  $('#snapGo').hidden = !gen.photo || gen.loading;
  const save = $('#genSave');
  save.hidden = !it;
  save.disabled = gen.saved;
  save.textContent = gen.saved ? `「${gen.saved}」에 넣음 ✓` : 'AI 문제 학습지에 넣기';
  const thumb = (big) => gen.photo ? `<img class="snap-thumb${big ? ' big' : ''}" src="${gen.photo.url}" alt="보낸 사진">` : '';
  let html;
  if (gen.loading) html = `${thumb(1)}<p class="gen-wait">AI가 사진 속 문제를 푸는 중… <small>(10~40초)</small></p>`;
  else if (gen.err) html = `${thumb(1)}<p class="gen-err">${nl2br(gen.err)}</p>`;
  else if (!it) html = `<p class="gen-wait">문제집 사진을 찍거나 골라 주세요.${touchy() ? '' : '<br><small>Ctrl+V로 붙여 넣어도 됩니다.</small>'}</p>`;
  else {
    const write = it.kind === 'write' || (!it.questions.length && has(it.prompt));
    const body = write
      ? `${has(it.prompt) ? `<p class="gen-prompt zh">${genZh(it.prompt)}</p>` : ''}${has(it.ko) ? `<p class="muted gen-ko">${esc(it.ko)}</p>` : ''}
        ${has(it.hints) ? `<div class="hints">${String(it.hints).split(/[,，、]/).filter(has).map((h) => `<span class="chip zh">${esc(h.trim())}</span>`).join('')}</div>` : ''}
        <div class="ai-row"><span class="lbl">모범답안</span><p class="zh gen-script">${genZh(it.answer)} ${genSayBtn('answer')}</p></div>${genPhrases(it)}`
      : `${has(it.title) ? `<p class="gen-title zh">${esc(it.title)}</p>` : ''}${has(it.passage) ? `<p class="zh gen-passage">${genZh(it.passage)}</p>` : ''}
        ${has(it.translation) ? `<details class="pic-ans"><summary>해석 보기</summary><p>${nl2br(it.translation)}</p></details>` : ''}
        ${it.questions.map(snapQ).join('') || '<p class="muted">사진에서 문제를 찾지 못했습니다.</p>'}${genPhrases(it)}`;
    html = `${thumb()}<p class="gen-meta">${esc(labelOf(SNAP_PARTS, it.kind))}${it.kind === 'listen' ? ' · 소리 없이 보기만 보고 고름' : ''}<span>낱말·표현을 누르면 단어장에 넣을 수 있음</span></p>
      ${has(it.note) ? `<p class="gen-err">${esc(it.note)}</p>` : ''}${body}`;
  }
  $('#genBody').innerHTML = html;
  genPaintWords();
}
// 사진 문제를 학습지 L에: 듣기 → 듣기 칸 (대본 없음), 쓰기 → 쓰기 칸, 그 밖 → 독해 지문 하나
function snapInsert(L, it) {
  const exp = (q) => [q.explain, ...aiList(q.wrong).filter((w) => has(w.why)).map((w) => `${w.opt}: ${w.why}`), q.sure === 'low' ? '(AI가 확신하지 못함)' : ''].filter(has).join('\n');
  // 학습지 보기 칸은 4개: 보기가 5개 이상(A~E 공통 보기 등)이면 칸에 넣지 않고 문제 글에 적고 정답은 해설에
  const fits = (q) => snapChoice(q) && q.options.length <= 4 && /^[A-D]$/.test(String(q.answer).trim());
  const opts = (q) => fits(q) ? [...q.options.map(String), '', '', '', ''].slice(0, 4) : ['', '', '', ''];
  const ans = (q) => fits(q) ? String(q.answer).trim() : '';
  const exp2 = (q) => fits(q) ? exp(q) : [`정답: ${String(q.answer).trim()}`, exp(q)].filter(has).join('\n');
  const qText = (q) => [has(q.no) ? `${q.no}.` : '', q.q].filter(has).join(' ')
    + (snapChoice(q) && !fits(q) ? '\n' + q.options.map((o, k) => `${'ABCDEFGH'[k]}. ${o}`).join('\n') : '');
  if (it.kind === 'write' || (!it.questions.length && has(it.prompt))) {
    const w100 = it.target > 0 && it.target <= 120;
    const w = { ...blank.writing(), kind: w100 ? 'essay100' : 'essay200', label: w100 ? '100자 서술' : '200자 서술', guide: '사진 문제',
      target: it.target || (w100 ? 100 : 200), prompt: [it.prompt, it.ko].filter(has).join('\n'), hints: it.hints || '', answer: it.answer || '' };
    const i = L.writing.findIndex((x) => x.kind === w.kind && !has(x.prompt) && !has(x.mine));
    if (i >= 0) L.writing[i] = w; else L.writing.push(w);
  } else if (it.kind === 'listen') {
    for (const q of it.questions) {
      const x = { ...blank.listening(), question: qText(q), options: opts(q), answer: ans(q), explain: exp2(q) };
      const i = L.listening.findIndex((y) => !has(y.question) && !has(y.script) && !y.options.some(has) && !y.audio?.id);
      if (i >= 0) L.listening[i] = x; else L.listening.push(x);
    }
  } else {
    const P = { title: it.title || '', passage: it.passage || '', translation: it.translation || '',
      questions: it.questions.map((q) => ({ ...blank.question(), q: qText(q), options: opts(q), answer: ans(q), explain: exp2(q) })) };
    const R = L.reading;
    if (!has(R.passage) && !has(R.title) && !R.questions.some((x) => has(x.q) || x.options.some(has))) L.reading = P;
    else (L.readingMore = L.readingMore || []).push(P);
  }
}
$('#snapFile')?.addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; snapFile(f); });
$('#snapCam')?.addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; snapFile(f); });
// PC: 사진 창에서 Ctrl+V로 붙여 넣기
document.addEventListener('paste', (e) => {
  if (gen.mode !== 'photo' || !$('#genDialog')?.open || e.target.id === 'snapNote') return;
  const f = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type));
  if (f) { e.preventDefault(); snapFile(f); }
});
// ＋ 버튼: 펼치고 접기 (바깥을 누르면 접힘)
function fabToggle(open) {
  const f = $('#aiFab');
  if (!f) return;
  const on = open ?? !f.classList.contains('open');
  f.classList.toggle('open', on);
  $('#genFab').setAttribute('aria-expanded', on ? 'true' : 'false');
}
document.addEventListener('click', (e) => { if (!e.target.closest?.('#aiFab')) fabToggle(false); }, true);
// 설정 창 칸
function aiSettings() {
  if (!web) return '';
  const i = aiInfo || {};
  const short = (m) => m.replace(/^gemini-|-preview|-tts/g, '');
  const models = (i.models || []).map((m) => `<option value="${esc(m)}"${m === i.model ? ' selected' : ''}>${esc(short(m))}</option>`).join('');
  return `<section><h4>AI 도우미 (Gemini)</h4>
    <p class="set-ver">${i.set ? `키 저장됨 (…${esc(i.hint)})` : '쓰기 첨삭·모범답안 · 문장 풀이 · 문항 풀이 · 문제 만들기 · 읽어 주기. <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>에서 받은 API 키를 넣어 주십시오.'} · <a href="${AI_GUIDE}" target="_blank" rel="noopener">사용법</a></p>
    <form class="rekey ai-form" id="aiForm" action="#" autocomplete="off">
      <input class="f" type="password" id="aiKey" autocomplete="off" placeholder="${i.set ? '새 키 (바꿀 때만)' : 'Gemini API 키'}">
      ${models ? `<select class="f" id="aiModel" aria-label="모델">${models}</select>` : ''}
      <button type="submit" class="mini">저장</button>
      ${i.set ? '<button type="button" class="mini ghost" data-action="ai-remove">키 지우기</button>' : ''}</form>
    <p class="set-ver" id="aiMsg">키는 서버에만 저장됩니다. 무료 키로 보낸 글은 Google이 제품 개선에 쓸 수 있습니다.</p></section>`;
}
// 설정 「읽어 주기」 칸: 엔진 고르기 (기기 음성 · Gemini 음성 모델 · Qwen3-TTS) + DashScope 키
function ttsSettings() {
  if (!web) return '';
  const i = aiInfo || {}, q = i.qwen || {};
  const gem = i.set ? (i.ttsModels || []).map((m) => `<option value="${esc(m)}"${m === i.tts ? ' selected' : ''}>Gemini ${esc(m.replace(/^gemini-|-preview|-tts/g, ''))}</option>`).join('') : '';
  const engines = `<option value="">기기 음성</option>${gem}${q.set ? `<option value="qwen"${i.tts === 'qwen' ? ' selected' : ''}>Qwen3-TTS${gem ? ' (보조 Gemini)' : ''}</option>` : ''}`;
  const voices = i.tts === 'qwen' ? `<select class="f" data-qwen="voice" aria-label="Qwen 목소리">${(q.voices || []).map((v) => `<option${v === q.voice ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>` : '';
  return `<section><h4>읽어 주기</h4>
    ${gem || q.set ? `<div class="ai-form ai-tts"><select class="f" data-ai="tts" aria-label="읽어 주기">${engines}</select>${voices}</div>` : ''}
    <form class="rekey ai-form" id="qwenForm" action="#" autocomplete="off">
      <input class="f" type="password" id="qwenKey" autocomplete="off" placeholder="${q.set ? '새 DashScope 키 (바꿀 때만)' : 'DashScope API 키 (Qwen3-TTS)'}">
      <button type="submit" class="mini">저장</button>
      ${q.set ? '<button type="button" class="mini ghost" data-action="qwen-remove">키 지우기</button>' : ''}</form>
    <p class="set-ver" id="ttsMsg">${q.set ? `Qwen 키 저장됨 (…${esc(q.hint)})` : 'Qwen3-TTS: Alibaba Cloud Model Studio(싱가포르) API 키'} · 키는 서버에만 저장됩니다.</p></section>`;
}
// 엔진·목소리를 바꾸면 이 기기에 들고 있던 소리를 버림 (서버 파일은 엔진별로 따로 있음)
function ttsReset() {
  gTtsWarned = false;
  lineBufs.clear();
  waStop();
  wa.buf = null;
  wa.key = '';
}
// 읽어 주기 엔진·Qwen 목소리 고르기. Qwen → ?ai=qwen, Gemini·기기 음성 → Gemini 키가 있으면 ?ai=config (서버가 Qwen을 끔), 없으면 Qwen만 끔
function ttsPick(el) {
  const v = el.value;
  if (el.dataset.qwen) return aiFetch('qwen', { voice: v }, 30000);
  if (v === 'qwen') return aiFetch('qwen', { on: 1 }, 30000);
  return aiInfo?.set ? aiFetch('config', { tts: v }, 30000) : aiFetch('qwen', { on: 0 }, 30000);
}
document.addEventListener('change', async (e) => {
  if (!e.target.dataset?.ai && !e.target.dataset?.qwen) return;
  const msg = $('#ttsMsg');
  msg.textContent = '저장 중…';
  try {
    aiInfo = await ttsPick(e.target);
  } catch (err) {
    msg.textContent = aiErrorLine(err);
    return;
  }
  ttsReset();
  renderSettings();
  render();
  $('#ttsMsg').textContent = `읽어 주기: ${aiInfo.tts === 'qwen' ? `Qwen3-TTS · ${aiInfo.qwen.voice}${aiInfo.set ? ' · 안 되면 Gemini' : ''}` : aiInfo.tts ? 'Gemini' : '기기 음성'}`;
});
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'qwenForm') return;
  e.preventDefault();
  const key = $('#qwenKey').value.trim(), msg = $('#ttsMsg');
  if (!key) { msg.textContent = 'DashScope API 키를 넣어 주십시오.'; $('#qwenKey').focus(); return; }
  if (!(await ensureAccess(true))) return;
  msg.textContent = '키 확인 중…';
  try {
    aiInfo = await aiFetch('qwen', { key }, 90000); // 서버가 짧은 글 하나를 읽혀 보아 키를 확인
  } catch (err) {
    if (err.status === 401) { authLost(); msg.textContent = authErrorText(); return; }
    msg.textContent = err.status === 400 ? '키 모양이 맞지 않습니다. Model Studio에서 복사한 키를 그대로 붙여 넣어 주십시오.' : aiErrorLine(err);
    return;
  }
  ttsReset();
  renderSettings();
  render();
  $('#ttsMsg').textContent = `저장했습니다 · 읽어 주기: ${aiInfo.tts === 'qwen' ? 'Qwen3-TTS' : aiInfo.tts ? 'Gemini' : '기기 음성'}`;
});
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'aiForm') return;
  e.preventDefault();
  const key = $('#aiKey').value.trim(), model = $('#aiModel')?.value || '', msg = $('#aiMsg');
  if (!key && !aiInfo?.set) { msg.textContent = 'API 키를 넣어 주십시오.'; $('#aiKey').focus(); return; }
  if (!(await ensureAccess(true))) return;
  msg.textContent = key ? '키 확인 중…' : '저장 중…';
  try {
    aiInfo = await aiFetch('config', key ? { key, model } : { model }, 120000); // 새 키면 서버가 모델을 몇 개 불러 보고 고름
  } catch (err) {
    if (err.status === 401) { authLost(); msg.textContent = authErrorText(); return; }
    msg.textContent = err.status === 400 ? '키 모양이 맞지 않습니다. AI Studio에서 복사한 키를 그대로 붙여 넣어 주십시오.' : aiErrorLine(err);
    return;
  }
  renderSettings();
  $('#aiMsg').textContent = `저장했습니다 · ${aiInfo.model}`;
  render();
});

/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'ai-ask': (arg) => {
    aiAsk(arg);
  },
  'tts-all': () => {
    ttsAll();
  },
  'quote-tts': () => {
    quoteTtsAll();
  },
  'tts-listen': () => {
    ttsListenAll();
  },
  'ai-lesson-new': () => {
    $('#newDialog').close();
    startNewLesson(true, newAiLesson);
  },
  'fab-toggle': () => {
    fabToggle();
  },
  'gen-open': () => {
    fabToggle(false);
    genOpen();
  },
  'snap-open': () => {
    fabToggle(false);
    snapOpen();
  },
  'snap-pick': () => {
    $('#snapFile').click();
  },
  'snap-cam': () => {
    $('#snapCam').click();
  },
  'snap-go': () => {
    snapGo();
  },
  'gen-go': () => {
    genGo();
  },
  'gen-pick': (arg) => {
    genPick(arg);
  },
  'gen-say': (arg) => {
    genSay(arg);
  },
  'gen-fb': () => {
    genFeedback();
  },
  'gen-word': (arg) => {
    genWord(arg);
  },
  'free-word': (arg) => {
    freeWord(arg);
  },
  'free-words': () => {
    freeAddWords();
  },
  'gen-words': () => {
    genAddWords();
  },
  'gen-save': () => {
    genSave();
  },
  'gen-close': () => {
    waStop();
    $('#genDialog').close();
  },
  'ai-clear': (arg) => {
    const job = aiJob(arg);
    if (!job?.item || !confirm('AI 결과를 지울까요?')) return;
    job.clear();
    persist();
    render();
  },
  'qwen-remove': () => {
    if (!confirm('서버에 저장한 DashScope API 키를 지울까요?')) return;
    aiFetch('qwen', { remove: true }).then((r) => { aiInfo = r; ttsReset(); renderSettings(); render(); }).catch((err) => alert(`키를 지우지 못했습니다.\n\n${aiErrorLine(err)}`));
  },
  'ai-remove': () => {
    if (!confirm('서버에 저장한 Gemini API 키를 지울까요?')) return;
    aiFetch('config', { remove: true }).then((r) => { aiInfo = r; renderSettings(); render(); }).catch((err) => alert(`키를 지우지 못했습니다.\n\n${aiErrorLine(err)}`));
  },
});
