'use strict';
/* 我的中文本 — 앱 본체
   불러오는 순서: config.js(기본값) → version.js(버전) → app.js(이 파일)
   큰 흐름: 데이터 → 상태 → 저장 → 보관함 → 동기화 → 화면 → 이벤트 → 시작 */

/* ========================= 유틸 ========================= */
const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = (s) => esc(s).replace(/\n/g, '<br>');
const has = (s) => String(s ?? '').trim() !== '';
// 공유 링크로 연 화면 (share.php가 넣어 줌): 받은 학습지를 학습 모드로 보여 주기만 하고, 이 브라우저에는 아무것도 저장하지 않습니다.
const SHARE = window.SHARE_VIEW && typeof window.SHARE_VIEW === 'object' ? window.SHARE_VIEW : null;
function getPath(obj, path) {
  return path.split('.').reduce((a, k) => (a == null ? a : a[k]), obj);
}
function setPath(obj, path, val) {
  const ks = path.split('.');
  const last = ks.pop();
  const target = ks.reduce((a, k) => a[k], obj);
  target[last] = val;
}
function splitPath(path) {
  const i = path.lastIndexOf('.');
  return [path.slice(0, i), Number(path.slice(i + 1))];
}
const times = (n, make) => Array.from({ length: n }, () => make());
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ========================= 설정 (테마·디데이·대사) =========================
   화면의 「더보기 → 설정」에서 바꾼 값은 이 기기에 저장되고, config.js의 CONFIG는 기본값으로만 쓰입니다. */
const THEMES = [
  ['banana', '바나나', '#ffe135'],
  ['mint', '민트', '#4fe3b0'],
  ['cherry', '체리', '#ff6b8a'],
  ['lavender', '라벤더', '#b79cff'],
  ['sky', '하늘', '#5ec8ff'],
  ['tangerine', '귤', '#ff9a3c'],
  ['ink', '먹', '#c9c9c9'],
];
const settingsKey = CONFIG.storageKey + '.settings';
let settings = (() => {
  if (SHARE) return SHARE.settings && typeof SHARE.settings === 'object' ? SHARE.settings : {}; // 만든 사람의 테마
  try {
    const v = JSON.parse(localStorage.getItem(settingsKey) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch (e) { return {}; }
})();
function saveSettings() {
  if (SHARE) return;
  try { localStorage.setItem(settingsKey, JSON.stringify(settings)); } catch (e) { /* 저장소 사용 불가 */ }
}
const isHex = (c) => /^#[0-9a-f]{6}$/i.test(String(c || ''));
const ddayList = () => (Array.isArray(settings.ddays) ? settings.ddays : CONFIG.ddays);
const quoteList = () => (Array.isArray(settings.quotes) ? settings.quotes : CONFIG.quotes.map((q) => ({ ...q, src: CONFIG.quoteSource })));
// 이 디자인은 「검정 + 밝은 강조색」이라, 너무 어두운 색을 고르면 글씨가 안 보입니다.
// 검정 글씨와 대비가 4.5:1이 될 때까지 흰색을 섞어 밝게 맞춥니다.
function readableAccent(hex) {
  const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  const lum = (c) => {
    const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const INK = 0.0056; // #111111
  for (let t = 0; t <= 1; t += 0.05) {
    const c = rgb.map((v) => Math.round(v + (255 - v) * t));
    if ((lum(c) + 0.05) / (INK + 0.05) >= 4.5) return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  return '#ffffff';
}
function themeColor() {
  if (settings.theme === 'custom' && isHex(settings.color)) return readableAccent(settings.color);
  return (THEMES.find((t) => t[0] === settings.theme) || THEMES[0])[2];
}
// 바탕: 검정(기본) / 화이트. 화이트면 <html class="light"> → style.css 맨 아래 블록
const isLight = () => settings.tone === 'light';
function applyTheme() {
  document.documentElement.style.setProperty('--banana', themeColor());
  document.documentElement.classList.toggle('light', isLight());
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isLight() ? '#ffffff' : '#111111');
  if (SHARE) return;
  try {
    localStorage.setItem(CONFIG.storageKey + '.accent', themeColor()); // 사용법 페이지도 같은 색으로
    localStorage.setItem(CONFIG.storageKey + '.tone', isLight() ? 'light' : '');
  } catch (e) { /* 저장소 사용 불가 */ }
}
// 처음 고칠 때 기본값을 설정으로 복사해 둡니다.
function ownSettingList(key) {
  if (key === 'ddays' && !Array.isArray(settings.ddays)) settings.ddays = ddayList().map((d) => ({ ...d }));
  if (key === 'quotes' && !Array.isArray(settings.quotes)) settings.quotes = quoteList().map((q) => ({ ...q }));
  return settings[key];
}
function settingsChanged(rerender = false) {
  settings._at = Date.now(); // 기기 간에 최신 설정을 고르는 기준
  saveSettings();
  planSettingsSync();
  applyTheme();
  renderDday();
  renderQuote();
  if (rerender) renderSettings();
}

/* ========================= 학습지 데이터 =========================
   학습지 한 장(lesson)의 모양과, 예전 형식·빈 칸을 안전하게 채우는 normalize. */
const blank = {
  word: () => ({ hanzi: '', pinyin: '', pos: '', meaning: '', example: '', known: false, from: '' }),
  listening: () => ({ type: 'detail', cue: '', script: '', question: '', options: ['', '', '', ''], answer: '', explain: '', focus: '', mine: '', checked: false, attempts: [], lastResult: '' }),
  sentence: () => ({ zh: '', pinyin: '', ko: '', point: '' }),
  writing: () => ({ kind: 'essay100', label: '', guide: '', target: 0, prompt: '', hints: '', answer: '', mine: '', revealed: false, grade: '' }),
  question: () => ({ type: 'choice', q: '', options: ['', '', '', ''], answer: '', explain: '', mine: '', checked: false, attempts: [], lastResult: '' }),
  passage: () => ({ title: '', passage: '', translation: '', questions: times(3, blank.question) }),
};
// 독해 지문: 첫 지문은 예전 그대로 reading, 「지문 추가」로 늘린 지문은 readingMore (없으면 저장하지 않음 → 예전 기록과 같은 모양)
const passageBases = (L = state) => ['reading', ...(L.readingMore || []).map((_, j) => `readingMore.${j}`)];
const passagesOf = (L = state) => [L.reading, ...(L.readingMore || [])];
const allReadingQs = (L = state) => passagesOf(L).flatMap((P) => P.questions);
const defaultWritingSet = () => [
  { ...blank.writing(), kind: 'essay100', label: '100자 서술', guide: '그림·자료 기반', target: 100 },
  { ...blank.writing(), kind: 'essay200', label: '200자 서술', guide: '주제 제시형', target: 200 },
];
function newLesson() {
  const D = CONFIG.defaults;
  return {
    meta: { title: '', date: today(), fileName: '' },
    review: [], // 지난 회차에서 넘어온 못 외운 단어
    words: times(D.words, blank.word),
    listening: times(D.listening, blank.listening),
    sentences: times(D.sentences, blank.sentence),
    writing: defaultWritingSet(),
    reading: { title: '', passage: '', translation: '', questions: times(D.questions, blank.question) },
    memo: '',
  };
}
// 단어 학습지: 단어만 모아 외우는 별도 학습지 (보관함에 따로 저장, 모아 복습에도 포함)
function newVocab() {
  const v = newLesson();
  v.meta.kind = 'vocab';
  v.words = times(CONFIG.defaults.vocabWords, blank.word); // 표에 바로 적을 수 있게 빈 줄을 미리
  v.listening = [];
  v.sentences = [];
  v.reading.questions = [];
  return v;
}
// 빈 줄이 기본 개수보다 적으면 채워 둡니다 (예전에 만든 단어 학습지 포함)
function padVocab(lesson) {
  const need = CONFIG.defaults.vocabWords - lesson.words.length;
  if (need > 0) lesson.words.push(...times(need, blank.word));
  return lesson;
}
const isBlankWord = (w) => !['hanzi', 'pinyin', 'pos', 'meaning', 'example'].some((k) => has(w[k]));
// 마지막으로 적은 단어 바로 다음 줄부터 이어서 채우고, 줄이 모자라면 끝에 붙입니다 (중간 빈 줄은 건드리지 않음)
function appendAfterLast(words, add) {
  let at = words.length;
  while (at > 0 && isBlankWord(words[at - 1])) at--;
  add.forEach((w, k) => { if (at + k < words.length) words[at + k] = w; else words.push(w); });
  return at; // 첫 단어가 들어간 위치
}
// 프리노트: 제목·날짜·큰 글 칸 하나 + 접힌 단어·메모. 일기·다른 문제를 그대로 붙여 넣는 자유 공간
function newFree() {
  const L = newLesson();
  Object.assign(L.meta, { kind: 'free' });
  Object.assign(L, { words: times(5, blank.word), listening: [], sentences: [], writing: [], free: { text: '' } });
  L.reading.questions = [];
  return L;
}
const isVocabLesson = (lesson) => lesson?.meta?.kind === 'vocab';
const isFreeLesson = (lesson) => lesson?.meta?.kind === 'free';
const entryIsVocab = (e) => !!e && (e.kind === 'vocab' || isVocabLesson(e.lesson));
// 불러온 파일이 일부 비어 있거나 옛 형식이어도 안전하게 채워 넣기
function normalize(d) {
  const base = newLesson();
  if (!d || typeof d !== 'object') return base;
  const fix = (arr, make) =>
    Array.isArray(arr) ? arr.map((x) => Object.assign(make(), x && typeof x === 'object' ? x : {})) : null;
  // 듣기·독해 문제: 보기 4칸, 회독 기록은 O/X만, 오답 표시가 없던 예전 기록은 마지막 결과로
  const fixChoice = (q) => {
    const opts = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
    while (opts.length < 4) opts.push('');
    q.options = opts.map((o) => String(o ?? ''));
    q.attempts = Array.isArray(q.attempts) ? q.attempts.filter((v) => v === 'O' || v === 'X') : [];
    q.lastResult = q.lastResult === 'O' || q.lastResult === 'X' ? q.lastResult : '';
    q.wrong = typeof q.wrong === 'boolean' ? q.wrong : q.lastResult === 'X';
    return q;
  };
  const fixPassage = (r, dq) => ({
    title: String(r.title ?? ''),
    passage: String(r.passage ?? ''),
    translation: String(r.translation ?? ''),
    questions: (fix(r.questions, blank.question) || dq).map(fixChoice),
    ...(r.ai && typeof r.ai === 'object' ? { ai: r.ai } : {}), // AI 문장 풀이 (있을 때만 저장)
  });
  const r = d.reading && typeof d.reading === 'object' ? d.reading : {};
  const more = Array.isArray(d.readingMore) ? d.readingMore.filter((x) => x && typeof x === 'object').map((x) => fixPassage(x, [])) : [];
  const ws = fix(d.writing, blank.writing) || [];
  const out = {
    meta: Object.assign(base.meta, d.meta || {}),
    review: fix(d.review, blank.word) || [],
    words: fix(d.words, blank.word) || base.words,
    listening: (fix(d.listening, blank.listening) || base.listening).map(fixChoice),
    sentences: fix(d.sentences, blank.sentence) || base.sentences,
    writing: Array.from({ length: Math.max(base.writing.length, ws.length) }, (_, i) => Object.assign({}, base.writing[i] || blank.writing(), ws[i] || {})),
    reading: fixPassage(r, base.reading.questions),
    memo: typeof d.memo === 'string' ? d.memo : '',
  };
  if (more.length) out.readingMore = more;
  if (d.free && typeof d.free === 'object') out.free = { text: String(d.free.text ?? ''), ...(d.free.ai && typeof d.free.ai === 'object' ? { ai: d.free.ai } : {}) };
  else if (isFreeLesson(out)) out.free = { text: '' };
  return out;
}
const cloneLesson = (lesson = state) => JSON.parse(JSON.stringify(normalize(lesson)));
// 같은 내용이 이미 보관돼 있는지 빠르게 비교하기 위한 지문
// 외움 체크(known)는 단어 외움 상태(marks)에 따로 있으므로 비교에서 뺍니다.
function fingerprint(lesson) {
  const s = JSON.stringify(normalize(lesson), (k, v) => (k === 'known' ? undefined : v));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}:${h >>> 0}`;
}
function lessonHasContent(lesson) {
  const x = normalize(lesson);
  return (
    x.words.some((w) => has(w.hanzi)) ||
    x.listening.some((q) => has(q.question) || has(q.script) || !!q.audio?.id) ||
    x.sentences.some((s) => has(s.zh)) ||
    x.writing.some((w) => has(w.prompt)) ||
    passagesOf(x).some((P) => has(P.passage) || P.questions.some((q) => has(q.q))) ||
    has(x.memo) || has(x.free?.text)
  );
}
function carryWords(lesson = state) {
  const seen = new Set();
  return [...lesson.review, ...lesson.words.map((w) => ({ ...w, from: w.from || lesson.meta.date }))].filter((w) => {
    const k = String(w.hanzi ?? '').trim();
    if (!k || isKnown(w) || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map((w) => ({ ...blank.word(), ...w, known: false }));
}
// 「지난 회차 단어」 제목: 외운 단어는 빼고 남은 개수를 보여 줌
function reviewCount(list) {
  const all = list.filter((w) => has(w.hanzi));
  const left = all.filter((w) => !isKnown(w)).length;
  return left === all.length ? `复习 · ${all.length}개` : `复习 · 남음 ${left} / ${all.length}개`;
}
function progress(lesson = state) {
  return {
    review: lesson.review.filter((w) => has(w.hanzi) && !isKnown(w)).length, // 지난 회차 중 아직 못 외운 것
    unknown: lesson.words.filter((w) => has(w.hanzi) && !isKnown(w)).length,
    wrong: [...lesson.listening, ...allReadingQs(lesson)].filter((q) => q.wrong).length,
    carry: carryWords(lesson).length,
  };
}
function attemptStats(q) {
  const list = Array.isArray(q?.attempts) ? q.attempts : [];
  const wrong = list.filter((x) => x === 'X').length;
  return { list, wrong, right: list.length - wrong };
}
function recordAttempt(q) {
  if (!has(q.mine)) return;
  const ok = q.mine === q.answer;
  q.attempts = [...(Array.isArray(q.attempts) ? q.attempts : []), ok ? 'O' : 'X'];
  q.lastResult = ok ? 'O' : 'X';
  q.wrong = !ok; // 틀리면 오답 표시, 다시 풀어 맞히면 해제
}

/* ========================= 병음: 숫자 → 성조 부호 =========================
   ni3 hao3 → nǐ hǎo, lv4 / lu:4 → lǜ, 5 또는 0은 경성 */
const TONES = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
function toneSyllable(syl, tone) {
  const s = syl.replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
  if (tone === 0 || tone === 5) return s;
  const low = s.toLowerCase();
  let idx = low.indexOf('a');
  if (idx < 0) idx = low.indexOf('e');
  if (idx < 0) idx = low.indexOf('ou');
  if (idx < 0) {
    for (let k = low.length - 1; k >= 0; k--) {
      if ('aeiouü'.includes(low[k])) { idx = k; break; }
    }
  }
  if (idx < 0) return s + tone;
  const mark = TONES[low[idx]][tone - 1];
  const upper = s[idx] !== low[idx];
  return s.slice(0, idx) + (upper ? mark.toUpperCase() : mark) + s.slice(idx + 1);
}
function numToTone(text) {
  return String(text ?? '').replace(/([A-Za-zÜü:]+)([0-5])/g, (m, syl, t) =>
    /[aeiouvüAEIOUVÜ]/.test(syl) ? toneSyllable(syl, Number(t)) : m
  );
}

/* ========================= 작문 비교 (글자 단위 LCS) ========================= */
const HALF_PUNCT = { ',': '，', '.': '。', '?': '？', '!': '！', ':': '：', ';': '；', '(': '（', ')': '）' };
const normZh = (s) => String(s ?? '').replace(/\s+/g, '').replace(/[,.?!:;()]/g, (c) => HALF_PUNCT[c]);
function lcsMarks(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let x = n - 1; x >= 0; x--)
    for (let y = m - 1; y >= 0; y--)
      dp[x][y] = a[x] === b[y] ? dp[x + 1][y + 1] + 1 : Math.max(dp[x + 1][y], dp[x][y + 1]);
  const ka = new Array(n).fill(false), kb = new Array(m).fill(false);
  let x = 0, y = 0;
  while (x < n && y < m) {
    if (a[x] === b[y]) { ka[x] = kb[y] = true; x++; y++; }
    else if (dp[x + 1][y] >= dp[x][y + 1]) x++;
    else y++;
  }
  return [ka, kb, dp[0][0]];
}

/* ========================= 상태 =========================
   state: 화면의 학습지 / library: 보관함 / session: 지금 학습지가 어디서 왔는지 / reviewSession: 복습·단어 학습지 중일 때 */
let state = newLesson();
let library = [];
let archivePending = new Map(), archiveBusy = false;
// 보관 기록 버전 확인 (api.php ?archive의 base): 고치기 시작할 때 본 서버 버전('' = 서버에 없던 기록).
// archivePatches: 모아 복습처럼 풀이 기록만 바꾼 기록은 그 변경(ops)만 기억해 두고, 서버 쪽이 바뀌었으면 최신본에 다시 적용
let archiveBase = new Map(), archivePatches = new Map();
let draftState = null;
let draftUi = null;
let reviewSession = null;
let session = { source: 'new', label: '새 학습지', syncable: true };
let ui = { mode: 'edit', hidePinyin: false, hideMeaning: false, printMode: 'answer', wordDir: 'zh', wordOrder: null, shelfOpen: false, shelfDateQuery: '', shelfTitleQuery: '', shelfKind: '' };
let printing = false;
const isReviewing = () => !!reviewSession;
const isVocab = () => !!reviewSession && !!reviewSession.vocab;
const isCollecting = () => isReviewing() && !!reviewSession.collect;
// 복습·단어 학습지를 열기 전에 지금 학습지와 화면 상태를 기억해 둡니다 (닫으면 그대로 돌아옴)
function stashDraft() {
  draftState = cloneLesson(state);
  // fp: 복습 중 외움 체크 등이 학습지에도 반영됐는지 돌아올 때 비교 (바뀌었으면 동기화)
  draftUi = { mode: ui.mode, wordOrder: ui.wordOrder, session: { ...session }, fp: fingerprint(state) };
}
function hasContent() {
  return lessonHasContent(state);
}

/* ========================= 이 기기에 저장 (localStorage) ========================= */
let saveTimer = null, syncTimer = null, archiveTimer = null, due = 0;
const CACHE_LESSONS = 40; // 이 기기에 내용까지 저장해 둘 최근 기록 수 (나머지는 서버에서 받아 옴)
let baseAt = null, dirty = false, busy = false, queued = false;
let observed = JSON.stringify(state);
let offlineText = '오프라인 · 이 기기에만 저장됨';
const localOnlyText = '불러온 기록 편집 중 · 이 기기에 저장됨';
const localText = () => (isArchiveEdit() ? '보관 기록 · 보관함에 자동 저장' : localOnlyText); // 보관함에서 연 기록은 보관함으로 동기화됨
const vocabText = '단어 학습지 · 보관함에 자동 저장';
let syncText = offlineText;
function setStatus(msg) {
  const el = $('#saveStatus');
  if (el) el.textContent = msg;
}
function trackLesson() {
  const next = JSON.stringify(state);
  if (next === observed) return;
  observed = next;
  if (isVocab()) {
    // 단어 학습지는 고친 내용을 보관함 기록에 바로 저장 (서버 보관함으로 동기화)
    clearTimeout(archiveTimer);
    archiveTimer = setTimeout(() => { if (isVocab()) saveReviewResult(true); }, 1500);
    return;
  }
  if (isReviewing()) return;
  if (session.source === 'archive' && session.archiveId) {
    // 보관함에서 연 기록은 고친 내용을 그 기록에 바로 반영 (서버 보관함으로 동기화)
    clearTimeout(archiveTimer);
    archiveTimer = setTimeout(() => { if (saveToLibrary(true)) { persist(); renderShelf(); } }, 3000);
    return;
  }
  dirty = true;
  due = Date.now() + 3000;
  syncText = canSyncLesson() && navigator.onLine ? `이 기기에 저장 중 · ${where()} 동기화 대기` : (session.syncable ? offlineText : localText());
  planSync();
}
function scheduleSave() {
  trackLesson();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 300);
}
/* ========================= 되돌리기 =========================
   고치기 전 모습을 100번까지 기억합니다. 글자 칸에서는 한 단어씩(띄어쓰기·문장부호·잠깐 멈춤·중국어 입력 확정 단위),
   다른 학습지를 열면 기억을 비웁니다. Ctrl+Z / ⌘Z 되돌리기, Ctrl+Shift+Z · Ctrl+Y / ⌘⇧Z 다시 실행. 버튼은 두지 않습니다. */
const undoStack = [], redoStack = [];
let undoBase = null, undoRef = null, undoField = null, undoKind = '', undoAt = 0;
function checkpoint() {
  if (SHARE) return;
  const cur = JSON.stringify(state);
  if (undoRef !== state) { undoStack.length = 0; redoStack.length = 0; undoRef = state; undoBase = cur; return; } // 다른 학습지
  if (cur === undoBase) return;
  redoStack.length = 0; // 새로 고치면 다시 실행할 것은 사라짐
  undoStack.push(undoBase);
  if (undoStack.length > 100) undoStack.shift();
  undoBase = cur;
}
function undo(redo = false) {
  undoField = null;
  checkpoint(); // 아직 기억 안 한 마지막 변경까지 먼저 담기
  const [from, to] = redo ? [redoStack, undoStack] : [undoStack, redoStack];
  const prev = from.pop();
  if (!prev) return;
  to.push(undoBase);
  state = normalize(JSON.parse(prev));
  undoRef = state; undoBase = JSON.stringify(state);
  ui.wordOrder = null; ui.card = null; pickKey = null; pickSet = new Set();
  persist();
  render();
}
function persist() {
  clearTimeout(saveTimer);
  if (deviceWiped) return; // 접속 해제 직후: 지운 기록을 다시 쓰지 않음
  if (!undoField) checkpoint();
  if (SHARE) return;
  try {
    trackLesson();
    const lesson = isReviewing() && draftState ? draftState : state;
    // 복습 중이면 복습 상태도 함께 저장해 새로고침 뒤에 그대로 이어 갑니다.
    const review = isReviewing() ? { session: reviewSession, lesson: state, draftUi } : null;
    const stored = library.map((x, i) => (!web || i < CACHE_LESSONS || archivePending.get(x.id) ? x : { id: x.id, title: x.title, date: x.date, savedAt: x.savedAt, ...(x.kind ? { kind: x.kind } : {}), ...(x.sents != null ? { sents: x.sents } : {}), ...(Array.isArray(x.hz) ? { hz: x.hz } : {}) }));
    localStorage.setItem(CONFIG.storageKey, JSON.stringify({ lesson, library: stored, archivePending: [...archivePending], archiveBase: [...archiveBase], archivePatches: [...archivePatches], ui, sync: { baseAt, dirty }, session, review, marks, marksPending: [...marksPending] }));
    setStatus(syncText);
  } catch (e) {
    setStatus('자동 저장 실패 · 파일로 저장하십시오');
  }
  updateFooter();
}
function restore() {
  if (SHARE) {
    state = normalize(SHARE.lesson);
    observed = JSON.stringify(state);
    ui.mode = 'study';
    session = { source: 'share', label: '공유된 학습지', syncable: false };
    syncText = '읽기 전용';
    return;
  }
  try {
    const raw = localStorage.getItem(CONFIG.storageKey);
    if (!raw) return;
    const p = JSON.parse(raw);
    state = normalize(p.lesson);
    library = Array.isArray(p.library) ? p.library.filter((x) => x && typeof x === 'object') : [];
    observed = JSON.stringify(state);
    archivePending = new Map(p.archivePending ?? library.map(x => [x.id, true]));
    archiveBase = new Map((Array.isArray(p.archiveBase) ? p.archiveBase : []).filter(([id]) => archivePending.has(id)));
    archivePatches = new Map((Array.isArray(p.archivePatches) ? p.archivePatches : []).filter(([id, ops]) => archivePending.get(id) && Array.isArray(ops)));
    baseAt = p.sync?.baseAt || null;
    dirty = p.sync ? !!p.sync.dirty : !!p.lesson;
    ui = Object.assign(ui, p.ui || {});
    session = Object.assign(session, p.session || {});
    if (p.marks && typeof p.marks === 'object') for (const [k, m] of Object.entries(p.marks)) if (validMark(m)) marks[k] = m;
    marksPending = new Set(Array.isArray(p.marksPending) ? p.marksPending.filter((k) => marks[k]) : []);
    const r = p.review;
    if (r && r.session && r.session.id && r.lesson) {
      // 복습 세션 이어 가기: 원래 학습지는 draft로, 복습 중인 기록을 화면에
      draftState = state;
      draftUi = r.draftUi || null;
      reviewSession = r.session;
      state = normalize(r.lesson);
      observed = JSON.stringify(state);
      syncText = reviewSession.vocab ? vocabText : '복습 이어서 하는 중';
    } else if (session.source === 'review') {
      // 예전 저장본은 복습 정보가 없으므로, 원래 학습지의 세션으로 되돌립니다.
      session = p.review?.draftUi?.session || { source: 'new', label: '새 학습지', syncable: true };
    }
  } catch (e) {
    /* 저장본이 깨졌으면 새로 시작 */
  }
}

/* ========================= 단어 외움 상태 =========================
   외움은 한자마다 하나입니다: marks[한자] = { k: 1(외움)|0, at: 바꾼 시각 }.
   학습지·보관 기록 안의 known 칸은 사본이고, 화면은 언제나 marks를 따릅니다(isKnown).
   그래서 지난 회차로 넘어간 사본이 여러 개여도 체크는 한 군데에만 남습니다.
   서버(api.php ?words)에는 단어마다 합쳐 올리고, 더 나중에 바꾼 쪽이 이깁니다. */
let marks = {};
let marksPending = new Set(); // 서버에 아직 안 올린 한자
let marksPulled = false, marksBusy = false, marksTimer = null;
const marksMigratedKey = CONFIG.storageKey + '.marksMigrated';
const marksMigrated = () => { try { return !!localStorage.getItem(marksMigratedKey); } catch (e) { return false; } };
const wkey = (w) => String(w?.hanzi ?? '').trim();
const validMarkKey = (k) => new TextEncoder().encode(k).length <= 1000; // api.php ?words와 같은 한도
const validMark = (m) => !!m && typeof m === 'object' && (m.k === 0 || m.k === 1) && typeof m.at === 'string' && m.at.length > 0 && m.at.length <= 64;
function isKnown(w) {
  const m = marks[wkey(w)];
  return m ? m.k === 1 : !!w?.known;
}
// 사본(known 칸)을 marks에 맞춥니다. 바뀐 칸 수를 돌려줌.
function applyMarks(L) {
  if (!L) return 0;
  let n = 0;
  for (const w of [...(L.words || []), ...(L.review || [])]) {
    const m = marks[wkey(w)];
    if (m && !!w.known !== (m.k === 1)) { w.known = m.k === 1; n++; }
  }
  return n;
}
function setKnown(hanzi, known) {
  const k = String(hanzi ?? '').trim();
  if (!k) return;
  let at = new Date().toISOString();
  const prev = marks[k];
  if (prev && prev.at >= at) at = new Date(Date.parse(prev.at) + 1).toISOString(); // 기기 시계가 뒤로 가도 바뀐 순서 유지
  marks[k] = { k: known ? 1 : 0, at };
  marksPending.add(k);
  applyMarks(state);
  if (draftState) applyMarks(draftState);
  planMarksSync();
}
/* 예전 기록의 체크(사본)를 marks로 옮겨 옵니다. marks에 없는 한자만, 최근 기록의 상태를 따릅니다.
   이렇게 옮긴 값의 시각은 '0:'으로 시작해 실제로 누른 체크(2026-…)보다 언제나 오래된 것으로 칩니다. */
function adoptMarks() {
  const pool = [];
  const cur = isReviewing() ? draftState : state;
  if (cur) pool.push({ date: cur.meta?.date || '', at: '~', L: cur }); // 지금 학습지: 같은 날짜 안에서 가장 최근
  if (isReviewing() && !reviewSession.collect) pool.push({ date: state.meta?.date || '', at: '~', L: state });
  for (const e of library) if (e.lesson) pool.push({ date: e.lesson.meta?.date || e.date || '', at: e.savedAt || '', L: e.lesson });
  pool.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at).localeCompare(String(a.at)));
  let n = 0;
  for (const x of pool) {
    for (const w of [...(x.L.words || []), ...(x.L.review || [])]) {
      const k = wkey(w);
      if (!k || marks[k]) continue;
      marks[k] = { k: w.known ? 1 : 0, at: `0:${x.date}:${x.at === '~' ? '~' : x.at}` };
      marksPending.add(k);
      n++;
    }
  }
  if (n) planMarksSync();
  return n;
}
function planMarksSync(delay = 1500) {
  clearTimeout(marksTimer);
  if (web) marksTimer = setTimeout(syncMarks, delay);
}
async function syncMarks() {
  if (!web || !navigator.onLine || marksBusy) return;
  if (!(await ensureAccess(false))) return;
  marksBusy = true;
  try {
    const put = {};
    for (const k of marksPending) if (validMark(marks[k]) && validMarkKey(k)) put[k] = marks[k];
    for (const k of marksPending) if (!validMarkKey(k)) marksPending.delete(k); // 서버가 받지 않는 한자 칸 (너무 긴 글)
    const data = await api({ put }, 'words');
    for (const k of Object.keys(put)) if (marks[k] && marks[k].at === put[k].at) marksPending.delete(k);
    let changed = false;
    for (const [k, m] of Object.entries(data.marks || {})) {
      if (!validMark(m)) continue;
      const cur = marks[k];
      if (!cur || m.at > cur.at) { marks[k] = { k: m.k, at: m.at }; changed = true; }
    }
    const first = !marksPulled;
    // 서버에 있는 체크를 먼저 받은 뒤에 예전 기록을 옮겨 옵니다 (다른 기기에서 누른 체크를 덮지 않게).
    // 이 기기에서 처음 한 번은 보관 기록을 모두 받아, 기록 전체를 보고 최근 기록의 체크를 따릅니다.
    let complete = true;
    if (first && !marksMigrated()) {
      mergeLibrary(await api({ add: [], remove: [] }, 'archive')); // 보관함 목록부터 (시작할 때 아직 안 받았을 수 있음)
      complete = await loadAllEntries(true);
      renderShelf();
    }
    marksPulled = true;
    if (first && adoptMarks()) changed = true;
    if (first && complete) { try { localStorage.setItem(marksMigratedKey, '1'); } catch (e) { /* 저장소 사용 불가 */ } }
    if (changed) {
      applyMarks(state);
      if (draftState) applyMarks(draftState);
      persist();
      renderWhenIdle();
    }
    if (marksPending.size) planMarksSync(first ? 300 : 3000);
  } catch (err) {
    if (err.status === 401) authLost();
    else marksFailed(err);
  } finally { marksBusy = false; }
}
// 외움 체크를 서버에 올리지 못함: 홈·통계는 서버 기록으로 세므로 그 체크가 빠집니다. 페이지마다 한 번 원인과 함께 알림.
let marksFailShown = false;
function marksFailed(err) {
  if (marksFailShown || !marksPending.size) return;
  marksFailShown = true;
  const cause = err.name === 'AbortError' ? '서버 응답이 10초 넘게 없음'
    : err.status ? `서버 응답 ${err.status}${err.message ? ` (${err.message})` : ''}`
    : '서버에 연결하지 못함';
  alert(`외움 체크 ${marksPending.size}개를 서버에 올리지 못했습니다. 이 기기에는 남아 있고 다음에 다시 올립니다.\n\n원인: ${cause}`);
}

/* ========================= 보관함 ========================= */
// 이 기록을 고치기 전, 이 기기가 아는 서버 버전. 이미 안 올린 변경이 있으면 그때 기억한 값 (모르면 null = 확인 없이 올림)
function baseFor(id) {
  if (archivePending.has(id)) return archiveBase.has(id) ? archiveBase.get(id) : null;
  return library.find((x) => x.id === id)?.savedAt || '';
}
function archiveChange(id, add, base = baseFor(id)) {
  if (!archivePending.has(id) && base !== null) archiveBase.set(id, base);
  if (!add) { archiveBase.delete(id); archivePatches.delete(id); }
  archivePending.set(id, add);
  if (web) queueMicrotask(() => syncArchive(true));
}
const newArchiveId = () => `arc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
function archiveEntry(lesson = state) {
  const copy = cloneLesson(lesson);
  const vocab = isVocabLesson(copy), free = isFreeLesson(copy);
  const untitled = vocab ? '단어 학습지' : free ? '프리노트' : '제목 없음';
  return {
    id: newArchiveId(),
    savedAt: new Date().toISOString(),
    date: copy.meta.date || today(),
    title: (copy.meta.title || untitled).trim() || untitled,
    ...(vocab ? { kind: 'vocab' } : free ? { kind: 'free' } : copy.meta.ai ? { kind: 'ai' } : {}),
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
  const entry = upsertArchive(state, (state.meta.lid && sameLessonId(state)) || session.archiveId || sameLessonId(state));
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
    if (!lessonHasContent(state)) return false; // 빈 단어 학습지는 보관하지 않음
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
function mergeLibrary(data) {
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
    return library.find((x) => x.id === id && x.lesson) || null;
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
  if (canSyncLesson()) syncTimer = setTimeout(syncLesson, delay);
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
  if (busy) { queued = true; return; }
  busy = true;
  try {
    if (!(await ensureAccess(true))) { setStatus(syncText = '이 기기에만 저장됨 · 접속 문구(비밀번호) 미입력'); return; }
    if (!settingsPulled) syncSettings(); // 접속 문구를 막 넣은 경우: 설정도 바로 맞춤
    if (!marksPulled) syncMarks();
    const remote = await api();
    // 받는 사이에 모아 복습·단어 학습지·복습을 열었으면 그 화면을 서버 학습지로 올리거나 덮어쓰지 않음
    if (!canSyncLesson()) return;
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
    trackLesson();
    dirty = observed !== sent;
    session.fresh = false;
    synced(reply.savedAt);
  } catch (err) {
    if (err.status === 409) planSync(Math.max(0, due - Date.now()));
    else if (err.status === 401) {
      authLost();
      setStatus(syncText = authErrorText());
    } else setStatus(syncText = offlineText);
  } finally {
    busy = false;
    if (queued) { queued = false; planSync(Math.max(0, due - Date.now())); }
  }
}
// 설정(테마·디데이·대사): 기기마다 바꾼 시각(_at)을 비교해 더 나중 것을 따릅니다.
let settingsTimer = null, settingsPulled = false;
function planSettingsSync() {
  clearTimeout(settingsTimer);
  if (web) settingsTimer = setTimeout(syncSettings, 1500);
}
async function syncSettings() {
  if (!web || !navigator.onLine || !(await ensureAccess(false))) return;
  try {
    const remote = (await api(null, 'settings'))?.settings;
    settingsPulled = true;
    const rAt = Number(remote?._at) || 0;
    const lAt = Number(settings._at) || (Object.keys(settings).length ? 1 : 0); // 시각 없는 예전 설정은 서버 쪽에 짐
    if (remote && typeof remote === 'object' && rAt > lAt) {
      settings = remote;
      saveSettings();
      applyTheme();
      renderDday();
      renderQuote();
    } else if (lAt > rAt) await api({ settings }, 'settings');
  } catch (e) { if (e.status === 401) authLost(); }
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
    let rounds = 0;
    do {
      if (++rounds > 8) throw new Error('보관함 버전이 계속 엇갈림');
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
          remove.push(id);
          sent.set(id, 'remove');
        } else sent.set(id, null);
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
        else if (v && v !== 'remove' && cur === true) archiveBase.set(id, v);
      }
      mergeLibrary(data);
      for (const id of conflicts) resolveConflict(id, (data.entries || []).find((e) => e.id === id));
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
    status(`보관함 ${where()} 동기화됨`);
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
    persist();
    renderShelf();
    let ok = true;
    if (web) {
      if (canSyncLesson()) {
        clearTimeout(syncTimer);
        await waitIdle(() => busy);
        due = 0;
        await syncLesson();
        ok = !dirty && !!baseAt;
      }
      // 보관함에 넣으면서 걸어 둔 동기화가 먼저 시작되게 한 박자 쉬고, 그게 끝난 뒤 한 번 더 (남은 것이 있으면 올림)
      await new Promise((r) => setTimeout(r, 0));
      await waitIdle(() => archiveBusy);
      await syncArchive(true);
      await waitIdle(() => archiveBusy);
      ok = ok && !archivePending.size;
    }
    if (!ok) {
      alert('서버에 저장하지 못했습니다.\n이 기기 보관함에는 저장됐습니다. 인터넷 연결을 확인하고 다시 눌러 주십시오.');
      return;
    }
    setStatus(web ? `${where()}에 저장했습니다 ${new Date().toTimeString().slice(0, 5)}` : '보관함에 저장했습니다');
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
// 서버 사이트: 못 올린 변경을 먼저 올리고 서버가 만든 백업을 받음 (서버 기록이 원본, 기록을 하나씩 받지 않아도 됨)
// 서버 없이 쓰거나 오프라인이면 이 기기 기록으로 만듦
async function saveFullBackup() {
  if (isVocab()) saveReviewResult(true);
  if (web && navigator.onLine) {
    if (!(await flushToServer())) { alert('서버에 아직 못 올린 변경이 있어 전체 백업을 받지 못했습니다.\n인터넷 연결을 확인하고 다시 눌러 주십시오.'); return; }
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
  if (!confirm(`${when} 전체 백업을 불러오시겠습니까?\n\n보관 기록 ${list.length}개를 보관함에 합치고, 지금 학습지와 설정을 백업한 것으로 바꿉니다.\n(지금 학습지는 보관함에 남겨 둡니다)`)) return;
  if (isReviewing()) closeReviewSession();
  // 보관함: 같은 기록은 더 최근에 저장된 쪽을 남김
  let added = 0;
  for (const e of list) {
    const cur = library.find((x) => x.id === e.id);
    if (cur && cur.savedAt >= e.savedAt && cur.lesson) continue;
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
  adoptMarks();
  applyMarks(state);
  settingsChanged();
  setBackupInfo({ at: Date.now(), snooze: 0 });
  persist();
  render();
  setStatus(`전체 백업을 불러왔습니다 · 보관 기록 ${added}개 반영`);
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
    if (!quiet) alert(err.status === 401 ? authErrorText() : '서버 백업을 받아오지 못했습니다. 잠시 뒤 다시 시도해 주십시오.');
    return null;
  }
}
async function downloadServerBackup(date, name = '서버백업') {
  setStatus('서버 백업 받는 중…');
  const p = await serverGet(`backup=${date || 'now'}`);
  setStatus(syncText);
  if (!p || p.kind !== 'full') return;
  download(`중국어노트_${name}_${date || today()}.json`, p);
  setBackupInfo({ at: Date.now(), snooze: 0 });
  setStatus(`${date ? '서버 백업' : '전체 백업'} · 보관 기록 ${(p.library || []).length}개`);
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
      ? data.backups.map((b) => `<div class="bk-row"><b>${esc(b.date.replace(/-/g, '.'))}</b><small>${kb(b.size)}</small>`
        + `<button class="mini ghost" data-action="backup-get" data-arg="${esc(b.date)}">받기</button>`
        + `<button class="mini" data-action="backup-restore" data-arg="${esc(b.date)}">불러오기</button></div>`).join('')
      : '<p class="bk-note">아직 자동 백업이 없습니다. 내일부터 하루 한 번 쌓입니다.</p>')
    + '<p class="bk-note"><button class="mini ghost" data-action="files-cleanup">쓰지 않는 파일 정리</button> 지운 문항의 듣기 파일 등</p>';
  $('#backupsDialog').showModal();
}
// 어느 학습지·백업에도 없는 듣기 파일(하루 지난 것)과 옛 음성 파일을 서버에서 지움
async function filesCleanup(btn) {
  if (!confirm('어느 학습지·보관함·자동 백업에도 없는 듣기 파일을 서버에서 지울까요?')) return;
  btn.disabled = true;
  try {
    const res = await fetch('./api.php?cleanup=1', { method: 'POST', cache: 'no-store', redirect: 'error', headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()) } });
    const data = await res.json().catch(() => null);
    if (res.status === 401) { authLost(); return; }
    if (!res.ok || !data) throw new Error(String(res.status));
    btn.textContent = data.removed ? `${data.removed}개 · ${fmtSize(data.bytes)} 지움` : '지울 파일 없음';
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
const player = { id: '', loading: '', speed: 1, up: null };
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
      <button class="mini ghost" data-action="audio-back" title="5초 뒤로">↺ 5초</button>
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
  document.querySelectorAll('#sec-listen .au-bar[data-au]').forEach((bar) => {
    const id = bar.dataset.au, mine = id === player.id;
    const btn = bar.querySelector('.au-play');
    btn.dataset.st = player.loading === id ? 'load' : mine && !au.paused ? 'pause' : 'play'; // 모양은 CSS로 그림 (글자 ▶·❚❚는 기기마다 크기가 달라짐)
    btn.setAttribute('aria-label', mine && !au.paused ? '멈춤' : '재생');
    const d = mine ? au.duration : NaN, t = mine ? au.currentTime : 0;
    const seek = bar.querySelector('.au-seek');
    if (document.activeElement !== seek) seek.value = Number.isFinite(d) && d > 0 ? Math.round((t / d) * 1000) : 0;
    bar.querySelector('.au-time').textContent = Number.isFinite(d) ? `${fmtTime(t)} / ${fmtTime(d)}` : fmtTime(t);
  });
}
['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'durationchange'].forEach((ev) => au.addEventListener(ev, paintPlayer));
// 다른 학습지로 바꾸거나 그 문항의 파일이 바뀌면 재생을 멈춤
function syncPlayer() {
  if (player.id && (!audioOn() || !state.listening.some((q) => q.audio?.id === player.id))) resetPlayer();
  paintPlayer();
}
async function audioPlay(path) {
  const q = getPath(state, path), id = q?.audio?.id;
  if (!id || player.loading) return;
  if (player.id === id) {
    if (au.paused) au.play().catch(() => {}); else au.pause();
    return;
  }
  let url = auCache.get(id);
  if (!url) {
    if (!(await ensureAccess(true))) return;
    player.loading = id;
    paintPlayer();
    try {
      const res = await fetch(`./api.php?audio=${id}`, { cache: 'no-store', redirect: 'error', headers: { 'X-Lesson-Key': encodeURIComponent(accessKey()) } });
      if (!res.ok || res.headers.get('X-Lesson-API') !== '1') throw Object.assign(new Error(), { status: res.status });
      url = URL.createObjectURL(await res.blob());
      auCache.set(id, url);
      if (auCache.size > 8) { const [old, u] = auCache.entries().next().value; if (old !== player.id) { URL.revokeObjectURL(u); auCache.delete(old); } }
    } catch (err) {
      if (err.status === 401) authLost();
      alert(err.status === 401 ? authErrorText()
        : err.status === 404 ? '서버에 이 문항의 듣기 파일이 없습니다. 다시 올려 주십시오.'
        : '듣기 파일을 받아오지 못했습니다. 잠시 뒤 다시 시도해 주십시오.');
      return;
    } finally {
      player.loading = '';
      paintPlayer();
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
  delete q.audio; // 서버 파일은 남김 (되돌리기용). 「쓰지 않는 파일 정리」로 지움
  persist();
  render();
}
document.addEventListener('input', (e) => {
  if (e.target.id === 'genMine') {
    gen.mine = e.target.value;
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
      if (hasContent() && !confirm('현재 작업 대신 이 파일을 여시겠습니까?')) return;
      draftState = null;
      draftUi = null;
      reviewSession = null;
      state = normalize(data);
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

/* ========================= 발음 (TTS) ========================= */
// 안드로이드 크롬은 cancel() 바로 뒤의 speak()를 삼킬 때가 있어, 읽는 중일 때만 멈추고 잠깐 뒤에 읽습니다.
// 음성 목록은 늦게 채워지는 일이 많아(안드로이드), 비어 있으면 voiceschanged를 1.5초까지 기다립니다.
// 기기 언어와 상관없이 중국어 음성을 직접 고릅니다: 기기 안에 받아 둔 음성(localService)을 먼저.
// 소리를 낼 수 없으면 알림창으로 한 번 알려 주고, 원인을 찾을 수 있게 음성 목록 요약을 덧붙입니다.
// 음성 언어 이름은 기기마다 zh-CN · zh_CN · cmn-Hans-CN 처럼 달라서, 언어 이름이나 음성 이름으로 찾습니다.
// 아이폰·아이패드: 첫 소리는 누른 순간에 바로 내야 해서(기다렸다 내면 사파리가 막음) 음성 목록을 기다리지 않고 곧장 읽습니다.
// 애플 기기에는 장난감 같은 음성(Eddy·Flo·Grandma 등, 이름에 eloquence)이 중국어로도 들어 있어 기본 음성(Tingting 등)을 먼저 고릅니다.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isZhVoice = (x) => /^(zh|cmn)([-_]|$)/i.test(x.lang) || /chinese|mandarin|中文|普通话|國語|国语|중국어/i.test(x.name);
const toyVoice = (x) => /eloquence|novelty/i.test(x.voiceURI || '') || /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/.test(x.name);
const zhVoice = () => {
  const all = speechSynthesis.getVoices().filter(isZhVoice);
  const vs = all.some((x) => !toyVoice(x)) ? all.filter((x) => !toyVoice(x)) : all;
  const mainland = (x) => /^(zh|cmn)[-_](CN|Hans)/i.test(x.lang);
  return vs.find((x) => mainland(x) && x.localService) || vs.find(mainland) || vs.find((x) => x.localService) || vs[0];
};
const noVoiceText = IOS
  ? '이 기기에서 중국어 발음을 재생하지 못했습니다.\n\n무음 모드를 끄고 볼륨을 올려 보십시오. 그래도 안 되면 설정 → 손쉬운 사용 → 읽기 및 말하기 → 음성 → 중국어에서 음성을 받아 주십시오. 받은 뒤에는 사파리(또는 홈 화면 앱)를 완전히 닫았다가(위로 밀어서 종료) 다시 열어 주십시오.'
  : '이 기기에서 중국어 발음을 재생하지 못했습니다.\n\n기기 설정 → 글자 읽어주기(TTS)에서 기본 엔진을 Google로 바꾸고, 중국어 음성 데이터를 받아 주십시오. 받은 뒤에는 브라우저를 완전히 닫았다가(최근 앱에서 밀어서 종료) 다시 열어 주십시오.';
let ttsWarned = false;
function ttsWarn(msg, why = '') {
  if (ttsWarned) return;
  ttsWarned = true;
  const vs = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
  const zh = vs.filter(isZhVoice);
  const langs = [...new Set(vs.map((x) => x.lang))].slice(0, 6).join(', ');
  alert(`${msg}\n\n[확인용] 음성 ${vs.length}개 · 중국어 ${zh.length}개${zh.length ? ` (${zh.slice(0, 3).map((x) => x.lang + (x.localService ? '' : ' 온라인')).join(', ')})` : vs.length ? ` (예: ${langs})` : ''}${why ? ` · ${why}` : ''}`);
}
const voicesReady = () => new Promise((resolve) => {
  if (speechSynthesis.getVoices().length) return resolve();
  const t = setTimeout(resolve, 5000);
  speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); resolve(); }, { once: true });
});
// 예문 등에 적어 둔 한글 뜻은 읽지 않습니다: 한글이 든 괄호째, 그리고 한글이 시작된 곳부터 다음 한자 앞까지 뺍니다.
// 예) 我打算明年去中国。 나는 내년에 중국에 갈 계획이다. → 我打算明年去中国。 / 他(그) 来了 → 他 来了
const HANGUL = '\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F';
function zhOnly(text) {
  return String(text ?? '')
    .replace(new RegExp(`[（(\\[【「][^）)\\]】」]*[${HANGUL}][^）)\\]】」]*[）)\\]】」]`, 'g'), ' ')
    .replace(new RegExp(`[${HANGUL}][^\\u3400-\\u9FFF]*`, 'g'), ' ')
    .replace(/\s+/g, ' ').trim();
}
// 첫 시도가 실패하면(엔진이 막 깨어나는 중이거나 음성 목록이 아직 덜 찬 경우가 많음) 조용히 한 번 더 해 보고,
// 그래도 안 될 때만 알림창을 띄웁니다. 다른 ▶를 눌러 바뀐 경우(speakGen)는 알리지 않습니다.
let speakGen = 0;
const waitVoices = (ms) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); resolve(); }, { once: true });
});
async function speak(raw, retry = false, rate = 0.9, device = false, gem = false) {
  const text = zhOnly(raw);
  if (!has(text)) return;
  if (!retry && !device && gem && ttsOn()) {
    const gen = ++speakGen;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (!(await geminiSpeak(text, rate, gen)) && gen === speakGen) speak(raw, false, rate, true);
    return;
  }
  if (typeof waStop === 'function') waStop();
  if (!('speechSynthesis' in window)) { ttsWarn(`이 브라우저는 발음 듣기를 지원하지 않습니다.\n\n${IOS ? '사파리' : '크롬'}에서 열어 주십시오.`); return; }
  const gen = retry ? speakGen : ++speakGen;
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  if (busy) speechSynthesis.cancel();
  if (!IOS || retry) { await voicesReady(); if (gen !== speakGen) return; }
  const v = zhVoice();
  const again = async (why) => {
    if (gen !== speakGen) return;
    if (!retry) { await waitVoices(2000); if (gen === speakGen) speak(raw, true, rate); }
    else ttsWarn(noVoiceText, why);
  };
  // 목록에서 중국어 음성을 못 찾아도 그냥 zh-CN으로 읽어 봅니다 (엔진이 알아서 고르는 기기가 많음). 실패하면 아래에서 알림.
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = rate;
  if (v) { u.voice = v; u.lang = v.lang; }
  let started = false;
  u.onstart = u.onend = () => { started = true; };
  u.onerror = (e) => { if (!started && e.error !== 'interrupted' && e.error !== 'canceled') again(`오류 ${e.error}`); };
  const go = () => { speechSynthesis.resume(); speechSynthesis.speak(u); };
  if (IOS && !retry) go(); else setTimeout(go, busy ? 80 : 0);
  // 오류도 없이 조용히 넘어가는 기기가 있어, 10초가 지나도 읽기 시작하지 않으면 한 번 더 해 보고 알립니다.
  setTimeout(() => { if (!started && !speechSynthesis.speaking) again('응답 없음'); }, 10000);
}
// 예문 속 그 단어에 형광펜 표시 (TTS 성조가 틀릴 때 눈으로 확인하도록).
// 한자 칸이 「打算/计划」, 「(一)点儿」처럼 적혀 있어도 예문에 실제로 나온 쪽을 찾아 칠합니다.
// 「帮忙 → 帮个忙」처럼 두 글자 사이가 떨어진 것(5자까지, 문장부호는 넘지 않음)도 찾아 두 글자만 칠합니다.
function exHtml(w) {
  const ex = String(w.example ?? '');
  const cands = new Set();
  for (const part of String(w.hanzi ?? '').split(/[\/／、,，;；\s]+/)) {
    const full = part.replace(/[()（）]/g, '').replace(/[～~…]/g, '');
    const short = part.replace(/[(（][^)）]*[)）]/g, '').replace(/[～~…]/g, '');
    for (const c of [full, short]) if (c.length) cands.add(c);
  }
  const reEsc = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const on = new Array(ex.length).fill(false);
  const hit = [...cands].sort((a, b) => b.length - a.length).filter((c) => ex.includes(c));
  if (hit.length) {
    for (const m of ex.matchAll(new RegExp(hit.map(reEsc).join('|'), 'g'))) on.fill(true, m.index, m.index + m[0].length);
  }
  for (const c of cands) {
    const ch = [...c];
    if (ch.length !== 2 || !/^\p{Script=Han}{2}$/u.test(c)) continue;
    const re = new RegExp(`${reEsc(ch[0])}[^\\s\\p{P}]{1,5}?${reEsc(ch[1])}`, 'gu');
    for (const m of ex.matchAll(re)) {
      if (on.slice(m.index, m.index + m[0].length).some(Boolean)) continue;
      on.fill(true, m.index, m.index + ch[0].length);
      on.fill(true, m.index + m[0].length - ch[1].length, m.index + m[0].length);
    }
  }
  let out = '', i = 0;
  while (i < ex.length) {
    let j = i;
    while (j < ex.length && on[j] === on[i]) j++;
    out += on[i] ? `<mark class="ex-hl">${esc(ex.slice(i, j))}</mark>` : esc(ex.slice(i, j));
    i = j;
  }
  return out;
}
const sayBtn = (path, label = '▶') =>
  `<button class="say" data-action="say" data-arg="${path}" title="발음 듣기">${label}</button>`;

/* ========================= 입력 요소 ========================= */
const inp = (path, val, cls = '', ph = '', zh = false) =>
  `<input class="f ${cls}${zh ? ' zh' : ''}" data-bind="${path}" value="${esc(val)}" placeholder="${esc(ph)}"${zh ? ' lang="zh-CN"' : ''}>`;
// 병음 칸: 숫자로 치면 성조 부호로 바뀜
const pyInp = (path, val, ph = 'ni3 hao3 → nǐ hǎo') =>
  `<input class="f" data-bind="${path}" data-pinyin value="${esc(val)}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false">`;
const area = (path, val, cls = '', ph = '', rows = 3, zh = false) =>
  `<textarea class="f lined ${cls}${zh ? ' zh' : ''}" data-bind="${path}" rows="${rows}" placeholder="${esc(ph)}"${zh ? ' lang="zh-CN"' : ''}>${esc(val)}</textarea>`;
const sel = (path, val, opts, rerender = false) =>
  `<select class="f" data-bind="${path}"${rerender ? ' data-rerender' : ''}>${opts
    .map(([v, l]) => `<option value="${v}"${v === val ? ' selected' : ''}>${l}</option>`)
    .join('')}</select>`;
const delBtn = (path) => `<button class="x" data-action="del-row" data-arg="${path}" title="삭제">×</button>`;
const addBtn = (key, label) => `<button class="mini" data-action="add-row" data-arg="${key}">+ ${label}</button>`;
const LISTENING_TYPES = [['detail', '세부정보'], ['main', '주제·요지'], ['intent', '화자 의도'], ['inference', '추론·판단']];
const labelOf = (opts, val) => (opts.find(([v]) => v === val) || [val, val])[1];
function section(id, no, title, sub, body) {
  return `<section class="sec" id="${id}">
    <h2 class="sec-h"><span class="sec-no">${no}</span><span class="sec-t">${title}</span><span class="sec-sub">${sub}</span></h2>
    ${body}
  </section>`;
}
const empty = (msg) => `<p class="empty">${msg}</p>`;
function bulkBox(key, guide, applyLabel = '적용') {
  return `<div class="bulk">
    <button class="mini ghost" data-action="toggle-bulk" data-arg="${key}">일괄 붙여넣기</button>
    <div class="bulk-box" id="bulkbox-${key}" hidden>
      <textarea class="f" id="bulk-${key}" rows="6" spellcheck="false" placeholder="${esc(guide)}"></textarea>
      <button class="mini" data-action="bulk-apply" data-arg="${key}">${applyLabel}</button>
    </div>
  </div>`;
}

/* ========================= 편집 화면 ========================= */
function editWordTable(key) {
  const picking = pickKey === key;
  const rows = state[key]
    .map(
      (w, i) => `<tr${picking && pickSet.has(i) ? ' class="picked"' : ''}>
      <td class="c-no">${picking ? `<input type="checkbox" class="pick" data-pick="${i}"${pickSet.has(i) ? ' checked' : ''} aria-label="${i + 1}번 고르기">` : `${i + 1}${w.from ? `<small class="from">${esc(w.from.slice(5).replace('-', '.'))}</small>` : ''}`}</td>
      <td>${inp(`${key}.${i}.hanzi`, w.hanzi, 'big', '汉字', true)}</td>
      <td>${pyInp(`${key}.${i}.pinyin`, w.pinyin, i === 0 ? 'ni3 hao3 → nǐ hǎo' : 'pinyin')}</td>
      <td class="c-pos">${inp(`${key}.${i}.pos`, w.pos, '', '품사')}</td>
      <td>${inp(`${key}.${i}.meaning`, w.meaning, '', '뜻')}</td>
      <td>${inp(`${key}.${i}.example`, w.example, '', '例句', true)}</td>
      <td class="c-del">${delBtn(`${key}.${i}`)}</td>
    </tr>`
    )
    .join('');
  return `<div class="tbl-wrap"><table class="tbl edit-tbl">
      <thead><tr><th>#</th><th>한자</th><th>병음</th><th>품사</th><th>뜻</th><th>예문</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
}
// 선택: 줄 번호 자리에 체크 칸이 생기고, 고른 줄을 한 번에 지우거나 복사합니다.
// 복사는 「일괄 붙여넣기」 모양(한자 | 병음 | 품사 | 뜻 | 예문)이라 다른 학습지에 그대로 붙여 넣을 수 있습니다.
let pickSet = new Set(), pickKey = null, pickRef = null;
function pickBar(key) {
  if (pickKey !== key) return `<button class="mini ghost" data-action="pick-start" data-arg="${key}">선택</button>`;
  const n = pickSet.size, all = n && n === state[key].length, off = n ? '' : ' disabled';
  return `<span class="pick-bar"><button class="mini ghost" data-action="pick-all" data-arg="${key}">${all ? '모두 해제' : '모두 선택'}</button>`
    + `<button class="mini pick-copy" data-action="pick-copy" data-arg="${key}"${off}>${n ? `${n}줄 ` : ''}복사</button>`
    + `<button class="mini pick-go" data-action="pick-del" data-arg="${key}"${off}>${n ? `${n}줄 ` : ''}지우기</button>`
    + `<button class="mini ghost" data-action="pick-stop">취소</button></span>`;
}
async function pickCopy(key, btn) {
  const text = [...pickSet].sort((a, b) => a - b).map((i) => state[key][i]).filter(Boolean)
    .map((w) => ['hanzi', 'pinyin', 'pos', 'meaning', 'example'].map((f) => String(w[f] ?? '').replace(/[|\r\n]+/g, ' ').trim()).join(' | ').replace(/[\s|]+$/, '')).join('\n');
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
    const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select();
    try { ok = document.execCommand('copy'); } catch (e2) {} t.remove();
  }
  if (btn) { btn.textContent = ok ? '복사됨' : '복사 실패'; setTimeout(() => { if (btn.isConnected) btn.textContent = `${pickSet.size}줄 복사`; }, 1200); }
}
function editReview() {
  if (!state.review.length) return '';
  return section(
    'sec-review', 'R', '지난 회차 단어', reviewCount(state.review),
    `${editWordTable('review')}
    <div class="row-tools">${pickBar('review')}<button class="mini ghost" data-action="clear-review">지난 회차 단어 비우기</button></div>`
  );
}
function editWords() {
  const filled = state.words.filter((w) => has(w.hanzi)).length;
  return section(
    'sec-words', '01', '빈출 단어', `高频词 · ${filled}개`,
    `${editWordTable('words')}
    <div class="row-tools">${addBtn('words', '단어 추가')}${pickBar('words')}${bulkBox('words', '한자 | 병음 | 품사 | 뜻 | 예문')}</div>`
  );
}
function editListening() {
  const rows = state.listening.map((q, i) => {
    const p = `listening.${i}`;
    return `<div class="erow">
      <span class="c-no">L${i + 1}</span>
      <div class="egrid">
        <div class="q-line">${sel(`${p}.type`, q.type, LISTENING_TYPES)}${inp(`${p}.cue`, q.cue, '', '상황·키워드')}${wrongToggle(p, q)}</div>
        ${audioOn() ? `<div class="full au-slot">${audioBar(q, p, true)}</div>` : ''}
        <div class="full">${area(`${p}.script`, q.script, '', '들린 내용 / 받아쓴 스크립트', 3, true)}</div>
        <div class="full">${inp(`${p}.question`, q.question, '', '질문')}</div>
        ${q.options.map((o, k) => `<div class="opt-in"><span class="L">${'ABCD'[k]}</span>${inp(`${p}.options.${k}`, o, '', '선택지', true)}</div>`).join('')}
        <div>${sel(`${p}.answer`, q.answer, [['', '정답'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D']])}</div>
        <div>${inp(`${p}.focus`, q.focus, '', '포인트: 숫자·장소·의도·역접')}</div>
        <div class="full">${inp(`${p}.explain`, q.explain, '', '해설 / 함정 포인트')}</div>
      </div>
      ${delBtn(p)}
    </div>`;
  }).join('');
  return section('sec-listen', '02', '듣기 유형 훈련', '听力 · 세부정보 / 요지 / 의도 / 추론', `${audioMulti()}${rows}<div class="row-tools">${addBtn('listening', '문항 추가')}</div>`);
}
function editSentences() {
  const rows = state.sentences
    .map(
      (s, i) => `<div class="erow">
      <span class="c-no">${i + 1}</span>
      <div class="egrid">
        <div class="full">${inp(`sentences.${i}.zh`, s.zh, 'big', '문장 삽입·배열에 자주 나오는 연결 문장', true)}</div>
        <div class="full">${pyInp(`sentences.${i}.pinyin`, s.pinyin, 'pinyin (wo3 xiang3 → wǒ xiǎng)')}</div>
        <div>${inp(`sentences.${i}.ko`, s.ko, '', '해석 / 핵심 의미')}</div>
        <div>${inp(`sentences.${i}.point`, s.point, '', '문장 흐름 단서 (접속어·지시어·호응)')}</div>
      </div>
      ${delBtn(`sentences.${i}`)}
    </div>`
    )
    .join('');
  return section(
    'sec-sent', '03', '독해 연결 표현', `阅读 · 문장 삽입 / 배열 대비 · ${state.sentences.filter((s) => has(s.zh)).length}개`,
    `${rows}<div class="row-tools">${addBtn('sentences', '표현 추가')}${bulkBox('sentences', '중국어 | 병음 | 해석 | 단서')}</div>`
  );
}
function editWriting() {
  const rows = state.writing
    .map((w, i) => `<div class="erow">
      <span class="c-no">W${i + 1}</span>
      <div class="egrid">
        <div class="full">${inp(`writing.${i}.label`, w.label, '', '유형명')}</div>
        <div>${inp(`writing.${i}.guide`, w.guide, '', '유형 설명')}</div>
        <div>${inp(`writing.${i}.target`, w.target, '', '권장 글자 수')}</div>
        <div class="full">${area(`writing.${i}.prompt`, w.prompt, '', w.kind === 'essay100' ? '그림·자료를 보고 100자 이상 서술할 문제' : '제시문을 바탕으로 200자 이상 의견을 쓰는 문제', /\n/.test(w.prompt) ? 4 : 2)}</div>
        <div>${inp(`writing.${i}.hints`, w.hints, '', '개요·키워드·문단 구조', true)}</div>
        <div>${inp(`writing.${i}.answer`, w.answer, '', '모범답안 / 문단 예시', true)}</div>
        <div class="full">${area(`writing.${i}.mine`, w.mine, '', '내가 쓴 글 (학습에서 모범답안과 비교)', 3, true)}</div>
      </div>
    </div>`)
    .join('');
  return section('sec-write', '05', '쓰기 유형 훈련', '写作 · 100자 서술 + 200자 서술', `${rows}`);
}
function editPassage(base, P, k, many) {
  const qs = P.questions
    .map((q, i) => {
      const p = `${base}.questions.${i}`;
      const isChoice = q.type === 'choice';
      const ansOpts = isChoice
        ? [['', '정답'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D']]
        : [['', '정답'], ['O', 'O'], ['X', 'X']];
      return `<div class="erow">
        <span class="c-no">${i + 1}</span>
        <div class="egrid">
          <div class="q-line">${sel(`${p}.type`, q.type, [['choice', '객관식'], ['ox', 'OX']], true)}${inp(`${p}.q`, q.q, '', '문제')}${wrongToggle(p, q)}</div>
          ${isChoice ? q.options.map((o, j) => `<div class="opt-in"><span class="L">${'ABCD'[j]}</span>${inp(`${p}.options.${j}`, o, '', '보기', true)}</div>`).join('') : ''}
          <div>${sel(`${p}.answer`, q.answer, ansOpts)}</div>
          <div>${inp(`${p}.explain`, q.explain, '', '해설 (선택)')}</div>
        </div>
        ${delBtn(p)}
      </div>`;
    })
    .join('');
  const head = many ? `<div class="passage-h"><span class="passage-no">지문 ${k + 1}</span>${k ? `<button class="mini ghost" data-action="del-passage" data-arg="${k - 1}">지문 ${k + 1} 지우기</button>` : ''}</div>` : '';
  return `<div class="passage-block">${head}
    <div class="egrid single">
      ${inp(`${base}.title`, P.title, 'big', '지문 제목 / 유형', true)}
      ${area(`${base}.passage`, P.passage, '', '지문 또는 단락', 6, true)}
      ${area(`${base}.translation`, P.translation, '', '해석 / 문제 근거 메모', 4)}
    </div>
    <h3 class="sub-h">문제</h3>
    ${qs}
    <div class="row-tools">${addBtn(`${base}.questions`, '문제 추가')}${bulkBox(`rq${k || ''}`, '문제 | A | B | C | D | 정답 | 해설\n(OX 문제는 문제 | | | | | O)')}</div>
  </div>`;
}
function editReading() {
  const list = passagesOf();
  const blocks = passageBases().map((base, k) => editPassage(base, list[k], k, list.length > 1)).join('');
  return section(
    'sec-read', '04', '독해 유형 훈련', `阅读 · 빈칸 / 배열 / 장문 이해${list.length > 1 ? ` · 지문 ${list.length}개` : ''}`,
    `${blocks}<div class="row-tools passage-add"><button class="mini" data-action="add-passage">+ 지문 추가</button></div>`
  );
}

/* ========================= 학습 화면 ========================= */
// 학습용 단어 표 — 중→한(뜻 가리기) / 한→중(한자·병음·예문 가리기)
function studyWordTable(key, list) {
  const ko = !printing && ui.wordDir === 'ko';
  const rows = list
    .map(
      ({ w, i }, n) => `<tr class="${isKnown(w) ? 'is-known' : ''}">
      <td class="c-no">${n + 1}${w.from ? `<small class="from">${esc(w.from.slice(5).replace('-', '.'))}</small>` : ''}</td>
      <td class="zh hz${ko ? ' hk' : ''}">${esc(w.hanzi)}${sayBtn(`${key}.${i}.hanzi`)}</td>
      <td class="${ko ? 'hk' : 'hp'}">${esc(w.pinyin)}</td>
      <td class="c-pos">${esc(w.pos)}</td>
      <td class="${ko ? 'mean-cue' : 'hm'}">${esc(w.meaning)}</td>
      <td class="zh ex${ko ? ' hk' : ''}">${exHtml(w)}${has(w.example) ? sayBtn(`${key}.${i}.example`) : ''}</td>
      <td class="col-known"><input type="checkbox" data-bind="${key}.${i}.known" data-rerender${isKnown(w) ? ' checked' : ''} title="외웠음"></td>
    </tr>`
    )
    .join('');
  const known = list.filter((x) => isKnown(x.w)).length;
  return `<div class="tbl-wrap"><table class="tbl study-tbl${ko ? ' dir-ko' : ''}">
      <thead><tr><th>#</th><th>한자</th><th>병음</th><th>품사</th><th>뜻</th><th>예문</th><th class="col-known">외움 ${known}/${list.length}</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
}
function wordTools() {
  const ko = ui.wordDir === 'ko';
  return `<div class="word-tools no-print">
    <button class="mini" data-action="shuffle">${ui.wordOrder ? '다시 섞기' : '섞기'}</button>
    ${ui.wordOrder ? '<button class="mini" data-action="unshuffle">원래 순서</button>' : ''}
    <span class="seg">
      <button class="mini${ko ? '' : ' on'}" data-action="dir" data-arg="zh">중 → 한</button>
      <button class="mini${ko ? ' on' : ''}" data-action="dir" data-arg="ko">한 → 중</button>
    </span>
    ${ttsAllBtn()}
  </div>`;
}
function orderedWords(list) {
  if (printing || !Array.isArray(ui.wordOrder)) return list;
  const byIdx = new Map(list.map((x) => [x.i, x]));
  const out = ui.wordOrder.filter((i) => byIdx.has(i)).map((i) => byIdx.get(i));
  list.forEach((x) => { if (!ui.wordOrder.includes(x.i)) out.push(x); });
  return out;
}
function studyReview() {
  const list = state.review.map((w, i) => ({ w, i })).filter((x) => has(x.w.hanzi));
  if (!list.length) return '';
  const noWords = !state.words.some((w) => has(w.hanzi)); // 단어 표가 비어 있으면 도구를 여기에 표시
  return section('sec-review', 'R', '지난 회차 단어', reviewCount(state.review), (noWords ? wordTools() : '') + studyWordTable('review', list));
}
function studyWords() {
  const list = state.words.map((w, i) => ({ w, i })).filter((x) => has(x.w.hanzi));
  if (!list.length) return section('sec-words', '01', '빈출 단어', '高频词', empty('단어 없음'));
  return section(
    'sec-words', '01', '빈출 단어', `高频词 · ${list.length}개`,
    wordTools() + studyWordTable('words', orderedWords(list))
  );
}
function studyListening(show = () => true) {
  const list = state.listening.map((q, i) => ({ q, i })).filter((x) => (has(x.q.question) || has(x.q.script) || (audioOn() && x.q.audio?.id)) && show(x.q));
  if (!list.length) return section('sec-listen', '02', '듣기 유형 훈련', '听力', empty('문항 없음'));
  const items = list.map(({ q, i }, n) => {
    const p = `listening.${i}`;
    return choiceCard(q, p, {
      no: `L${n + 1}`,
      title: q.question || '질문 미입력',
      name: `lq${i}`,
      choices: q.options.map((o, k) => ['ABCD'[k], o]).filter(([, o]) => has(o)),
      meta: `${has(q.cue) ? `<p class="q-exp exam-hide"><span class="lbl">상황</span>${esc(q.cue)}</p>` : ''}
        <p class="q-exp exam-hide"><span class="lbl">유형</span>${esc(labelOf(LISTENING_TYPES, q.type))}${has(q.focus) ? ` · ${esc(q.focus)}` : ''}</p>`,
      beforeOpts: audioBar(q, p, false) + (has(q.script) ? `<div class="r-tools no-print">${sayBtn(`${p}.script`, '▶ 듣기')}</div>` : ''),
      tools: wrongToggle(p, q),
      after: has(q.script) ? `<p class="q-exp zh">${nl2br(q.script)}</p>` : '',
    });
  }).join('');
  return section('sec-listen', '02', '듣기 유형 훈련', `听力 · ${list.length}문항`, ttsListenBtn() + items);
}
function readingQuestion(q, i, n, tools = '', base = 'reading') {
  return choiceCard(q, `${base}.questions.${i}`, {
    tools,
    no: n + 1,
    title: q.q,
    name: `${base}-q${i}`,
    choices: q.type === 'ox' ? [['O', null], ['X', null]] : q.options.map((o, k) => ['ABCD'[k], o]).filter(([, o]) => has(o)),
  });
}
// 객관식·OX 문제 카드 (듣기·독해 공통). label이 null이면 보기 글 없이 기호만(OX).
function choiceCard(q, p, { no, title, name, choices, meta = '', beforeOpts = '', tools = '', after = '' }) {
  const stats = attemptStats(q);
  const ok = has(q.mine) && q.mine === q.answer;
  const ai = q.aiSolve && !SHARE ? q.aiSolve : null;
  const result = has(q.answer)
    ? `${has(q.mine) ? `내 답 <b>${esc(q.mine)}</b> · ` : ''}정답 <b>${esc(q.answer)}</b>${ai ? ' <small class="muted">(AI)</small>' : ''}${has(q.mine) ? (ok ? ' <span class="ok">✓</span>' : ' <span class="ng">✗</span>') : ''}`
    : '정답이 입력되지 않았습니다';
  const aiNote = ai ? `<p class="q-exp ai-solve"><span class="lbl">AI 풀이</span>${nl2br(ai.text)}<button class="x ai-x" data-action="ai-clear" data-arg="${p}" title="AI 풀이 지우기 (정답도 비움)">×</button></p>` : '';
  const aiTool = SHARE || has(q.answer) && !ai ? '' : ai ? (q.checked ? '' : '<span class="hint-s">AI 답 준비됨</span>') : aiBtn(p, 'AI 풀이');
  const radios = choices.map(([v, label]) => `<label class="opt">
      <input type="radio" name="${name}" value="${v}" data-bind="${p}.mine" data-rerender${q.mine === v ? ' checked' : ''}>
      <span class="L">${v}</span>${label === null ? '' : `<span class="zh">${esc(label)}</span>`}
    </label>`).join('');
  const done = reviewSession?.collect && !q.wrong; // 모아 복습에서 오답이 풀린 문제는 흐리게
  return `<div class="q${q.checked ? ' is-checked' : ''}${q.wrong ? ' is-wrong' : ''}${done ? ' is-done' : ''}">
    <p class="q-q"><span class="s-no">${no}</span>${esc(title)}</p>
    ${meta}
    <p class="q-exp exam-hide"><span class="lbl">오답 이력</span>${stats.list.length ? `총 ${stats.list.length}회 · 오답 ${stats.wrong}회` : '아직 기록 없음'}</p>
    ${attemptMarks(q)}
    ${beforeOpts}
    <div class="opts">${radios}</div>
    <div class="q-tools no-print">${q.checked
      ? `<button class="mini" data-action="retry" data-arg="${p}">다시 풀기</button>`
      : `<button class="mini" data-action="check" data-arg="${p}">정답 확인</button>`}${tools}${aiTool}</div>
    <div class="q-result exam-hide">${result}${after}${has(q.explain) ? `<p class="q-exp">${nl2br(q.explain)}</p>` : ''}${aiNote}</div>
  </div>`;
}
function attemptMarks(q) {
  const { list } = attemptStats(q);
  return list.length ? `<p class="attempts exam-hide">${list.map((v, i) => `<span class="att ${v === 'O' ? 'ok' : 'ng'}">${i + 1}회독 ${v === 'O' ? '정답' : '오답'}</span>`).join('')}</p>` : '';
}
// 문항별 오답 표시 체크 (모아 복습 대상). 풀이 기록이 있으면 오답 횟수도 함께 보여 줍니다.
function wrongToggle(p, q) {
  const s = attemptStats(q);
  return `<label class="wrong-in no-print${q.wrong ? ' on' : ''}"><input type="checkbox" data-bind="${p}.wrong" data-rerender${q.wrong ? ' checked' : ''}>오답${s.list.length ? `<small>${s.wrong}/${s.list.length}</small>` : ''}</label>`;
}
function studySentences() {
  const list = state.sentences.map((s, i) => ({ s, i })).filter((x) => has(x.s.zh));
  if (!list.length) return section('sec-sent', '03', '독해 연결 표현', '阅读', empty('표현 없음'));
  const items = list
    .map(
      ({ s, i }, n) => `<li class="sent">
      <span class="s-no">${String(n + 1).padStart(2, '0')}</span>
      <div class="s-body">
        <p class="zh s-zh">${esc(s.zh)}${sayBtn(`sentences.${i}.zh`)}</p>
        ${has(s.pinyin) ? `<p class="hp s-py">${esc(s.pinyin)}</p>` : ''}
        ${has(s.ko) ? `<p class="hm s-ko">${esc(s.ko)}</p>` : ''}
        ${has(s.point) ? `<p class="s-pt exam-hide"><b>READ</b>${esc(s.point)}</p>` : ''}
      </div>
    </li>`
    )
    .join('');
  return section('sec-sent', '03', '독해 연결 표현', `阅读 · ${list.length}개`, `<ol class="sents">${items}</ol>`);
}
// 모범답안 + 내 답 비교: 노란색 = 내가 빠뜨린 글자, 빨간 물결 = 모범답안에 없는 글자
function answerBox(w, i, grid = false) {
  if (!has(w.answer)) return '';
  const ans = [...normZh(w.answer)];
  let ansHtml = esc(w.answer);
  let mineRow = '';
  if (has(w.mine)) {
    const mine = [...normZh(w.mine)];
    const [km, ka, len] = lcsMarks(mine, ans);
    const pct = Math.round(((len * 2) / (mine.length + ans.length)) * 100);
    ansHtml = ans.map((c, k) => (ka[k] ? esc(c) : `<mark class="d-miss">${esc(c)}</mark>`)).join('');
    const mineHtml = mine.map((c, k) => (km[k] ? esc(c) : `<span class="d-wrong">${esc(c)}</span>`)).join('');
    mineRow = grid
      ? `<p class="ab-legend"><mark class="d-miss">노란색</mark> 빠뜨린 글자 · <span class="d-wrong">빨간 물결</span> 모범답안에 없는 글자 (내 글) <span class="match">일치 ${pct}%</span></p>`
      : `<div class="ab-row"><span class="lbl">내 답</span><span class="zh ab-txt">${mineHtml}</span><span class="match">일치 ${pct}%</span></div>
      <p class="ab-legend"><mark class="d-miss">노란색</mark> 빠뜨린 글자 · <span class="d-wrong">빨간 물결</span> 모범답안에 없는 글자</p>`;
  }
  return `<div class="answer-box exam-hide">
    <div class="ab-row"><span class="lbl">모범답안</span><span class="zh ab-txt">${ansHtml}</span>${sayBtn(`writing.${i}.answer`)}</div>
    ${mineRow}
  </div>`;
}
/* ========================= 쓰기 예제 (100자 · 그림 보고 쓰기) =========================
   기출 그림 대신, 네 장면을 한글로 설명합니다. 장면을 떠올리며 중국어로 이야기를 씁니다.
   ↻ 버튼으로 다른 예제로 바꿉니다. 예제를 더하려면 이 목록에 한 줄씩 추가하면 됩니다. */
const PIC_SETS = [
  { s: ['맑은 주말, 두 사람이 공원에서 산책하며 사진을 찍는다', '갑자기 먹구름이 끼고 비가 쏟아진다. 둘 다 우산이 없다', '근처 정자로 뛰어가 비를 피한다', '비가 그치고 하늘에 무지개가 뜬다. 둘이 웃는다'],
    k: '周末, 突然, 下雨, 躲雨, 彩虹',
    a: '周末天气很好，小王和女朋友一起去公园散步。他们一边走一边聊天，还拍了很多照片。没想到，突然下起了大雨，他们都没带伞。两个人赶紧跑到旁边的亭子里躲雨。过了一会儿，雨停了，天空中出现了一道美丽的彩虹。他们觉得虽然被雨淋湿了，但是这一天过得非常开心。' },
  { s: ['알람이 울리는데 남자가 계속 자고 있다', '시계를 보고 놀라 아침도 못 먹고 뛰어나간다', '버스가 막 떠나 버려서 택시를 탄다', '회사에 도착하니 회의가 이미 시작됐고 팀장이 언짢아한다'],
    k: '闹钟, 睡懒觉, 错过, 打车, 迟到',
    a: '昨天晚上小李加班到很晚，早上闹钟响了他也没听见，结果睡了懒觉。醒来一看时间，他马上起床，连早饭都没吃就跑出了家门。可是他还是错过了公交车，只好打车去公司。到公司的时候，会议已经开始了，经理看起来很不高兴。小李很后悔，他决定以后一定要早点儿睡觉，再也不迟到了。' },
  { s: ['퇴근길에 남자가 길에 떨어진 지갑을 줍는다', '열어 보니 돈, 카드, 신분증이 들어 있다', '근처 파출소에 지갑을 맡긴다', '다음 날 지갑 주인이 선물을 들고 찾아와 고마워한다'],
    k: '钱包, 捡到, 身份证, 派出所, 感谢',
    a: '一天下午，小张在回家的路上捡到了一个钱包。他打开一看，里面有一些钱、几张银行卡和一张身份证。小张想，丢钱包的人现在一定很着急，于是他马上把钱包送到了附近的派出所。第二天，钱包的主人找到了小张，拿着礼物来感谢他。小张笑着说：“这是我应该做的。”' },
  { s: ['엄마 생일, 딸이 인터넷 영상을 보며 요리를 시작한다', '불이 너무 세서 음식이 타고 부엌에 연기가 가득하다', '집에 온 엄마가 화내지 않고 차근차근 가르쳐 준다', '함께 차린 음식을 온 가족이 맛있게 먹으며 딸을 칭찬한다'],
    k: '做菜, 网上, 糊, 耐心, 夸',
    a: '今天是妈妈的生日，女儿想给妈妈做一顿饭。她在网上找了一个做菜的视频，一边看一边做。可是因为火太大，菜很快就炒糊了，厨房里都是烟。妈妈回来以后，不但没有生气，还耐心地教她怎么做。最后，她们一起做了一桌子好吃的菜。全家人吃得很开心，都夸女儿进步了。' },
  { s: ['명절 뒤 체중계에 올라간 남자가 깜짝 놀란다', '다음 날 헬스장에 등록한다', '처음에는 너무 힘들어 땀을 뻘뻘 흘리며 포기하고 싶어 한다', '한 달 뒤 날씬하고 건강해진 모습으로 웃고 있다'],
    k: '体重, 健身房, 坚持, 辛苦, 效果',
    a: '春节以后，小刘站在体重秤上一看，发现自己胖了五公斤，他吓了一跳。第二天，他就去附近的健身房办了一张卡。刚开始锻炼的时候，他觉得特别辛苦，每次都累得满头大汗，好几次都想放弃。但是他还是坚持了下来。一个月以后，他不但瘦了，身体也比以前健康多了。他终于明白，只要坚持，就一定会有效果。' },
  { s: ['친구가 이사하는데 짐이 산더미다', '친구들이 와서 짐을 상자에 나눠 담는다', '무거운 상자를 함께 들어 차에 싣는다. 모두 지쳤지만 즐겁다', '새집에서 다 같이 훠궈를 먹는다'],
    k: '搬家, 箱子, 帮忙, 累, 请客',
    a: '上个周末，我的好朋友小陈搬家了。他的东西特别多，一个人根本搬不完，所以他请我们几个朋友来帮忙。我们把书、衣服和厨房用品一件一件地放进箱子里，再把很重的箱子搬上车。虽然大家都累得不得了，但是一边干活一边聊天，觉得很有意思。搬完家以后，小陈在新家请我们吃了一顿火锅，大家都很高兴。' },
  { s: ['비 오는 밤, 아파트 앞에서 젖은 강아지가 떨고 있다', '여자가 강아지를 안고 집에 가서 씻기고 밥을 준다', '단지 곳곳에 강아지를 찾는 전단을 붙인다', '며칠 뒤 할머니가 찾아와 강아지를 안고 기뻐서 운다'],
    k: '小狗, 可怜, 抱, 贴, 主人',
    a: '一个下雨的晚上，小美在楼下看见一只小狗，它全身都湿了，看起来非常可怜。小美把它抱回了家，给它洗了澡，还给它准备了吃的。她想小狗的主人一定很着急，就在小区里贴了很多寻狗启事。三天以后，一位老奶奶来到小美家，看到小狗高兴得哭了。原来这只小狗是她的孙子送给她的礼物。' },
  { s: ['여학생이 다음 달 중국어 시험 공고를 본다', '매일 수업 뒤 도서관에서 문을 닫을 때까지 공부한다', '시험 날 시험장에서 손에 땀이 날 만큼 긴장한다', '한 달 뒤 합격 소식을 받고 기뻐한다'],
    k: '考试, 图书馆, 复习, 紧张, 通过',
    a: '小金打算参加下个月的汉语水平考试。为了取得好成绩，她每天下课以后都去图书馆复习，常常学到图书馆关门才回家。考试那天，她走进考场的时候特别紧张，手心都出汗了。不过，因为准备得很充分，她很快就冷静下来，认真地回答了每一道题。一个月以后，她收到了成绩，她顺利地通过了考试。' },
  { s: ['붐비는 지하철에서 남자가 고개를 숙이고 휴대폰을 본다', '급하게 내리면서 휴대폰을 자리에 두고 내린다', '역을 나와서야 알아차리고 역무원에게 사정을 말한다', '역무원이 다음 역에 연락해 주고, 남자가 휴대폰을 되찾는다'],
    k: '地铁, 手机, 落, 工作人员, 找回',
    a: '今天早上，小林坐地铁去上班。车上人很多，他一直低头看手机。到站的时候，他急急忙忙地下了车，却把手机落在了座位上。走出车站以后，他才发现手机不见了，急得不知道怎么办。他马上找到车站的工作人员说明情况。工作人员给下一站打了电话，半个小时以后，小林终于找回了手机。' },
  { s: ['아빠가 할머니를 모시고 산책을 나간다', '그 사이 엄마와 아이가 몰래 케이크를 사고 거실을 꾸민다', '할머니가 문을 열자 모두 「생일 축하해요」를 외치고 할머니가 감동한다', '온 가족이 케이크 앞에서 사진을 찍는다'],
    k: '生日, 偷偷, 蛋糕, 惊喜, 照片',
    a: '下周六是奶奶七十岁的生日，全家人决定给她一个惊喜。那天，爸爸找借口带奶奶出去散步，我和妈妈就在家里偷偷地准备。我们买了一个大蛋糕，还把客厅布置得很漂亮。奶奶一推开门，大家一起喊“生日快乐”，奶奶又吃惊又感动。最后，我们全家人一起拍了一张照片，这是奶奶最喜欢的一张照片。' },
];
const picPrompt = (set) => set.s.map((x, k) => `${k + 1}. ${x}`).join('\n');
// 쓰기 예제 창: 학습지와 따로 열어 보고, 마음에 들면 학습지의 100자 쓰기 칸에 넣습니다.
let picShown = -1;
function showPicSet(next = false) {
  if (next || picShown < 0) {
    let n = Math.floor(Math.random() * PIC_SETS.length);
    if (PIC_SETS.length > 1 && n === picShown) n = (n + 1 + Math.floor(Math.random() * (PIC_SETS.length - 1))) % PIC_SETS.length;
    picShown = n;
  }
  const set = PIC_SETS[picShown];
  $('#picBody').innerHTML = `<ol class="pic-scenes">${set.s.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
    <div class="hints">${set.k.split(/[,，、]/).map((h) => `<span class="chip zh">${esc(h.trim())}</span>`).join('')}</div>
    <details class="pic-ans"><summary>모범답안 보기</summary><p class="zh">${esc(set.a)}</p></details>
    <p class="set-ver">${picShown + 1} / ${PIC_SETS.length}</p>`;
  const d = $('#picDialog');
  if (!d.open) d.showModal();
}
function usePicSet() {
  const i = state.writing.findIndex((w) => w.kind === 'essay100');
  const w = state.writing[i];
  if (!w || picShown < 0) return;
  if ((has(w.prompt) || has(w.mine)) && !confirm('학습지의 100자 쓰기에 적힌 내용 대신 이 예제를 넣을까요?')) return;
  const set = PIC_SETS[picShown];
  Object.assign(w, { pic: picShown, prompt: picPrompt(set), hints: set.k, answer: set.a, mine: '', revealed: false, grade: '' });
  $('#picDialog').close();
  persist();
  render();
  document.getElementById('sec-write')?.scrollIntoView({ block: 'start' });
}
/* ========================= 받아쓰기 (예문) =========================
   지금 학습지와 보관함 기록의 단어 예문(예문 모아보기와 같은 목록)을 섞어서 하나씩 들려줍니다. 기기 음성.
   들은 문장을 적고 원문과 맞춰 봅니다. 결과는 저장하지 않습니다 (창을 닫으면 사라짐). */
function shuffled(list) {
  const o = [...list];
  for (let k = o.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [o[k], o[j]] = [o[j], o[k]]; }
  return o;
}
// 받아쓰기 비교는 한자·숫자·영문만 (문장부호와 띄어쓰기는 들리지 않으므로 뺌)
const dictKey = (s) => [...String(s ?? '')].filter((c) => /[\p{L}\p{N}]/u.test(c)).join('');
function dictMarked(raw, ok, cls) { // ok: 비교 글자마다 맞음 여부 · 틀린 글자에 cls
  let k = 0, out = '';
  for (const c of raw) {
    if (!/[\p{L}\p{N}]/u.test(c)) { out += esc(c); continue; }
    out += ok[k++] ? esc(c) : `<span class="${cls}">${esc(c)}</span>`;
  }
  return out;
}
/* ========================= 예문 (보기 · 받아쓰기) =========================
   지금 학습지와 보관함 기록(단어 학습지 포함)의 단어 예문을 한 장씩 넘깁니다.
   보기: 문장을 보고 뜻·병음은 눌러야 보임 · 받아쓰기: 문장을 가리고 듣고 적은 뒤 맞춰 보기 (적은 것은 저장하지 않음).
   ▶는 단어 ▶와 같은 소리(받아 둔 Gemini 음성, 없으면 기기 음성), 「천천히」는 기기 음성. 외움 체크만 저장됩니다. */
function exSplit(ex) { // 예문 뒤에 적은 한글 뜻은 따로 (뜻 보기에서)
  const s = String(ex ?? ''), i = s.search(new RegExp(`[${HANGUL}]`));
  return i > 0 && /\p{Script=Han}/u.test(s.slice(0, i)) ? [s.slice(0, i).trim(), s.slice(i).trim()] : [s.trim(), ''];
}
function exGather() {
  const cur = isReviewing() ? draftState : state;
  const seen = new Set(), out = [];
  const add = (L, from) => {
    for (const w of [...(L?.words || []), ...(L?.review || [])]) {
      if (!has(w.hanzi) || !has(w.example)) continue;
      const k = dictKey(zhOnly(w.example));
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push({ w: { ...w }, from });
    }
  };
  if (cur) add(cur, '지금 학습지');
  const recs = library.filter((x) => x.lesson && !(session.archiveId && x.id === session.archiveId))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
  for (const e of recs) add(normalize(e.lesson), `${String(e.date || '').replace(/-/g, '.')} ${e.title || '제목 없음'}`.trim());
  return out;
}
// { all, mode: 'see'|'dict', scope: 'all'|'todo', order: [all의 번호] | null, pos, open, typed: Map, checked: Set }
let exr = null;
async function openExamples(mode = 'see') {
  if (!(await loadEverything())) return;
  setStatus(syncText);
  exr = { all: exGather(), mode: 'see', scope: 'todo', order: null, pos: 0, open: false, typed: new Map(), checked: new Set() };
  if (!exList().length) exr.scope = 'all';
  if (mode === 'dict') exMode('dict');
  showExamples();
  const d = $('#exDialog');
  if (!d.open) d.showModal();
}
function exList() {
  const idx = exr.order || exr.all.map((_, i) => i);
  // 못 외운 것: 연 순간의 상태로 거름 (이 창에서 외움을 체크해도 바로 사라지지 않게)
  return idx.map((i) => exr.all[i]).filter((x) => exr.scope === 'all' || !x._known0);
}
// 받아쓰기로 바꾸면 순서를 섞음 (보던 순서 그대로면 다음 문장이 짐작되므로)
function exMode(mode) {
  exr.mode = mode;
  exr.pos = 0;
  exr.open = false;
  if (mode === 'dict' && !exr.order) exr.order = shuffled(exr.all.map((_, i) => i));
}
const exZh = (x) => zhOnly(exSplit(x.w.example)[0]);
function exBack(x, ko) {
  const { w, from } = x;
  return `<div class="ex-back">
      <p class="ex-word"><span class="zh" lang="zh-CN">${esc(w.hanzi)}</span>${has(w.pinyin) ? ` <span class="ex-py">${esc(w.pinyin)}</span>` : ''}${has(w.pos) ? ` <span class="ex-pos">${esc(w.pos)}</span>` : ''}</p>
      ${has(w.meaning) ? `<p class="ex-ko">${esc(w.meaning)}</p>` : ''}
      ${ko ? `<p class="ex-tr">${esc(ko)}</p>` : ''}
      <div class="ex-meta"><span class="dict-from">${esc(from)}</span><label class="tb-check dark"><input type="checkbox" data-action="ex-known"${isKnown(w) ? ' checked' : ''}> 외움</label></div>
    </div>`;
}
function exDictCard(x) {
  const mine = exr.typed.get(x) || '';
  const done = exr.checked.has(x);
  let result = '';
  if (done) {
    const zh = exZh(x);
    const [ka, kb] = lcsMarks([...dictKey(zh)], [...dictKey(mine)]);
    const all = ka.every(Boolean) && kb.every(Boolean);
    result = `<div class="dict-res">
      <p class="dict-lbl">원문${all ? ' <span class="ok">✓ 모두 맞음</span>' : ''}</p>
      <p class="dict-zh zh" lang="zh-CN">${dictMarked(zh, ka, 'd-miss')}</p>
      ${has(mine) && !all ? `<p class="dict-lbl">내가 적은 것</p><p class="dict-zh zh" lang="zh-CN">${dictMarked(mine, kb, 'd-wrong')}</p>` : ''}
      ${exBack(x, exSplit(x.w.example)[1])}
    </div>`;
  }
  return `<div class="dict-play"><button class="say ex-say" data-action="say" data-arg="exr.${exr.pos}.example" title="발음 듣기 (꾹: 다시 받기)">▶ 듣기</button><button type="button" class="mini ghost" data-action="ex-slow">천천히</button></div>
    <textarea class="f lined zh" id="dictMine" lang="zh-CN" rows="2" placeholder="들린 대로 적기" autocomplete="off" spellcheck="false">${esc(mine)}</textarea>
    <div class="dict-tools"><button type="button" class="mini" data-action="ex-check">${done ? '다시 적기' : '맞춰 보기'}</button></div>
    ${result}`;
}
function showExamples() {
  for (const x of exr.all) if (x._known0 === undefined) x._known0 = isKnown(x.w);
  const list = exList();
  if (exr.pos >= list.length) exr.pos = Math.max(0, list.length - 1);
  const nTodo = exr.all.filter((x) => !x._known0).length;
  const tab = (act, v, on, label, n) => `<button type="button" class="mini${on === v ? ' on' : ''}" data-action="${act}" data-arg="${v}"${n === 0 ? ' disabled' : ''}>${label}${n != null ? ` <small>${n}</small>` : ''}</button>`;
  const top = `<div class="dict-top"><span class="seg">${tab('ex-mode', 'see', exr.mode, '보기')}${tab('ex-mode', 'dict', exr.mode, '받아쓰기')}</span>
    <span class="seg">${tab('ex-scope', 'todo', exr.scope, '못 외운 단어', nTodo)}${tab('ex-scope', 'all', exr.scope, '전체', exr.all.length)}</span>${list.length ? `<span class="dict-pos">${exr.pos + 1} / ${list.length}</span>` : ''}</div>`;
  $('#exFoot').hidden = !list.length;
  if (!list.length) {
    $('#exBody').innerHTML = top + empty('모을 예문이 없습니다 · 단어의 「예문」 칸에 적은 문장이 여기에 모입니다');
    return;
  }
  const x = list[exr.pos];
  if (exr.mode === 'dict') $('#exBody').innerHTML = top + exDictCard(x);
  else {
    const [zh, ko] = exSplit(x.w.example);
    $('#exBody').innerHTML = `${top}
    <div class="ex-card" data-action="ex-open">
      <p class="ex-zh zh" lang="zh-CN">${exHtml({ hanzi: x.w.hanzi, example: zh })}</p>
      <div class="ex-play"><button class="say ex-say" data-action="say" data-arg="exr.${exr.pos}.example" title="발음 듣기 (꾹: 다시 받기)">▶ 듣기</button></div>
    </div>
    ${exr.open ? exBack(x, ko) : '<button type="button" class="mini ghost ex-peek" data-action="ex-open">뜻 보기</button>'}`;
  }
  $('#exPrev').disabled = exr.pos === 0;
  $('#exNext').disabled = exr.pos >= list.length - 1;
  $('#exShuffle').textContent = exr.order ? '원래 순서' : '섞기';
}
function exAct(kind, arg) {
  if (!exr) return;
  const list = exList(), x = list[exr.pos];
  const box = $('#dictMine');
  if (x && box) exr.typed.set(x, box.value); // 다시 그리기 전에 적던 것을 기억
  if (kind === 'slow') { if (x) speak(exZh(x), false, 0.6, true); return; }
  if (kind === 'open') exr.open = true;
  if (kind === 'mode') exMode(arg);
  if (kind === 'scope') { exr.scope = arg; exr.pos = 0; exr.open = false; }
  if (kind === 'move') {
    const p = Math.min(Math.max(0, exr.pos + arg), list.length - 1);
    if (p === exr.pos) return;
    exr.pos = p; exr.open = false;
  }
  if (kind === 'shuffle') {
    exr.order = exr.order ? null : shuffled(exr.all.map((_, i) => i));
    exr.pos = 0; exr.open = false;
  }
  if (kind === 'check' && x) {
    if (exr.checked.has(x)) { exr.checked.delete(x); exr.typed.set(x, ''); } else exr.checked.add(x);
  }
  if (kind === 'known') { if (x) { setKnown(x.w.hanzi, arg); exr.dirty = true; } }
  showExamples();
  if (exr.mode === 'dict' && kind !== 'known' && !exr.checked.has(exList()[exr.pos])) $('#dictMine')?.focus();
}
// 외움을 바꿨으면 닫을 때 학습지에도 반영
function examplesClosed() {
  if (exr?.dirty) render();
  exr = null;
}
// 키워드 칩: 내 답에 이미 쓴 키워드는 ✓ 표시
function hintChips(w) {
  if (!has(w.hints)) return '';
  const mine = normZh(w.mine);
  return `<div class="hints">${w.hints.split(/[,，、]/).filter(has).map((h) => {
    const used = has(mine) && mine.includes(normZh(h.trim()));
    return `<span class="chip zh${used ? ' used' : ''}">${esc(h.trim())}</span>`;
  }).join('')}</div>`;
}
// 학습에서는 쓴 글을 읽기 전용으로 보여 줍니다. 모범답안을 열면 모범답안에 없는 글자에 빨간 물결.
let wEditing = new Set();
function mineView(w) {
  const raw = String(w.mine ?? '');
  let ng = [];
  if (w.revealed && has(w.answer)) ng = lcsMarks([...normZh(raw)], [...normZh(w.answer)])[0].map((ok) => !ok);
  let k = 0, out = '';
  for (const c of raw) {
    if (c === '\n') { out += '<br>'; continue; }
    if (/\s/.test(c)) continue;
    const d = esc(HALF_PUNCT[c] || c);
    out += ng[k++] ? `<span class="d-wrong">${d}</span>` : d;
  }
  return `<div class="wq-mine zh no-print" lang="zh-CN">${out}</div>`;
}
function studyWriting(show = () => true) {
  const list = state.writing.map((w, i) => ({ w, i })).filter((x) => has(x.w.prompt) && show(x.w));
  if (!list.length) return section('sec-write', '05', '쓰기 유형 훈련', '写作', empty('문제 없음'));
  const marks = { o: '○', t: '△', x: '✕' };
  const items = list
    .map(({ w, i }, n) => {
      const hints = hintChips(w);
      const count = normZh(w.mine).length;
      const done = reviewSession?.collect && w.grade === 'o'; // 모아 복습에서 ○로 다시 매긴 쓰기는 흐리게
      // 학습에서는 쓴 글을 읽기 전용으로 보여 줍니다 (비어 있거나 「고쳐 쓰기」를 누르면 입력 칸)
      const writing = !has(w.mine) || wEditing.has(i);
      const editBtn = wEditing.has(i) || has(w.mine) ? `<button class="mini ghost" data-action="w-edit" data-arg="${i}">${wEditing.has(i) ? '완료' : '고쳐 쓰기'}</button>` : '';
      return `<div class="wq${w.revealed ? ' is-revealed' : ''}${has(w.mine) && has(w.answer) ? ' has-diff' : ''}${done ? ' is-done' : ''}">
        <div class="wq-head"><span class="s-no">W${n + 1}</span><p class="wq-p">${esc(w.label || `쓰기 ${n + 1}`)} · ${esc(w.guide || '')}${w.target ? ` · ${esc(String(w.target))}자 이상` : ''}${w._from ? ` <small class="muted">${esc(w._from.replace(/-/g, '.'))}</small>` : ''}</p>${w.grade ? `<span class="grade-print">${marks[w.grade]}</span>` : ''}</div>
        <p class="q-exp wq-prompt">${nl2br(w.prompt)}</p>
        ${hints}
        ${writing ? `<textarea class="f lined zh" rows="${w.kind === 'essay200' ? 6 : 4}" lang="zh-CN" data-bind="writing.${i}.mine" placeholder="${esc(w.target ? `${w.target}자 이상으로 써 보십시오` : '중국어로 써 보십시오')}">${esc(w.mine)}</textarea>` : mineView(w)}
        <div class="print-text zh exam-hide">${has(w.mine) ? nl2br(w.mine) : '<span class="muted">(작성 안 함)</span>'}</div>
        <div class="blank-lines exam-only"></div>
        <div class="wq-tools no-print"><span class="hint-s">현재 ${count}자</span>${editBtn}<button class="mini" data-action="reveal" data-arg="writing.${i}">${w.revealed ? '모범답안 숨기기' : '모범답안 보기'}</button>${has(w.mine) && !reviewSession?.collect ? aiBtn(`writing.${i}`, 'AI 첨삭') : ''}${!has(w.answer) && has(w.prompt) ? aiBtn(`writing.${i}|model`, 'AI 모범답안') : w.aiAns && !w.revealed && aiOn() ? '<span class="hint-s">AI 답 준비됨</span>' : ''}<span class="grade">${Object.keys(marks)
            .map((g) => `<button class="g${w.grade === g ? ' on' : ''}" data-action="grade" data-arg="writing.${i}|${g}" title="자가평가">${marks[g]}</button>`)
            .join('')}</span></div>
        ${answerBox(w, i, !writing)}
        ${aiAnsNote(w, i)}
        ${aiWriteBox(w, i)}
      </div>`;
    })
    .join('');
  return section('sec-write', '05', '쓰기 유형 훈련', '写作 · 100자 서술 + 200자 서술', items);
}
function studyReading() {
  const list = passagesOf();
  const many = list.filter((P) => has(P.passage) || P.questions.some((q) => has(q.q))).length > 1;
  let n = 0, k = 0;
  const blocks = passageBases().map((base, j) => {
    const R = list[j];
    const qs = R.questions
      .map((q, i) => ({ q, i }))
      .filter((x) => has(x.q.q))
      .map(({ q, i }) => readingQuestion(q, i, n++, '', base))
      .join('');
    if (!has(R.passage) && !qs) return '';
    k++;
    const title = many ? `<span class="passage-no">지문 ${k}</span>${esc(R.title)}` : esc(R.title);
    return `<div class="passage-block">
    ${has(R.title) || many ? `<h3 class="r-title zh">${title}</h3>` : ''}
    ${has(R.passage) ? `<div class="passage zh">${nl2br(R.passage)}</div>
    <div class="r-tools no-print">${sayBtn(`${base}.passage`, '▶ 지문 듣기')}${reviewSession?.collect ? '' : aiBtn(base, 'AI 문장 풀이')}</div>` : ''}
    ${has(R.translation) ? `<details class="trans trans-d no-print"><summary>해석 보기</summary><div>${nl2br(R.translation)}</div></details>
    <div class="trans hm exam-hide print-only"><span class="lbl">해석</span>${nl2br(R.translation)}</div>` : ''}
    ${aiReadBox(R, base)}
    ${qs ? `<h3 class="sub-h">문제</h3>${qs}` : ''}
  </div>`;
  }).join('');
  if (!blocks) return section('sec-read', '04', '독해 유형 훈련', '阅读', empty('지문 없음'));
  return section('sec-read', '04', '독해 유형 훈련', `阅读 · 빈칸 / 배열 / 장문 이해${many ? ` · 지문 ${k}개` : ''}`, blocks);
}
function memoSection() {
  const study = ui.mode === 'study';
  const seen = new Set();
  const unknown = [...state.review, ...state.words].filter((w) => {
    const k = String(w.hanzi ?? '').trim();
    if (!k || isKnown(w) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const unk =
    study && unknown.length
      ? `<div class="unk exam-hide"><span class="lbl">아직 못 외운 단어 ${unknown.length}</span>${unknown
          .map((w) => `<span class="chip"><span class="zh">${esc(w.hanzi)}</span>${has(w.meaning) ? ` ${esc(w.meaning)}` : ''}</span>`)
          .join('')}</div>`
      : '';
  return section(
    'sec-memo', '06', '오늘의 정리', '总结',
    `${unk}${area('memo', state.memo, '', '헷갈린 점, 다음에 다시 볼 것', 5)}
    <div class="print-text">${has(state.memo) ? nl2br(state.memo) : ''}</div>`
  );
}

// 프리노트 화면: 큰 글 칸 하나 + 접힌 「단어」「메모」. 편집·학습 모두 같은 모양 (단어 표만 편집/학습에 맞게)
const freeOpen = {}; // 접은 칸을 열어 둔 채로 다시 그리기
function freeFold(key, title, n, body, count = true) {
  const open = freeOpen[key] ?? n > 0;
  return `<details class="free-fold" data-fold="${key}"${open ? ' open' : ''}><summary>${title}${count && n ? ` <small>${n}</small>` : ''}</summary>${body}</details>`;
}
function freeView() {
  const F = state.free || (state.free = { text: '' });
  const nWords = state.words.filter((w) => has(w.hanzi)).length;
  const text = SHARE ? `<div class="free-text">${nl2br(F.text)}</div>`
    : `${area('free.text', F.text, 'free-area', '일기, 다른 문제, 생각나는 것… 자유롭게', 14)}
    <div class="print-text">${has(F.text) ? nl2br(F.text) : ''}</div>
    ${aiOn() ? `<div class="wq-tools no-print">${aiBtn('free', 'AI 보기')}</div>` : ''}
    ${F.ai?.data?.zh || F.ai?.data?.lines ? aiFreeBox(F) : aiWriteBox(F, 'free', F.text)}`;
  return section('sec-free', '✎', '프리노트', '自由笔记', text) + notesFold();
}
// 프리노트 아래 접힌 「단어」「메모」
function notesFold() {
  const nWords = state.words.filter((w) => has(w.hanzi)).length;
  const words = ui.mode === 'edit' && !SHARE
    ? `${editWordTable('words')}<div class="row-tools">${addBtn('words', '단어 추가')}${pickBar('words')}${bulkBox('words', '한자 | 병음 | 품사 | 뜻 | 예문')}</div>`
    : nWords ? wordTools() + studyWordTable('words', orderedWords(state.words.map((w, i) => ({ w, i })).filter((x) => has(x.w.hanzi)))) : empty('단어 없음');
  const memo = SHARE ? (has(state.memo) ? `<div class="free-text">${nl2br(state.memo)}</div>` : empty('메모 없음'))
    : `${area('memo', state.memo, '', '헷갈린 점, 다음에 다시 볼 것', 4)}<div class="print-text">${has(state.memo) ? nl2br(state.memo) : ''}</div>`;
  return `<section class="sec free-more">${freeFold('words', '단어', nWords, words)}${freeFold('memo', '메모', has(state.memo) ? 1 : 0, memo, false)}</section>`;
}
// 여닫은 상태를 바로 기억 (입력 칸을 벗어나며 화면을 다시 그려도 그대로)
document.addEventListener('click', (e) => {
  const d = e.target.closest?.('[data-fold] > summary')?.parentElement;
  if (!d) return;
  e.preventDefault();
  d.open = freeOpen[d.dataset.fold] = !d.open;
}, true);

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
  freeSel = new Set();
  freeOpen.words = true;
  persist();
  render();
  setStatus(`단어 ${words.length}개를 넣었습니다`);
}

/* ========================= 모아 복습 =========================
   보관함 전체에서 아직 못 외운 단어와 오답 표시된 문제를 모아 한 화면에서 복습합니다.
   외움 체크·풀이 기록은 복습을 마칠 때 원래 기록에 반영합니다. */
const DRAFT_SRC = 'draft'; // 모아 복습에서 「지금 학습지」를 가리키는 출처 id
function collectLesson() {
  const lesson = newLesson();
  lesson.words = [];
  lesson.listening = [];
  lesson.sentences = [];
  lesson.reading.questions = [];
  lesson.writing = [];
  const words = new Map();
  let pool = library.filter((x) => x.lesson);
  // 지금 학습지도 포함: 보관함에 같은 내용이 없으면(아직 보관 안 했거나, 보관한 뒤에 더 적었으면) 지금 내용을 씁니다.
  const draftIncluded = hasContent() && !(session.archiveId && session.archivedFp === fingerprint(state));
  if (draftIncluded) {
    if (session.archiveId) pool = pool.filter((x) => x.id !== session.archiveId); // 보관된 예전 내용 대신 지금 내용
    pool.push({ id: DRAFT_SRC, date: state.meta.date || today(), savedAt: new Date().toISOString(), lesson: state });
  }
  const entries = pool.sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) || b.savedAt.localeCompare(a.savedAt));
  for (const e of entries) { // 최근 기록부터: 나중에 외운 단어는 예전 기록에서 빼기
    const L = normalize(e.lesson);
    const date = L.meta.date || e.date || '';
    for (const key of ['words', 'review']) {
      L[key].forEach((w, i) => {
        const k = String(w.hanzi ?? '').trim();
        if (!k) return;
        // 외운 단어도 모아 두고(「외운 단어도 보기」), 외움 여부는 단어마다 하나인 상태(isKnown)를 따릅니다.
        const known = isKnown(w);
        if (!words.has(k)) words.set(k, { ...blank.word(), ...w, known, _known0: known, from: w.from || date, _src: [] });
        else if (known && !words.get(k).known) Object.assign(words.get(k), { known, _known0: known }); // marks에 없는 단어: 사본 하나라도 체크면 외움 (홈 통계와 같은 기준)
        words.get(k)._src.push({ id: e.id, path: `${key}.${i}` });
      });
    }
    // 오답 표시된 문제 + 복습해서 오답이 풀린 문제(한 번이라도 틀렸던 것, 「복습한 오답도 보기」)
    const wrong = (q) => q.wrong || q.attempts.includes('X');
    L.listening.forEach((q, i) => {
      if (!wrong(q)) return;
      lesson.listening.push({ ...q, mine: '', checked: false, _wrong0: q.wrong, _base: q.attempts.length, _src: [{ id: e.id, path: `listening.${i}` }], _from: date });
    });
    passageBases(L).forEach((base, j) => {
      const P = passagesOf(L)[j];
      P.questions.forEach((q, i) => {
        if (!wrong(q)) return;
        lesson.reading.questions.push({
          ...q, mine: '', checked: false, _wrong0: q.wrong, _base: q.attempts.length, _src: [{ id: e.id, path: `${base}.questions.${i}` }],
          _from: date, _rtitle: P.title, _passage: P.passage,
        });
      });
    });
    // 자가평가 ✕·△인 쓰기: 빈 칸으로 다시 써 보고, ○로 매기면 다음부터 빠짐
    L.writing.forEach((w, i) => {
      if (!has(w.prompt) || (w.grade !== 'x' && w.grade !== 't')) return;
      lesson.writing.push({ ...w, mine: '', revealed: false, _grade0: w.grade, _src: [{ id: e.id, path: `writing.${i}` }], _from: date });
    });
  }
  lesson.words = [...words.values()];
  const n = entries.length - (draftIncluded ? 1 : 0);
  lesson.meta.title = `모아 복습 · ${draftIncluded ? (n ? `지금 학습지 + 기록 ${n}개` : '지금 학습지') : `기록 ${n}개`}`;
  return lesson;
}
// view: 'all'(단어 + 오답) · 'words'(못 외운 단어만) · 'wrong'(틀린 문제만)
const COLLECT_VIEWS = ['all', 'words', 'wrong'];
async function startCollect(view = 'all') {
  // 열려 있는 복습·단어 학습지는 결과를 저장하고 닫은 뒤, 지금 학습지와 보관함을 함께 모읍니다.
  if (isReviewing()) closeReviewSession();
  vocabFlush(); // 보관 기록을 편집하던 중이면 남은 변경을 먼저 저장
  if (!library.length && !hasContent()) { alert('보관함에 기록이 없습니다.'); return; }
  if (!(await loadEverything())) return;
  const lesson = collectLesson();
  const nWords = lesson.words.filter((w) => !w.known).length;
  const nWrong = [...lesson.listening, ...lesson.reading.questions].filter((q) => q.wrong).length
    + lesson.writing.filter((w) => w._grade0).length;
  if (!nWords && !nWrong) {
    alert('못 외운 단어도, 틀린 문제도 없습니다!');
    setStatus(syncText);
    return;
  }
  if (view === 'wrong' && !nWrong) {
    alert('틀린 문제가 없습니다!\n\n「학습」에서 정답 확인을 하다 틀리면 오답으로 모입니다.');
    setStatus(syncText);
    return;
  }
  stashDraft();
  reviewSession = { id: 'collect', collect: true, title: lesson.meta.title, date: today() };
  state = normalize(lesson);
  reviewSession.savedFp = fingerprint(state);
  observed = JSON.stringify(state);
  session = { source: 'review', label: '모아 복습', syncable: false };
  ui.mode = 'study';
  ui.wordOrder = null;
  ui.collectAll = false;
  ui.card = null; // 카드 묶음은 이번에 모은 단어로 새로
  ui.collectDone = false;
  ui.collectView = COLLECT_VIEWS.includes(view) ? view : 'all';
  syncText = view === 'wrong' ? '오답 복습 중' : '모아 복습 중';
  persist();
  render();
  window.scrollTo({ top: 0 });
  setStatus(`${view === 'wrong' ? '오답만' : '모아 복습'} · 못 외운 단어 ${nWords}개 · 오답 ${nWrong}문항`);
}
// 모아 복습 결과를 원래 기록에 반영: 외운 단어는 known, 새로 푼 기록은 회독 기록에 추가
// 모아 복습 결과(풀이 기록·자가평가)를 원래 기록에 옮기는 변경 목록. path로 찾되, 그사이 문항 순서가 바뀌었으면 같은 문제·제시어로 찾음
function applyOps(L, ops) {
  for (const op of ops) {
    const writing = op.prompt != null;
    const same = (t) => !!t && (writing ? t.prompt === op.prompt : (t.question ?? t.q) === op.q);
    let t = getPath(L, op.path);
    if (!same(t)) t = (writing ? L.writing : [...L.listening, ...allReadingQs(L)]).find(same);
    if (!t) continue;
    if (writing) { t.grade = op.grade; continue; }
    if (op.added.length) {
      t.attempts = [...(t.attempts || []), ...op.added];
      t.lastResult = op.lastResult;
    }
    t.wrong = op.wrong;
  }
  return L;
}
function writeBackCollected() {
  const ops = new Map(); // 보관 기록 id → 변경 목록
  const addOp = (s, op) => { if (s.id !== DRAFT_SRC) ops.set(s.id, [...(ops.get(s.id) || []), { ...op, path: s.path }]); };
  // 복습 전에 작업하던 학습지가 그 보관 기록이면 같은 변경을 학습지에도 적용 (나중에 덮어쓰지 않게)
  const draftId = draftUi?.session?.archiveId;
  const draftInSync = !!draftId && !!draftState && fingerprint(draftState) === draftUi.session.archivedFp;
  const toDraft = (s, op) => { if (draftState && (s.id === DRAFT_SRC || s.id === draftId)) applyOps(draftState, [{ ...op, path: s.path }]); };
  // 외움 체크는 누를 때 단어 외움 상태(marks)에 바로 반영되므로 여기서는 풀이 기록만 옮깁니다.
  state.words.forEach((w) => { w._known0 = isKnown(w); });
  [...state.listening, ...state.reading.questions].forEach((q) => {
    const added = q.attempts.slice(q._base || 0);
    if (!added.length && q.wrong === q._wrong0) return;
    const op = { q: q.question ?? q.q, added, lastResult: q.lastResult, wrong: q.wrong };
    for (const s of q._src || []) { addOp(s, op); toDraft(s, op); }
    q._base = q.attempts.length;
    q._wrong0 = q.wrong;
  });
  // 쓰기: 다시 매긴 자가평가만 원래 기록에 반영 (○면 다음 모아 복습에서 빠짐)
  state.writing.forEach((w) => {
    if (!w._grade0 || w.grade === w._grade0 || !w.grade) return;
    const op = { prompt: w.prompt, grade: w.grade };
    for (const s of w._src || []) { addOp(s, op); toDraft(s, op); }
    w._grade0 = w.grade;
  });
  let n = 0;
  for (const [id, list] of ops) {
    const e = library.find((x) => x.id === id);
    if (!e?.lesson) continue;
    upsertArchive(applyOps(cloneLesson(e.lesson), list), id, e.title, list);
    n++;
  }
  if (draftInSync) draftUi.session.archivedFp = fingerprint(draftState);
  return n;
}
// 모아 복습에 보일 문제: 열 때 오답이던 것 (이번에 맞혀도 끝날 때까지는 흐리게 남음). 「복습한 오답도 보기」면 전부.
const collectShown = (q) => !!ui.collectDone || q._wrong0 !== false;
function collectReading() {
  const list = state.reading.questions.map((q, i) => ({ q, i })).filter((x) => has(x.q.q) && collectShown(x.q));
  if (!list.length) return '';
  // 문제마다 원래 지문을 접어서 붙여 둠
  const ctx = (q) => (has(q._passage)
    ? `<details class="ctx"><summary>지문 보기 · ${esc(q._rtitle || '제목 없음')}${q._from ? ` · ${esc(q._from.replace(/-/g, '.'))}` : ''}</summary><div class="passage zh">${nl2br(q._passage)}</div></details>`
    : '');
  const items = list.map(({ q, i }, n) => ctx(q) + readingQuestion(q, i, n, wrongToggle(`reading.questions.${i}`, q))).join('');
  return section('sec-read', '03', '독해 오답', `阅读 · ${list.length}문항`, items);
}
// 모아 복습에 보이는 단어: 기본은 모아 복습을 열 때 못 외운 단어, 「외운 단어도 보기」면 전부
const collectWords = () => vocabList().filter((x) => ui.collectAll || !x.w._known0);
function collectView() {
  const all = vocabList();
  // 외운 단어도 함께 보고 체크를 풀 수 있습니다.
  const knownBefore = all.filter((x) => x.w._known0).length;
  const words = collectWords();
  const card = !!ui.collectCard && !printing;
  const toggle = knownBefore && !printing
    ? `<label class="tb-check dark"><input type="checkbox" data-ui="collectAll" data-rerender${ui.collectAll ? ' checked' : ''}> 외운 단어도 보기 (${knownBefore}개)${card ? '' : ' · 체크를 풀면 다시 못 외운 단어가 됩니다'}</label>`
    : '';
  const seg = printing ? '' : `<span class="seg"><button class="mini${card ? '' : ' on'}" data-action="collect-card" data-arg="">목록</button><button class="mini${card ? ' on' : ''}" data-action="collect-card" data-arg="1">카드</button></span>`;
  const tools = seg || toggle ? `<div class="word-tools no-print vocab-filter">${seg}${toggle}</div>` : '';
  const wsec = !all.length ? ''
    : card ? vocabCard(words, tools, '01')
    : section('sec-words', '01', ui.collectAll ? '단어 전체' : '못 외운 단어', `生词 · ${words.length}개`,
      tools + (words.length ? `${wordTools()}${studyWordTable('words', orderedWords(words))}` : empty('못 외운 단어가 없습니다')));
  const qs = [...state.listening, ...state.reading.questions];
  const ws = state.writing.filter((w) => w._grade0 && has(w.prompt));
  const nWrong = qs.filter((q) => q._wrong0 !== false).length + ws.length;
  const doneBefore = qs.filter((q) => q._wrong0 === false).length; // 열 때 이미 복습이 끝나 있던 오답
  const doneToggle = doneBefore && !printing
    ? `<div class="word-tools no-print"><label class="tb-check dark"><input type="checkbox" data-ui="collectDone" data-rerender${ui.collectDone ? ' checked' : ''}> 복습한 오답도 보기 (${doneBefore}개)</label></div>`
    : '';
  const lsec = state.listening.some(collectShown) ? studyListening(collectShown).replace('듣기 유형 훈련', '듣기 오답') : '';
  const view = COLLECT_VIEWS.includes(ui.collectView) ? ui.collectView : 'all';
  // 전체 / 단어만 / 오답만 전환 (인쇄할 때는 지금 보이는 것만 나감)
  const tab = (v, label, n) => `<button class="mini${view === v ? ' on' : ''}" data-action="collect-view" data-arg="${v}">${label} <small>${n}</small></button>`;
  const filter = printing ? '' : `<div class="word-tools no-print collect-filter"><span class="seg">${tab('all', '전체', all.filter((x) => !x.w._known0).length + nWrong)}${tab('words', '단어만', all.filter((x) => !x.w._known0).length)}${tab('wrong', '오답만', nWrong)}</span></div>`;
  const wsecW = ws.length ? studyWriting((w) => !!w._grade0).replace('<span class="sec-no">05</span>', '<span class="sec-no">04</span>').replace('쓰기 유형 훈련', '쓰기 다시 쓰기').replace('写作 · 100자 서술 + 200자 서술', `写作 · ✕·△ ${ws.length}개`) : '';
  const qPart = doneToggle + lsec + collectReading() + wsecW;
  const wrongPart = nWrong || ui.collectDone ? qPart : section('sec-listen', '02', '오답', '错题', doneToggle + empty('틀린 문제가 없습니다 · 「학습」에서 정답 확인을 하다 틀리면 여기에 모입니다'));
  return filter + (view === 'wrong' ? wrongPart : view === 'words' ? wsec || section('sec-words', '01', '못 외운 단어', '生词', empty('단어 없음')) : wsec + qPart);
}

/* ========================= 단어 학습지 =========================
   문제집에서 만난 단어를 빠르게 모아 두고 목록·카드로 외우는 화면.
   보관함에 kind: 'vocab' 기록으로 저장되고, 모아 복습에도 들어갑니다. */
function vocabFlush() {
  // 보관 기록을 편집하던 중이면 남은 변경을 먼저 그 기록에 저장
  clearTimeout(archiveTimer);
  if (!isReviewing() && session.source === 'archive' && session.archiveId && session.archivedFp !== fingerprint(state)) saveToLibrary(true);
}
function enterVocab(lesson, id, savedAt = '') {
  vocabFlush();
  if (isReviewing()) closeReviewSession();
  stashDraft();
  state = padVocab(normalize(lesson));
  state.meta.kind = 'vocab';
  const fresh = !id;
  reviewSession = { id: id || newArchiveId(), vocab: true, title: state.meta.title || '단어 학습지', date: state.meta.date || today() };
  reviewSession.savedFp = fresh ? '' : fingerprint(state); // 파일에서 불러온 새 학습지는 바로 보관
  reviewSession.loadedAt = savedAt; // 이 화면이 보관함의 어느 버전(savedAt)에서 왔는지 → refreshOpen
  observed = JSON.stringify(state);
  session = { source: 'review', label: '단어 학습지', syncable: false };
  ui.mode = 'study';
  ui.wordOrder = null;
  ui.card = null;
  const empty = !state.words.some((w) => has(w.hanzi));
  ui.vocabTab = 'input'; // 보관함에서 열어도 일반 학습지처럼 고칠 수 있는 「단어 넣기」로. 외우기는 위 탭에서
  syncText = vocabText;
  if (fresh && lessonHasContent(state)) saveReviewResult(true);
  persist();
  render();
  window.scrollTo({ top: 0 });
  if (empty) focusVocabAdd(); // 빈 학습지만 바로 입력 칸으로 (태블릿에서 키보드가 불쑥 뜨지 않게)
}
async function openVocab(id) {
  if (isVocab() && reviewSession.id === id) return;
  const item = await fetchEntry(id);
  if (!item) return;
  enterVocab(item.lesson, item.id, item.savedAt);
  setStatus(`단어 학습지를 열었습니다 · ${item.title || ''}`);
}
function focusVocabAdd() {
  const el = document.querySelector('#vocabAdd [name="hanzi"]');
  if (el) el.focus();
}
function addVocabWord(form) {
  const get = (n) => String(form.elements[n]?.value ?? '').trim();
  const hanzi = get('hanzi');
  const msg = $('#vocabAddMsg');
  if (!hanzi) { focusVocabAdd(); return; }
  const dup = state.words.findIndex((w) => String(w.hanzi ?? '').trim() === hanzi);
  if (dup >= 0) {
    if (msg) { msg.textContent = `이미 있는 단어입니다 · ${dup + 1}번 ${hanzi}`; msg.classList.add('warn'); }
    form.elements.hanzi.select();
    return;
  }
  const word = { ...blank.word(), hanzi, pinyin: numToTone(get('pinyin')), pos: get('pos'), meaning: get('meaning'), example: get('example') };
  const at = appendAfterLast(state.words, [word]);
  ui.wordOrder = null;
  ui.card = null;
  scheduleSave();
  render();
  const m = $('#vocabAddMsg');
  if (m) m.textContent = `${at + 1}번 줄에 추가했습니다 · ${hanzi} (모두 ${state.words.filter((w) => has(w.hanzi)).length}개)`;
  focusVocabAdd();
}
const vocabList = () => state.words.map((w, i) => ({ w, i })).filter((x) => has(x.w.hanzi));
// 카드로 외우기: 단어 학습지의 「카드로 외우기」 탭, 모아 복습의 「카드」
const cardOn = () => (isVocab() && ui.vocabTab === 'card') || (isCollecting() && !!ui.collectCard);
const deckSource = () => (isCollecting() ? collectWords() : vocabList());
// 카드 묶음: 못 외운 단어(없으면 전체)를 섞어서. 단어 위치가 바뀌어도 되도록 한자로 기억합니다.
function buildDeck(onlyKeys) {
  const list = deckSource();
  let pick = onlyKeys ? list.filter((x) => onlyKeys.includes(x.w.hanzi.trim())) : list.filter((x) => !isKnown(x.w));
  if (!pick.length) pick = list;
  const keys = pick.map((x) => x.w.hanzi.trim());
  for (let k = keys.length - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1));
    [keys[k], keys[j]] = [keys[j], keys[k]];
  }
  ui.card = { keys, pos: 0, flip: false, marks: {} };
}
const cardWord = (key) => state.words.find((w) => String(w.hanzi ?? '').trim() === key);
function deckValid() {
  const c = ui.card;
  const keys = new Set(deckSource().map((x) => x.w.hanzi.trim()));
  return !!c && Array.isArray(c.keys) && c.keys.length > 0 && c.keys.every((k) => keys.has(k));
}
function vocabTabs(list) {
  const known = list.filter((x) => isKnown(x.w)).length;
  const tab = ui.vocabTab || 'input';
  const t = (id, label) => `<button class="mini${tab === id ? ' on' : ''}" data-action="vocab-tab" data-arg="${id}">${label}</button>`;
  const pct = list.length ? Math.round((known / list.length) * 100) : 0;
  return `<div class="vocab-tabs no-print">
    <span class="seg">${t('input', '단어 넣기')}${t('list', '목록으로 외우기')}${t('card', '카드로 외우기')}</span>
    <span class="vocab-count"><b>${list.length}</b>단어 · 외움 <b>${known}</b> · 남음 <b>${list.length - known}</b></span>
    <span class="vocab-bar-track" title="외움 ${pct}%"><span style="width:${pct}%"></span></span>
  </div>`;
}
function vocabInput(list) {
  return section('sec-words', 'W', '단어 넣기', `录入 · ${list.length}/${state.words.length}`,
    `<form class="vocab-add no-print" id="vocabAdd" autocomplete="off">
      <input class="f big zh" name="hanzi" placeholder="汉字" lang="zh-CN" aria-label="한자">
      <input class="f" name="pinyin" data-pinyin placeholder="병음 · ni3 hao3" spellcheck="false" aria-label="병음">
      <input class="f va-pos" name="pos" placeholder="품사" aria-label="품사">
      <input class="f" name="meaning" placeholder="뜻" aria-label="뜻">
      <input class="f zh va-ex" name="example" placeholder="예문" lang="zh-CN" aria-label="예문">
      <button class="mini va-go" type="submit">+ 추가</button>
    </form>
    <p class="vocab-msg no-print" id="vocabAddMsg" role="status"></p>
    ${editWordTable('words')}
    <div class="row-tools"><button class="mini" data-action="vocab-rows" data-arg="10">+ 10줄</button><button class="mini" data-action="vocab-rows" data-arg="50">+ 50줄</button>${pickBar('words')}${bulkBox('words', '한자 | 병음 | 품사 | 뜻 | 예문', '추가')}</div>`);
}
function vocabStudy(list) {
  const shown = ui.vocabUnknownOnly ? list.filter((x) => !isKnown(x.w)) : list;
  const tools = `<div class="word-tools no-print vocab-filter"><label class="tb-check dark"><input type="checkbox" data-ui="vocabUnknownOnly" data-rerender${ui.vocabUnknownOnly ? ' checked' : ''}> 못 외운 것만 보기</label></div>`;
  const body = !list.length
    ? empty('단어 없음')
    : shown.length ? wordTools() + tools + studyWordTable('words', orderedWords(shown)) : tools + empty('모두 외웠습니다');
  return section('sec-words', 'W', '목록으로 외우기', `生词 · ${shown.length}개`, body);
}
// lead: 제목 아래 맨 위에 넣을 도구 (모아 복습의 「목록 · 카드」) · no: 제목 번호
function vocabCard(list, lead = '', no = 'W') {
  if (!list.length) return section('sec-words', no, '카드로 외우기', '卡片', lead + empty('단어 없음'));
  if (!deckValid()) buildDeck();
  const c = ui.card;
  const ko = ui.wordDir === 'ko';
  const dirSeg = `<span class="seg">
      <button class="mini${ko ? '' : ' on'}" data-action="dir" data-arg="zh">중 → 한</button>
      <button class="mini${ko ? ' on' : ''}" data-action="dir" data-arg="ko">한 → 중</button>
    </span>`;
  if (c.pos >= c.keys.length) {
    const marks = Object.values(c.marks);
    const yes = marks.filter((v) => v === 'yes').length;
    const again = c.keys.filter((k) => c.marks[k] === 'no');
    return section('sec-words', no, '카드로 외우기', `卡片 · ${c.keys.length}장`,
      `${lead}<div class="vcard vc-done"><p class="vc-big">한 바퀴 끝!</p><p class="vc-sub">이번 바퀴 외움 <b>${yes}</b> · 아직 <b>${again.length}</b></p></div>
      <div class="vc-tools">${again.length ? `<button class="mini on" data-action="card-again">아직인 ${again.length}개만 다시</button>` : ''}<button class="mini" data-action="card-restart">못 외운 단어로 새로 섞기</button><button class="mini ghost" data-action="card-all">전체 다시</button></div>`);
  }
  const w = cardWord(c.keys[c.pos]);
  const i = state.words.indexOf(w);
  const front = ko
    ? `<p class="vc-big vc-ko">${esc(w.meaning || '(뜻 없음)')}</p>${has(w.pos) ? `<p class="vc-sub">${esc(w.pos)}</p>` : ''}`
    : `<p class="vc-big zh">${esc(w.hanzi)}</p>`;
  const back = `<div class="vc-back">
      ${ko ? `<p class="vc-hz zh">${esc(w.hanzi)}</p>` : ''}
      ${has(w.pinyin) ? `<p class="vc-py">${esc(w.pinyin)}</p>` : ''}
      ${!ko ? `<p class="vc-mean">${has(w.pos) ? `<span class="vc-pos">${esc(w.pos)}</span>` : ''}${esc(w.meaning || '(뜻 없음)')}</p>` : ''}
      ${has(w.example) ? `<p class="vc-ex zh">${exHtml(w)}${sayBtn(`words.${i}.example`)}</p>` : ''}
    </div>`;
  const pct = Math.round((c.pos / c.keys.length) * 100);
  return section('sec-words', no, '카드로 외우기', `卡片 · ${c.pos + 1} / ${c.keys.length}`,
    `${lead}<div class="word-tools no-print">${dirSeg}<button class="mini ghost" data-action="card-restart">새로 섞기</button></div>
    <div class="vc-progress"><span style="width:${pct}%"></span></div>
    <div class="vcard${c.flip ? ' flipped' : ''}${isKnown(w) ? ' was-known' : ''}" data-action="card-flip" role="button" tabindex="0" aria-label="카드 뒤집기">
      <span class="vc-no">${c.pos + 1} / ${c.keys.length}${isKnown(w) ? ' · 외운 단어' : ''}</span>
      ${front}${sayBtn(`words.${i}.hanzi`)}
      ${c.flip ? back : ''}
    </div>
    <div class="vc-tools">
      <button class="mini ghost" data-action="card-prev"${c.pos ? '' : ' disabled'}>이전</button>
      <button class="mini vc-no-btn" data-action="card-mark" data-arg="no">✗ 아직</button>
      <button class="mini vc-yes-btn" data-action="card-mark" data-arg="yes">✓ 외웠음</button>
    </div>`);
}
function vocabView() {
  const list = vocabList();
  if (printing) {
    // 출력: 단어 표만 (시험지 모드면 병음·뜻 칸이 비어서 나옵니다)
    return section('sec-words', 'W', '단어', `生词 · ${list.length}개`, list.length ? studyWordTable('words', list) : empty('단어 없음'));
  }
  const tab = ui.vocabTab || 'input';
  return vocabTabs(list) + (tab === 'card' ? vocabCard(list) : tab === 'list' ? vocabStudy(list) : vocabInput(list));
}

/* ========================= 보관 기록 열기 · 복습 · 새 학습지 ========================= */
async function openArchive(id, mode = 'edit') {
  if (entryIsVocab(library.find((x) => x.id === id))) return openVocab(id);
  if (isReviewing()) closeReviewSession();
  const item = await fetchEntry(id);
  if (!item) return;
  if (isVocabLesson(item.lesson)) return openVocab(id);
  if (hasContent() && session.archivedFp !== fingerprint(state)) saveToLibrary(true); // 지금 학습지는 보관해 두고 열기
  draftState = null;
  draftUi = null;
  reviewSession = null;
  state = normalize(item.lesson);
  observed = JSON.stringify(state);
  session = { source: 'archive', label: '보관 기록 편집', syncable: false, archiveId: item.id, archivedFp: fingerprint(state), loadedAt: archivePending.has(item.id) ? '' : item.savedAt };
  ui.mode = mode;
  ui.wordOrder = null;
  baseAt = null;
  dirty = false;
  syncText = localText();
  persist();
  render();
  window.scrollTo({ top: 0 });
  setStatus(`보관 기록을 편집용으로 열었습니다 · ${(item.date || '').replace(/-/g, '.')}`);
}
function closeReviewSession() {
  if (!isReviewing()) return;
  const vocab = isVocab();
  clearTimeout(archiveTimer);
  const changed = reviewSession.savedFp !== fingerprint(state) && saveReviewResult(true); // 체크·회독 기록은 종료할 때 원래 기록에 자동 저장
  const draft = draftState ? normalize(draftState) : newLesson();
  const draftFp = draftState ? draftUi?.fp : null;
  const backToDraft = !!draftState && hasContent();
  state = draft;
  session = Object.assign({ source: 'new', label: '새 학습지', syncable: true }, draftUi?.session || {});
  ui.mode = backToDraft ? (draftUi?.mode || 'edit') : 'edit';
  ui.wordOrder = backToDraft ? (draftUi?.wordOrder ?? null) : null;
  draftState = null;
  draftUi = null;
  reviewSession = null;
  observed = JSON.stringify(state);
  // 복습 결과(외운 단어 등)가 학습지에도 반영됐으면 바뀐 것으로 처리해 서버·보관함에 올림
  if (draftFp && fingerprint(state) !== draftFp) { observed = ''; trackLesson(); }
  if (!dirty) syncText = session.syncable ? `이 기기에 저장됨 · ${where()} 확인 중` : localText();
  persist();
  render();
  planSync(0);
  setStatus((changed ? (vocab ? '단어 학습지를 보관함에 저장했습니다 · ' : '복습 결과를 원래 기록에 저장했습니다 · ') : '') + (backToDraft ? '이전 작업 중인 학습지로 돌아왔습니다' : '새 학습지로 돌아왔습니다'));
}
// 새 학습지: 지금 학습지는 보관함에 자동 보관, 못 외운 단어는 「지난 회차 단어」로 이어짐
function startNewLesson(ask = true, make = null) {
  if (isReviewing()) {
    if (ask && !isVocab() && !confirm('복습을 마치고 새 학습지를 시작하시겠습니까?\n\n복습 결과는 원래 기록에 저장됩니다.')) return;
    closeReviewSession(); // 복습 결과는 마칠 때 자동 저장
    ask = false;
  }
  const carry = make ? [] : carryWords();
  const keep = hasContent() && session.archivedFp !== fingerprint(state);
  const msg = '새 학습지를 시작하시겠습니까?' + (keep ? '\n\n지금 학습지는 보관함에 자동으로 보관됩니다.' : '') + (carry.length ? `\n못 외운 단어 ${carry.length}개는 「지난 회차 단어」로 이어집니다.` : '');
  if (ask && hasContent() && !confirm(msg)) return;
  clearTimeout(archiveTimer);
  if (keep) saveToLibrary(true);
  state = make ? make() : newLesson();
  if (!state.meta.lid) state.meta.lid = newLid();
  if (!make) state.review = carry;
  observed = JSON.stringify(state);
  session = { source: 'new', label: '새 학습지', syncable: true, fresh: true };
  ui.mode = 'edit';
  ui.wordOrder = null;
  dirty = false;
  syncText = web && navigator.onLine ? '새 학습지' : offlineText;
  persist();
  render();
  window.scrollTo({ top: 0 });
  setStatus((keep ? '이전 학습지를 보관했습니다 · ' : '') + (carry.length ? `지난 회차 단어 ${carry.length}개를 이어서 가져왔습니다` : '새 학습지를 열었습니다'));
  renderShelf();
}
// 열린 학습지 지우기: 보관함 기록까지 지우고 빈 기본 학습지 + 보관함을 엶
function deleteOpen() {
  if (isCollecting() || !confirm('이 학습지를 지울까요?\n보관함 기록도 함께 지워집니다.')) return;
  const id = isReviewing() ? reviewSession.id : session.archiveId || sameLessonId(state);
  if (id && library.some((x) => x.id === id)) {
    archiveChange(id, false);
    library = library.filter((x) => x.id !== id);
  }
  dropOpen();
  setStatus('학습지를 지웠습니다');
}
// 다른 기기에서 지운 학습지를 열어 두고 있었으면 닫음 (그대로 두면 다음 저장 때 되살아남)
function goneElsewhere() {
  dropOpen();
  alert('다른 기기에서 지운 학습지라 닫았습니다.');
}
// 열린 학습지를 보관하지 않고 닫고 빈 기본 학습지로. 서버 학습지 자리였으면 빈 학습지를 바로 올려 다른 기기도 따라오게
function dropOpen() {
  clearTimeout(archiveTimer);
  const gone = { lid: state.meta.lid || '', fp: fingerprint(state) };
  const slot = !isReviewing() && session.source !== 'archive';
  if (isReviewing()) {
    reviewSession.savedFp = fingerprint(state); // 닫을 때 다시 보관하지 않게
    closeReviewSession(); // 단어 학습지 밑에 있던 학습지로 돌아온 뒤 새 학습지로 (그 학습지는 보관됨)
  } else state = newLesson();
  startNewLesson(false, newLesson);
  session.gone = gone; // 서버에 남은 사본을 「다른 기기 버전」으로 보관하지 않게 (isGone)
  if (slot) { dirty = true; due = 0; }
  ui.shelfOpen = true;
  persist();
  render();
  if (slot) planSync(0);
}
const isGone = (lesson) => {
  const g = session.gone;
  return !!g && ((!!g.lid && lesson?.meta?.lid === g.lid) || fingerprint(lesson) === g.fp);
};
// 날짜가 지난 학습지가 열려 있으면 「오늘 학습지 시작 / 이어 쓰기」를 묻는 띠
function needDayBar() {
  const d = state.meta.date || '';
  return !isReviewing() && session.source === 'new' && !!d && d < today() && ui.dayBarSkip !== today() && hasContent();
}

/* ========================= 화면 그리기 ========================= */
// 화면 위 알림 띠 (첫 방문·백업·드라이브·날짜 지난 학습지 공통)
const noticeBar = (cls, title, buttons) =>
  `<div class="day-bar${cls ? ' ' + cls : ''} no-print"><div><strong>${title}</strong></div><div class="day-tools">${buttons}</div></div>`;
function renderBackupBar() {
  if (!needBackupBar()) return '';
  const b = backupInfo();
  const ago = b.at ? `마지막 백업 ${Math.floor((Date.now() - b.at) / DAY)}일 전` : '아직 백업한 적 없음';
  return noticeBar('backup-bar', ago,
    `<button class="mini day-go" data-action="save-full">전체 백업</button><button class="mini ghost" data-action="backup-later">나중에</button>`);
}
function renderDayBar() {
  if (!needDayBar()) return '';
  return noticeBar('', `${esc(state.meta.date.replace(/-/g, '.'))} 학습지가 열려 있습니다`,
    `<button class="mini day-go" data-action="new-today">오늘 학습지 시작</button><button class="mini ghost" data-action="keep-day">이어 쓰기</button>`);
}
function renderReviewBar() {
  if (!isReviewing()) return '';
  if (isVocab()) return `<div class="review-bar vocab-bar no-print"><div><strong>단어 학습지</strong></div><div class="review-tools"><button class="mini" data-action="close-review-session">닫기</button></div></div>`;
  return `<div class="review-bar no-print">
    <div><strong>${reviewSession.collect ? (ui.collectView === 'wrong' ? '오답만 복습' : '모아 복습') : '기록 복습'}</strong><span class="review-meta">${esc((reviewSession.date || '').replace(/-/g, '.'))} · ${esc(reviewSession.title || '제목 없음')}</span></div>
    <div class="review-tools"><button class="mini" data-action="close-review-session">마치고 돌아가기</button><button class="mini" data-action="close-review-new">마치고 새 학습지</button></div>
  </div>`;
}
function renderSessionBar() {
  const p = progress();
  return `<div class="session-bar no-print">
    <div class="session-main"><strong>${esc(session.label)}</strong></div>
    <div class="session-stats">${isFreeLesson(state) ? `<span class="chip">외우는 중 ${p.unknown}</span>` : `<span class="chip">지난 회차 남음 ${p.review}</span><span class="chip">외우는 중 ${p.unknown}</span><span class="chip">오답 ${p.wrong}</span><span class="chip">새 학습지로 넘어가요 ${p.carry}</span>`}</div>
  </div>`;
}
function renderMeta() {
  const el = $('#lessonMeta');
  if (isVocab() && !printing) {
    el.innerHTML = `<div class="meta-edit">
      <label>날짜 <input type="date" class="f" data-bind="meta.date" value="${esc(state.meta.date)}"></label>
      <label class="grow">제목 <input class="f" data-bind="meta.title" value="${esc(state.meta.title)}" placeholder="제목"></label>
    </div>`;
  } else if (ui.mode === 'edit') {
    el.innerHTML = `<div class="meta-edit">
      <label>날짜 <input type="date" class="f" data-bind="meta.date" value="${esc(state.meta.date)}"></label>
      <label class="grow">${isFreeLesson(state) ? '제목' : '주제'} <input class="f" data-bind="meta.title" value="${esc(state.meta.title)}" placeholder="${isFreeLesson(state) ? '제목' : '주제'}"></label>
    </div>`;
  } else {
    el.innerHTML = `<div class="meta-view">
      <span class="meta-date">${esc((state.meta.date || '').replace(/-/g, '.'))}</span>
      <span class="meta-title">${has(state.meta.title) ? esc(state.meta.title) : isVocabLesson(state) ? '단어 학습지' : isFreeLesson(state) ? '프리노트' : '제목 없음'}</span>
    </div>`;
  }
}
function renderDday() {
  const t0 = new Date(today() + 'T00:00:00');
  $('#dday').innerHTML = ddayList()
    .filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date || ''))
    .map((d) => {
      const target = new Date(d.date + 'T00:00:00');
      const weekday = target.toLocaleDateString('ko-KR', { weekday: 'short' });
      const diff = Math.round((target - t0) / 86400000);
      const tag = diff > 0 ? `D-${diff}` : diff === 0 ? 'D-DAY' : `D+${-diff}`;
      return `<div class="dd${diff < 0 ? ' past' : ''}">
        <span class="dd-l">${esc(d.label)}</span>
        <span class="dd-n">${tag}</span>
        <time class="dd-d" datetime="${d.date}">${d.date.replace(/-/g, '.')} (${weekday})</time>
      </div>`;
    })
    .join('');
}
const shownQuotes = () => quoteList().filter((q) => q && (has(q.zh) || has(q.ko)));
let quoteIdx = Math.floor(Math.random() * Math.max(1, shownQuotes().length));
function quoteTts() { try { return ttsOn(); } catch (e) { return false; } } // 처음 그릴 때는 아직 AI 코드가 준비 전
function renderQuote() {
  const list = shownQuotes();
  const el = $('#quote');
  el.hidden = !list.length;
  if (!list.length) return;
  const q = list[quoteIdx % list.length];
  el.innerHTML = `${has(q.zh) ? `<p class="q-zh zh">${esc(q.zh)}${quoteTts() ? ' <button class="say" data-action="quote-say" title="듣기">▶</button>' : ''}</p>` : ''}${has(q.ko) ? `<p class="q-ko">${esc(q.ko)}</p>` : ''}${has(q.src) ? `<cite>${esc(q.src)}</cite>` : ''}`;
}
/* ---------- 앱 버전 · 강제 새로 고침 ---------- */
// APP_VERSION·APP_UPDATED는 version.js에 있습니다 (홈과 학습지가 함께 씀).
// 저장해 둔 화면 파일(서비스 워커·캐시)만 지우고 다시 받음. 학습 기록(이 기기 저장)은 그대로.
async function refreshApp() {
  persist();
  try {
    if ('serviceWorker' in navigator) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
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
/* ---------- AI 도우미 (Gemini · PHP 서버 · 설정에 키를 넣었을 때만) ----------
   키는 서버에만 있고 api.php?ai=…가 대신 부름. 결과는 문항·지문에 저장해 다른 기기에서도 봄. */
const AI_GUIDE = 'https://github.com/yellowbrickssss/hsk5ji/blob/main/AI-학습모드.md';
let aiInfo = null;
const aiBusy = new Set();
const aiBusyAt = new Map(); // 누른 시각 → 버튼에 지난 초를 보여 줌 (기다리는 중인지 알 수 있게)
const aiBusyText = (path) => `AI 보는 중… ${Math.round((Date.now() - (aiBusyAt.get(path) || Date.now())) / 1000)}초`;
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
  if (confirm('서버 저장 공간이 부족해 음성을 저장하지 못했습니다.\n\n받아 둔 Gemini 음성을 모두 지울까요?\n(지운 음성은 다시 누르면 새로 받습니다)'))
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
      if (e.s === 'start') return `${hm} Gemini 요청 시작 (${e.v} · ${e.n}자 · 호스팅 PHP 시간 제한 ${e.lim ? e.lim + '초' : '없음'})`;
      if (e.s === 'done') return `${hm} Gemini 답 ${e.g || '연결 실패'}${e.m ? ` · ${e.m}` : ''} · ${e.sec}초 걸림`;
      if (e.s === 'split') return `${hm} 줄 나누기가 글자 수와 맞지 않아 ${e.n}줄은 하나씩 다시 받음`;
      if (e.s === 'fatal') return `${hm} PHP 멈춤 (${e.sec}초 뒤): ${e.m}`;
      return '';
    }).filter(Boolean);
    if (!rows.length) return '';
    const last = log[log.length - 1];
    const hint = last.s === 'start' ? '\n→ Gemini 답을 기다리다 끝나지 못함 (호스팅이 PHP를 멈춘 것으로 보임)' : '';
    return `\n\n서버 기록:\n${rows.join('\n')}${hint}`;
  } catch (e) { return ''; }
}
// AI 오류 알림: 무슨 일 + 원인(어디서 · 코드)
function aiErrorText(err) {
  if (err.status === 401) return authErrorText();
  const [msg, cause] = aiErrorCause(err);
  const detail = err.data?.detail ? `\nGemini 메시지: ${String(err.data.detail).slice(0, 200)}` : '';
  return `${msg}\n\n원인: ${cause}${detail}`;
}
function aiErrorCause(err) {
  const st = err.status, d = err.data || null, g = d?.gemini, e = d?.error || '';
  if (st === 'timeout') return ['AI 응답이 오지 않았습니다.', '기다리는 시간 안에 서버 답이 없음 (잠시 뒤 다시)'];
  if (!st) return ['서버에 연결하지 못했습니다.', `이 기기의 인터넷 연결이 끊김${err.message ? ` (${String(err.message).slice(0, 80)})` : ''}`];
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
  if (st === 409 && e === 'TTS not configured') return ['Gemini 음성이 꺼져 있습니다.', '설정 → AI 도우미 → 읽어 주기가 「기기 음성」'];
  if (e === 'Disk full') return ['서버 저장 공간이 부족합니다.', '호스팅 용량이 거의 다 차서 음성 파일을 저장하지 못함 (설정 → 음성 지우기)'];
  if (st === 409) return ['AI 도우미가 꺼져 있습니다.', '설정 → AI 도우미에 API 키가 없음'];
  if (st === 429 && e === 'Daily limit') return ['오늘 쓸 수 있는 횟수를 다 썼습니다.', '이 사이트의 하루 제한 (글 1000번 · 음성 3000번, 한국 시간 자정에 풀림)'];
  if (st === 429) return ['요청이 너무 잦습니다.', '이 사이트의 10분 제한 (글 100번 · 음성 300번). 10분쯤 뒤 다시'];
  if (st === 502 && e === 'Empty answer') return ['AI가 빈 답을 보냈습니다.', 'Gemini 답이 비어 있음 (다시 시도)'];
  if (!d && [502, 503, 504].includes(st)) return ['호스팅이 연결을 끊었습니다.', `호스팅 ${st} · 답이 오래 걸려 호스팅이 먼저 끊음 (Gemini 한도와는 무관, 잠시 뒤 다시)`];
  if (!d && st === 500) return ['서버 PHP에서 오류가 났습니다.', '호스팅 500 · PHP 실행 오류 (메모리·시간 제한 등)'];
  return ['AI 답을 받지 못했습니다.', `서버 ${st}${e ? ` · ${e}` : ''}`];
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
async function aiAsk(path) {
  const mode = path.match(/^free\|(mine|source)$/)?.[1]; // 프리노트: 글 종류를 정해서 다시
  if (mode) path = 'free';
  if (aiBusy.has(path) || !(await ensureAccess(true))) return;
  const free = path === 'free', write = free || path.startsWith('writing.');
  const model = path.endsWith('|model'), solve = /\.questions\.\d+$/.test(path) || /^listening\.\d+$/.test(path);
  const realPath = path.replace(/\|model$/, '');
  const host = state, item = getPath(state, realPath);
  if (!item) return;
  if (free && !has(item.text)) { alert('먼저 글을 써 주세요.'); return; }
  const src = model ? '' : free ? String(item.text ?? '') : write ? String(item.mine ?? '') : String(item.passage ?? '');
  const payload = model ? { task: 'model', kind: [item.label, item.guide].filter(has).join(' · '), target: item.target || 0, prompt: item.prompt, hints: item.hints }
    : solve ? solvePayload(realPath, item)
    : free ? { task: 'free', mine: src, ...(mode ? { mode } : {}) }
    : write
      ? { task: 'write', kind: [item.label, item.guide].filter(has).join(' · '), target: item.target || 0, prompt: item.prompt, hints: item.hints, mine: src }
      : { task: 'read', title: item.title, passage: src };
  aiBusy.add(path);
  aiBusyAt.set(path, Date.now());
  render();
  let done = false;
  try {
    const r = await aiAskFetch(payload);
    done = true;
    if (model) {
      item.answer = String(r.data.answer || '').trim();
      item.aiAns = { at: r.at, model: r.model, ko: r.data.ko || '', points: aiList(r.data.points) };
    } else if (solve) {
      item.answer = r.data.answer;
      item.aiSolve = { at: r.at, model: r.model, text: solveText(r.data) };
    } else item.ai = { at: r.at, model: r.model, src, data: r.data };
    if (free) freeSel = new Set(); // 새 결과: 고른 낱말 비움
    if (host === state) persist();
  } catch (err) {
    if (err.status === 401) authLost();
    aiAlert(err, aiErrorText(err));
  } finally {
    aiBusy.delete(path);
    aiBusyAt.delete(path);
    render();
    // 결과 칸이 보이게 (휴대폰에서 아래로 밀려 안 보일 때)
    if (done && !model && !solve) document.querySelector(`[data-action="ai-ask"][data-arg="${path}"]`)?.closest('.wq, .sec')?.querySelector('.ai-box')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
// Gemini 읽어 주기 (설정에서 켰을 때). 소리는 줄마다 서버에 저장 (막 받은 wav는 이 기기에서 32kbps mp3로 바꿔 다시 올림).
// 실패하면 기기 음성으로 읽고 한 번만 알림. 재생기는 Web Audio 하나(wa): 하나를 누르면 앞의 것이 멈춤.
const ttsOn = () => aiOn() && !!aiInfo.tts;
const wa = { ctx: null, src: null, buf: null, key: '', at: 0, off: 0, playing: false };
const waCtx = () => (wa.ctx = wa.ctx || new (window.AudioContext || window.webkitAudioContext)());
function waStop() {
  if (wa.src) { wa.src.onended = null; try { wa.src.stop(); } catch (e) { /* 이미 끝남 */ } }
  wa.src = null;
  wa.playing = false;
  if (typeof paintTtsAll === 'function') paintTtsAll();
}
async function waPlay(buf, key, from = 0, dur, rate = 1) {
  waStop();
  const ctx = waCtx();
  if (ctx.state === 'suspended') await ctx.resume();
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
const ttsWaitText = (n) => typeof n === 'number' ? `받는 중… ${n}개 남음` : 'Gemini가 만드는 중…';
// 학습지 단어의 병음을 성조 참고로 함께 보냄 (그 줄에 나오는 단어만)
function ttsPinyin(lines) {
  const all = lines.join('\n'), seen = new Set();
  return [...(state.words || []), ...(state.review || [])].filter((w) => has(w?.hanzi) && has(w?.pinyin) && !seen.has(w.hanzi) && seen.add(w.hanzi) && all.includes(String(w.hanzi).trim()))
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
// 글 하나 (▶ 지문 듣기)
async function geminiSpeak(text, rate, gen) {
  waStop();
  let bufs;
  const t0 = Date.now();
  try { bufs = await fetchLines([text]); } catch (err) {
    if (err.status === 401) { authLost(); return true; }
    if (!gTtsWarned) { gTtsWarned = true; aiAlert(err, `Gemini 음성을 받지 못해 기기 음성으로 읽습니다.\n\n${aiErrorText(err)}${await ttsLogText()}`); }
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
  const gen = ++speakGen;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  waStop();
  const t0 = Date.now();
  try { await fetchLines(lines.includes(text) ? lines : [text]); } catch (err) {
    if (err.status === 401) { authLost(); return; }
    if (!gTtsWarned) { gTtsWarned = true; aiAlert(err, `Gemini 음성을 받지 못해 기기 음성으로 읽습니다.\n\n${aiErrorText(err)}${await ttsLogText()}`); }
    if (gen === speakGen) speak(text, false, 0.9, true);
    return;
  }
  if (gen !== speakGen) return;
  ttsReadyAlert(t0);
  waPlay(lineBufs.get(text), 'say', 0);
}
// 3초 넘게 걸렸으면 갑자기 소리 나지 않게 알린 뒤 읽음
const ttsReadyAlert = (t0) => { if (Date.now() - t0 > 3000) alert('Gemini 음성이 준비됐습니다.\n확인을 누르면 읽습니다.'); };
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
  const gen = ++speakGen;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  waStop();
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
  const gen = ++speakGen;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  waStop();
  let buf;
  try { [buf] = await fetchLines([line]); } catch (err) {
    if (err.status === 401) { authLost(); return; }
    if (!gTtsWarned) { gTtsWarned = true; aiAlert(err, `Gemini 음성을 받지 못해 기기 음성으로 읽습니다.\n\n${aiErrorText(err)}${await ttsLogText()}`); }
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
  const gen = ++speakGen;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  waStop();
  const t0 = Date.now();
  let bufs;
  try { bufs = await fetchLines(lines); } catch (err) {
    if (err.status === 401) { authLost(); return; }
    if (!gTtsWarned) { gTtsWarned = true; aiAlert(err, `Gemini 음성을 받지 못해 기기 음성으로 읽습니다.\n\n${aiErrorText(err)}${await ttsLogText()}`); }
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
  const gen = ++speakGen;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  waStop();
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
  if (at < 0) return false;
  let buf;
  try { [buf] = await fetchLines([line], { cachedOnly: true }); } catch (err) { return false; }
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
// 다른 ▶ (지문·듣기 대본·AI 상자·문구)도 꾹 누르기 / Shift+클릭: 그 ▶가 읽는 줄을 서버에서 지우고 새로 받아 재생
const GEM_SAY = /\.passage$|^free\.ai\.data\.zh$/; // Gemini로 읽는 ▶ (나머지는 기기 음성)
const SAY_BTN = '[data-action="say"],[data-action="say-slow"],[data-action="quote-say"]';
function sayLines(b) {
  if (!ttsOn()) return null;
  const act = b.dataset.action, arg = b.dataset.arg || '';
  if (act === 'quote-say') { const list = shownQuotes(), l = String(list[quoteIdx % list.length]?.zh || '').trim(); return l ? [l] : null; }
  const lq = /^listening\.\d+\.script$/.test(arg) && getPath(state, arg.replace(/\.script$/, ''));
  if (lq) return lq.audio?.id ? null : scriptLines(lq);
  const t = /\.ai\.data\.(?:sentences|phrases|better)\.\d+\.zh$/.test(arg) ? aiLine(getPath(state, arg)) : GEM_SAY.test(arg) ? zhOnly(getPath(state, arg)) : '';
  return has(t) ? [t] : null;
}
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
  const b = e.target.closest?.(SAY_BTN);
  segHeld = false;
  if (!b || !ttsOn()) return;
  const seg = b.dataset.action === 'say' && SEG_SAY.test(b.dataset.arg || '');
  if (seg ? segBusy.has(segKey(b.dataset.arg)) : !sayLines(b)) return;
  clearTimeout(segHold);
  segHold = setTimeout(() => { segHeld = true; if (navigator.vibrate) navigator.vibrate(15); if (seg) sayAgain(b.dataset.arg); else sayAgainLines(b); }, 600);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => document.addEventListener(t, () => clearTimeout(segHold), true));
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.(SAY_BTN) && ttsOn()) e.preventDefault(); });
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
function genModelOpts(sel) {
  const lite = (aiInfo.lite || []).filter((m) => m !== aiInfo.model);
  if (!gen.model || (gen.model !== 'auto' && gen.model !== aiInfo.model && !lite.includes(gen.model))) gen.model = 'auto';
  sel.innerHTML = [['auto', '자동'], [aiInfo.model, `${aiInfo.model} (도우미)`], ...lite.map((m) => [m, `${m} (경량)`])]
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
  // 유형은 앱이 정해 줌: 듣기 = 4유형 × 대화/독백 8장, 독해 = 장문 2 · 빈칸 1 · 배열 1, 장문 질문 3개는 4종류에서 차례로
  let form = '', qtype = '', rkind = '', rq = [];
  if (base) form = base.script ? (/[男女][一二12]?\s*[:：]/.test(base.script) ? 'talk' : 'mono') : '';
  else if (part === 'listen') [qtype, form] = bagDraw('listen', LISTENING_TYPES.flatMap(([t]) => [t + '|talk', t + '|mono']), (c) => c.split('|')[0]).split('|');
  else if (part === 'read') {
    rkind = bagDraw('read', ['long', 'long*', 'blank', 'order'], (c) => c.replace('*', '')).replace('*', '');
    if (rkind === 'long') while (rq.length < 3) { const x = bagDraw('rq', GEN_RQ); if (!rq.includes(x)) rq.push(x); }
  }
  try {
    const r = await aiAskFetch({ task: 'gen', part, form, qtype, rkind, rq, model: gen.model, theme: base ? '' : bagDraw('theme', GEN_THEMES),
      avoid: genRecent(), seed: Math.floor(Math.random() * 1e6), ...(base ? { base } : {}) });
    const d = r.data || {};
    if (qtype) d.type = qtype;
    if (rkind) d.rkind = rkind;
    if (part === 'listen') Object.assign(d, genShuffle(d));
    if (part === 'read') d.questions = aiList(d.questions).slice(0, 5).map(genShuffle);
    gen.item = { part, at: r.at, model: r.model, ...d, from: base?.label || '', dict: new Set(String(d.seg || '').split(/[|\s]+/).map((w) => w.replace(/[^\p{Script=Han}]/gu, '')).filter((w) => [...w].length > 1)) };
    if (has(d.topic)) localStorage.setItem('zhNotepad.v1.genTopics', JSON.stringify([String(d.topic).slice(0, 20), ...genRecent()].slice(0, 20)));
  } catch (err) {
    if (err.status === 401) authLost();
    gen.err = aiErrorText(err);
  } finally {
    gen.loading = false;
    genShow();
  }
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
async function genAudio(play = false) {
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
    if (play) { ttsReadyAlert(t0); waPlay(bufs.length > 1 ? joinBufs(bufs) : bufs[0], 'gen', 0); } // 오래 걸렸으면 알린 뒤 읽음
  } catch (err) {
    if (gen.item !== it) return;
    gen.audio = 'fail';
    genPaintSay();
    if (err.status === 401) authLost();
    else if (play) aiAlert(err, `Gemini 음성을 받지 못해 기기 음성으로 읽습니다.\n\n${aiErrorText(err)}${await ttsLogText()}`);
    if (play) speak(it.script, false, 0.9, true);
  }
}
const genPaintSay = (t) => document.querySelectorAll('.gen-say').forEach((b) => { b.textContent = t || '▶ 듣기'; b.disabled = !!t; });
async function genSay(what) {
  const it = gen.item;
  if (!it) return;
  if (what !== 'script') { speak(String(getPath(it, what) ?? ''), false, 0.9); return; }
  if (!ttsOn() || gen.audio === 'fail') { speak(it.script, false, 0.9, !ttsOn()); return; }
  if (wa.playing && wa.key === 'gen') { waStop(); return; }
  if (gen.audio === 'ok') {
    const bufs = await fetchLines(genLines());
    waPlay(bufs.length > 1 ? joinBufs(bufs) : bufs[0], 'gen', 0);
  } else genAudio(true);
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
    }
  });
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
  const fbHtml = fb ? `<div class="ai-box"><p class="ai-comment">${nl2br(fb.comment || '')}</p>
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
  gen.fbBusy = true;
  genShow();
  try {
    const r = await aiAskFetch({ task: 'write', kind: labelOf(GEN_PARTS, it.part), target: it.part === 'write100' ? 100 : 200,
      prompt: genPrompt(it), hints: it.hints || '', mine: gen.mine });
    if (gen.item === it) gen.fb = { ...r.data, at: r.at, model: r.model, src: gen.mine };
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
      target: w100 ? 100 : 200, prompt: genPrompt(it), hints: it.hints || '', answer: it.answer || '', mine: gen.mine };
    if (gen.fb) w.ai = { at: gen.fb.at, model: gen.fb.model, src: gen.fb.src, data: { corrected: gen.fb.corrected, fixes: gen.fb.fixes, better: gen.fb.better, comment: gen.fb.comment } };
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
  try { gen.saved = await intoAiLesson((L) => (it.part === 'photo' ? snapInsert : genInsert)(L, it)); } finally {
    gen.saving = false;
    genShow();
  }
}
$('#genDialog')?.addEventListener('close', () => { if (wa.key === 'gen') waStop(); });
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
    ${i.set && (i.ttsModels || []).length ? `<div class="ai-form ai-tts"><span class="lbl">읽어 주기</span>
      <select class="f" data-ai="tts" aria-label="읽어 주기"><option value="">기기 음성</option>${i.ttsModels.map((m) => `<option value="${esc(m)}"${m === i.tts ? ' selected' : ''}>Gemini ${esc(short(m))}</option>`).join('')}</select>
      ${i.tts ? '<button type="button" class="mini ghost" data-action="tts-clear" data-arg="lesson">이 학습지 음성 지우기</button><button type="button" class="mini ghost" data-action="tts-clear">모두 지우기</button>' : ''}</div>` : ''}
    <p class="set-ver" id="aiMsg">키는 서버에만 저장됩니다. 무료 키로 보낸 글은 Google이 제품 개선에 쓸 수 있습니다.</p></section>`;
}
document.addEventListener('change', async (e) => {
  const k = e.target.dataset?.ai;
  if (!k) return;
  const msg = $('#aiMsg');
  msg.textContent = '저장 중…';
  try {
    aiInfo = await aiFetch('config', { [k]: e.target.value }, 30000);
  } catch (err) {
    msg.textContent = aiErrorLine(err);
    return;
  }
  gTtsWarned = false;
  renderSettings();
  $('#aiMsg').textContent = aiInfo.tts ? '읽어 주기: Gemini' : '읽어 주기: 기기 음성';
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
function updateFooter() {
  $('#footText').textContent = `我的中文本 · ${(state.meta.date || '').replace(/-/g, '.')}${has(state.meta.title) ? ' · ' + state.meta.title : ''}`;
}
const SHELF_PER_PAGE = 5;
// 보관함 색인: 기록 종류 → 이름. 주제 검색에 이 이름을 치면 그 종류만 보임
const SHELF_TAGS = { vocab: '단어', free: '노트', ai: 'AI' };
const entryTag = (e) => entryIsVocab(e) ? 'vocab' : SHELF_TAGS[e.kind] ? e.kind : e.lesson?.meta?.ai ? 'ai' : '';
function shelfQuery(text) {
  const tags = new Set(), words = [];
  String(text || '').trim().toLowerCase().split(/\s+/).filter(Boolean).forEach((w) => {
    const k = Object.keys(SHELF_TAGS).find((x) => SHELF_TAGS[x].toLowerCase() === w);
    if (k) tags.add(k); else words.push(w);
  });
  return { tags, title: words.join(' ') };
}
function renderShelf() {
  const el = $('#shelf');
  if (!el) return;
  el.hidden = !ui.shelfOpen;
  const dateQuery = String(ui.shelfDateQuery || '').trim();
  const q = shelfQuery(ui.shelfTitleQuery);
  const kind = ['lesson', 'vocab'].includes(ui.shelfKind) ? ui.shelfKind : '';
  // 공부한 날짜 순으로 표시 (복습 결과를 반영해도 순서가 흔들리지 않게)
  const byDate = [...library].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || b.savedAt.localeCompare(a.savedAt));
  const filtered = byDate.filter((item) => {
    const d = String(item.date || '').replace(/\./g, '-');
    const t = String(item.title || '').toLowerCase();
    return (!dateQuery || d.includes(dateQuery)) && (!q.title || t.includes(q.title)) && (!q.tags.size || q.tags.has(entryTag(item)))
      && (!kind || (kind === 'vocab') === entryIsVocab(item));
  });
  // 같은 날짜·같은 제목(또는 같은 학습지 id)의 기록이 여러 개면 표시해 정리할 수 있게
  const base = (t) => String(t || '').replace(/ · (다른 기기 버전|이 기기 버전|백업 불러오기 전)$/, '').trim();
  const untitled = new Set(['', '제목 없음', '단어 학습지']); // 제목이 없으면 같은 날 다른 학습지일 수 있어 묶지 않음
  const groupKey = (x) => entryLid(x) || (untitled.has(base(x.title)) ? x.id : `${x.date}|${base(x.title)}`);
  const groups = new Map();
  library.forEach((x) => groups.set(groupKey(x), (groups.get(groupKey(x)) || 0) + 1));
  const row = (item) => {
    const vocab = entryIsVocab(item);
    const tag = entryTag(item);
    const dupN = groups.get(groupKey(item)) || 1;
    // 제목을 누르면 그 학습지가 열림 (단어 학습지는 단어 화면으로). 학습 모드는 위 도구 막대에서.
    return `<article class="shelf-item${vocab ? ' is-vocab' : ''}">
        <button type="button" class="shelf-open" data-action="load-archive" data-arg="${item.id}"><span class="shelf-meta"><strong>${tag ? `<em class="kind-tag t-${tag}">${SHELF_TAGS[tag]}</em>` : ''}${dupN > 1 ? `<em class="kind-tag dup-tag" title="같은 학습지로 보이는 기록이 ${dupN}개 있습니다. 내용을 확인하고 필요 없는 것을 삭제하십시오.">중복 ${dupN}</em>` : ''}${esc(item.title || '제목 없음')}</strong><span>${esc((item.date || '').replace(/-/g, '.'))}</span></span></button>
        <button type="button" class="mini ghost shelf-del" data-action="delete-archive" data-arg="${item.id}">삭제</button>
      </article>`;
  };
  // 한 쪽에 5개씩, 아래 ‹ › 로 넘김
  const pages = Math.max(1, Math.ceil(filtered.length / SHELF_PER_PAGE));
  ui.shelfPage = Math.min(Math.max(0, ui.shelfPage | 0), pages - 1);
  const items = filtered.length
    ? filtered.slice(ui.shelfPage * SHELF_PER_PAGE, (ui.shelfPage + 1) * SHELF_PER_PAGE).map(row).join('')
      + (pages > 1 ? `<nav class="shelf-pages"><button type="button" class="mini ghost" data-action="shelf-page" data-arg="${ui.shelfPage - 1}"${ui.shelfPage ? '' : ' disabled'} aria-label="이전">‹</button><span>${ui.shelfPage + 1} / ${pages}</span><button type="button" class="mini ghost" data-action="shelf-page" data-arg="${ui.shelfPage + 1}"${ui.shelfPage < pages - 1 ? '' : ' disabled'} aria-label="다음">›</button></nav>` : '')
    : `<p class="empty">기록 없음</p>`;
  if (!el.querySelector('.shelf-search')) {
    el.innerHTML = `<div class="shelf-head"><h3>학습기록 보관함</h3><button class="mini ghost" data-action="toggle-shelf">닫기</button></div>
      <p class="shelf-note"><span id="archiveStatus" role="status"></span> <button class="mini ghost" data-action="sync-archive">동기화</button></p>
      <div class="shelf-kinds"></div>
      <div class="shelf-search">
        <input class="f" data-ui="shelfDateQuery" value="${esc(ui.shelfDateQuery)}" placeholder="날짜 검색 · 2026-12 또는 2026-12-09">
        <input class="f" data-ui="shelfTitleQuery" value="${esc(ui.shelfTitleQuery)}" placeholder="주제·색인 검색 · 여행 / 단어 / 노트">
      </div>
      <p class="shelf-count"></p><div class="shelf-results"></div>`;
  }
  // 전체 / 학습지 / 단어 나눠 보기
  const nVocab = library.filter(entryIsVocab).length;
  const tab = (v, label, n) => `<button type="button" class="mini${kind === v ? ' on' : ''}" data-action="shelf-kind" data-arg="${v}">${label} <small>${n}</small></button>`;
  el.querySelector('.shelf-kinds').innerHTML = `<span class="seg">${tab('', '전체', library.length)}${tab('lesson', '학습지', library.length - nVocab)}${tab('vocab', '단어', nVocab)}</span>`;
  el.querySelector('.shelf-count').textContent = `표시 ${filtered.length} / 전체 ${library.length}`;
  el.querySelector('.shelf-results').innerHTML = items;
}
function applyUi() {
  const b = document.body;
  b.classList.toggle('mode-edit', ui.mode === 'edit');
  b.classList.toggle('mode-study', ui.mode === 'study');
  b.classList.toggle('hide-pinyin', !printing && !!ui.hidePinyin);
  b.classList.toggle('hide-meaning', !printing && !!ui.hideMeaning);
  b.classList.toggle('reviewing', isReviewing());
  b.classList.toggle('vocab', isVocab());
  $('#btnEdit').classList.toggle('on', ui.mode === 'edit');
  $('#btnStudy').classList.toggle('on', ui.mode === 'study');
  $('#btnShelf')?.classList.toggle('on', !!ui.shelfOpen);
  document.querySelectorAll('[data-ui]').forEach((el) => {
    if (el.type === 'checkbox') el.checked = !!ui[el.dataset.ui];
    else if (el.value !== String(ui[el.dataset.ui] ?? '')) el.value = ui[el.dataset.ui] ?? '';
  });
}
// 다른 기기에서 받은 변경으로 다시 그릴 때: 입력 중이면 입력을 마친 뒤에 (키보드가 닫히거나 글자가 끊기지 않게)
function renderWhenIdle() {
  const a = document.activeElement;
  const typing = a && a.closest && a.closest('#app') && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(a.type)));
  if (!typing) { render(); return; }
  a.addEventListener('blur', () => setTimeout(() => { if (!document.activeElement?.closest?.('#app input:not([type=checkbox]), #app textarea')) render(); else renderWhenIdle(); }, 0), { once: true });
}
// AI 문제 학습지 학습 화면: 비어 있는 단어·문장 칸은 뺌
function render() {
  if (pickRef !== state) { pickKey = null; pickSet = new Set(); freeSel = new Set(); pickRef = state; } // 다른 학습지를 열면 선택 끝
  applyUi();
  renderMeta();
  const html = isVocab()
    ? vocabView()
    : isCollecting()
    ? collectView()
    : isFreeLesson(state)
    ? freeView()
    : ui.mode === 'edit'
      ? editWords() + editReview() + editListening() + editSentences() + editReading() + editWriting() + memoSection()
      : state.meta.ai
      ? (state.words.some((w) => !isBlankWord(w)) ? studyWords() : '') + (state.review.length ? studyReview() : '') + studyListening()
        + (state.sentences.some((x) => has(x.zh)) ? studySentences() : '') + studyReading() + studyWriting() + memoSection()
      : studyWords() + studyReview() + studyListening() + studySentences() + studyReading() + studyWriting() + memoSection();
  if (SHARE) { $('#app').innerHTML = html; updateFooter(); return; }
  $('#app').innerHTML = renderBackupBar() + renderDayBar() + (isReviewing() ? '' : renderSessionBar()) + renderReviewBar() + jumpNav(html) + html; // 복습 중엔 복습 막대 하나만
  watchJump();
  renderShelf();
  updateFooter();
  syncPlayer();
  const fab = $('#aiFab');
  if (fab) fab.hidden = !aiOn();
  document.querySelectorAll('.ai-only').forEach((el) => { el.hidden = !aiOn(); });
  const pa = $('.paper-actions'); if (pa) pa.hidden = isCollecting(); // 모아 복습은 원래 기록에 반영만 하는 화면 (마칠 때 자동 반영, 공유할 학습지 아님)
  const del = $('#delOpen');
  if (del) del.hidden = isCollecting();
  if (undoRef !== state) checkpoint(); // 다른 학습지를 열면 되돌리기 기억을 비움
}

/* 바로 가기: 학습지 맨 위 한 줄 (단어 · 듣기 · 문장 · 독해 · 쓰기 · 정리), 내리면 도구 막대 밑에 붙어 따라옴 */
const JUMP = [['sec-words', '단어'], ['sec-review', '지난 단어'], ['sec-listen', '듣기'], ['sec-sent', '문장'], ['sec-read', '독해'], ['sec-write', '쓰기'], ['sec-memo', '정리']];
function jumpNav(html) {
  if (isVocab() || isFreeLesson(state)) return '';
  const got = JUMP.filter(([id]) => html.includes(`id="${id}"`));
  if (got.length < 3) return '';
  return `<nav class="jump no-print" aria-label="바로 가기">${got.map(([id, t]) => `<a href="#${id}" data-jump="${id}">${t}</a>`).join('')}</nav>`;
}
let jumpMark = null;
function watchJump() {
  const nav = document.querySelector('.jump');
  jumpMark = null;
  if (!nav) return;
  const tb = document.querySelector('.toolbar');
  const top = tb && getComputedStyle(tb).position === 'sticky' ? tb.offsetHeight : 0;
  document.documentElement.style.setProperty('--tbh', top + 'px');
  const links = [...nav.querySelectorAll('a')];
  jumpMark = () => {
    const line = top + nav.offsetHeight + 30;
    let cur = links[0];
    links.forEach((a) => { const el = document.getElementById(a.dataset.jump); if (el && el.getBoundingClientRect().top <= line) cur = a; });
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = links[links.length - 1];
    links.forEach((a) => a.classList.toggle('on', a === cur));
    nav.classList.toggle('stuck', nav.getBoundingClientRect().top <= top + 1);
  };
  jumpMark();
}
let jumpRaf = 0;
addEventListener('scroll', () => { if (jumpMark && !jumpRaf) jumpRaf = requestAnimationFrame(() => { jumpRaf = 0; jumpMark?.(); }); }, { passive: true });
addEventListener('resize', () => { if (jumpMark) watchJump(); });
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('.jump a');
  if (!a) return;
  e.preventDefault();
  document.getElementById(a.dataset.jump)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

/* ========================= 일괄 붙여넣기 ========================= */
const BULK = {
  words: { fields: ['hanzi', 'pinyin', 'pos', 'meaning', 'example'], make: blank.word, name: '단어' },
  sentences: { fields: ['zh', 'pinyin', 'ko', 'point'], make: blank.sentence, name: '문장' },
  // 독해 문제: 문제 | A | B | C | D | 정답 | 해설. 보기 없이 정답이 O/X면 OX 문제
  rq: {
    path: 'reading.questions', name: '독해 문제', fields: ['q', 'a', 'b', 'c', 'd', 'answer', 'explain'], make: () => ({}),
    done: (o) => {
      const q = blank.question();
      const opts = [o.a, o.b, o.c, o.d].map((x) => String(x ?? '').replace(/^[A-Da-d][.)．、:]\s*/, ''));
      const ans = String(o.answer ?? '').trim().toUpperCase().replace(/^[○◯]$/, 'O').replace(/^[×✕]$/, 'X');
      q.q = o.q;
      q.explain = o.explain;
      if (!opts.some(has) && (ans === 'O' || ans === 'X')) { q.type = 'ox'; q.answer = ans; } else { q.options = opts; q.answer = /^[ABCD]$/.test(ans) ? ans : ''; }
      return q;
    },
  },
};
const HEADER_WORDS = /^(#|no\.?|번호|한자|汉字|단어|병음|拼音|중국어|原文|문장|문제|题目|정답|答案)$/i;
// 품사처럼 보이는 칸: 명, 동사, 名, n., adj. … 「명·동」「名/动」처럼 여러 개도
const POS_ONE = '(?:명사?|동사?|형용사|형|부사?|양사?|대사?|대명사|수사?|개사?|전치사|접속사|접|조사|감탄사|감|조동사|능원동사|수량사|의성어|성어|구|名词?|动词?|形容?词?|副词?|量词?|代词?|数词?|介词?|连词?|助词?|叹词?|拟声词|成语|短语|n|v|vt|vi|adj|adv|a|m|mw|pron|prep|conj|aux|int|num|cl)\\.?';
const POS_LIKE = new RegExp(`^[(（\\[]?${POS_ONE}(?:\\s*[·・,，、/&+\\s]\\s*${POS_ONE})*[)）\\]]?$`, 'i');
const bulkCfg = (key) => {
  const m = /^rq(\d+)$/.exec(key); // 추가 지문의 문제: rq1 → readingMore.0.questions
  return m ? { ...BULK.rq, path: `readingMore.${Number(m[1]) - 1}.questions` } : BULK[key];
};
async function bulkApply(key) {
  const cfg = bulkCfg(key);
  const text = $(`#bulk-${key}`).value;
  let headSwap = false;
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\|?\s*:?-{2,}/.test(l)) // 마크다운 표 구분선 제거
    .map((l) => {
      let cells = l.includes('\t') ? l.split('\t') : l.replace(/^\|/, '').replace(/\|$/, '').split('|');
      cells = cells.map((c) => c.trim());
      // 맨 앞 번호 칸 제거 (칸이 남거나, 단어·문장인데 둘째 칸이 한자일 때)
      if (/^\d+[.)]?$/.test(cells[0]) && (cells.length > cfg.fields.length || (!cfg.path && /\p{Script=Han}/u.test(cells[1] || '')))) cells.shift();
      return cells;
    })
    .filter((cells) => {
      if (!cells.some((c) => HEADER_WORDS.test(c))) return true;
      if (key === 'words') headSwap = cells.indexOf('뜻') >= 0 && cells.indexOf('품사') > cells.indexOf('뜻'); // 머리줄이 「뜻 | 품사」 순서면
      return false; // 표 머리줄 제거
    })
    .map((cells) => {
      // 단어: 예전 순서(뜻 | 품사)로 붙여 넣어도 품사 칸을 알아보고 맞춰 넣습니다.
      if (key === 'words' && (headSwap || (!POS_LIKE.test(cells[2] || '') && POS_LIKE.test(cells[3] || '')))) [cells[2], cells[3]] = [cells[3] || '', cells[2] || ''];
      const o = cfg.make();
      cfg.fields.forEach((f, i) => (o[f] = cells[i] || ''));
      if ('pinyin' in o) o.pinyin = numToTone(o.pinyin);
      return cfg.done ? cfg.done(o) : o;
    });
  if (!rows.length) {
    alert('붙여넣은 내용에서 읽을 줄을 찾지 못했습니다.');
    return;
  }
  if (isVocab() && key === 'words') {
    // 단어 학습지는 기존 목록 뒤에 덧붙이고, 이미 있는 한자는 건너뜁니다.
    const seen = new Set(state.words.map((w) => String(w.hanzi ?? '').trim()).filter(Boolean));
    const fresh = rows.filter((w) => {
      const k = String(w.hanzi ?? '').trim();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    appendAfterLast(state.words, fresh);
    ui.wordOrder = null;
    ui.card = null;
    persist();
    render();
    setStatus(`단어 ${fresh.length}개를 추가했습니다${rows.length > fresh.length ? ` · 중복·빈 줄 ${rows.length - fresh.length}개 제외` : ''}`);
    return;
  }
  const path = cfg.path || key;
  const filled = (r) => cfg.path ? has(r.q) || (r.options || []).some(has) : cfg.fields.some((f) => has(r[f]));
  const list = getPath(state, path);
  const n = list.filter(filled).length;
  // 이미 적은 게 있으면: 뒤에 덧붙이기 / 바꾸기
  const how = n ? await askChoice(`${cfg.name} ${n}개가 이미 있습니다.\n붙여넣은 ${rows.length}줄을 어떻게 넣을까요?`, ['뒤에 덧붙이기', '전체 바꾸기'], '일괄 붙여넣기') : 1;
  if (how < 0) return;
  let add = rows;
  if (how === 0) {
    if (key === 'words') { // 이미 있는 한자는 건너뜀
      const seen = new Set(list.map((w) => String(w.hanzi ?? '').trim()).filter(Boolean));
      add = rows.filter((w) => { const k = String(w.hanzi ?? '').trim(); return k && !seen.has(k) && seen.add(k); });
    }
    let at = list.length;
    while (at > 0 && !filled(list[at - 1])) at--;
    list.splice(at, list.length - at, ...add);
  } else setPath(state, path, rows);
  if (key === 'words') ui.wordOrder = null;
  persist();
  render();
  setStatus(`${cfg.name} ${add.length}개를 ${how === 0 ? '덧붙였습니다' : '넣었습니다'}${add.length < rows.length ? ` · 이미 있는 ${rows.length - add.length}개 제외` : ''}`);
}
// 고르기 창: 버튼 순서대로 0, 1… / 닫으면 -1
function askChoice(msg, labels, title = '확인') {
  return new Promise((done) => {
    const d = document.createElement('dialog');
    d.className = 'key-dialog no-print choice-dialog';
    d.innerHTML = `<h3>${esc(title)}</h3><p class="choice-msg">${nl2br(msg)}</p><div class="key-tools">${labels.map((l, k) => `<button type="button" class="mini${k ? '' : ' key-submit'}" data-k="${k}">${esc(l)}</button>`).join('')}<button type="button" class="mini ghost" data-k="-1">취소</button></div>`;
    let v = -1;
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { v = Number(b.dataset.k); d.close(); } });
    d.addEventListener('close', () => { d.remove(); done(v); });
    document.body.append(d);
    d.showModal();
  });
}

/* ========================= 인쇄 ========================= */
let savedTitle = document.title;
function doPrint() {
  if (ui.mode !== 'study') {
    ui.mode = 'study';
    render();
  }
  persist();
  document.body.classList.toggle('print-exam', ui.printMode === 'exam');
  savedTitle = document.title;
  document.title = fileBase() + (ui.printMode === 'exam' ? '_시험지' : ''); // PDF 기본 파일명
  setTimeout(() => window.print(), 80);
}
// 인쇄할 때는 가리기를 풀고, 단어는 원래 순서·중→한 방향으로 (Ctrl+P로 인쇄해도 동일)
function preparePrint() {
  if (printing) return;
  printing = true;
  if (ui.mode !== 'study') ui.mode = 'study';
  render();
}
window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', () => {
  printing = false;
  document.body.classList.remove('print-exam');
  document.title = savedTitle;
  render();
});

/* ========================= 이벤트 ========================= */
function handleAction(action, arg) {
  switch (action) {
    case 'mode':
      if (isReviewing() && arg === 'edit') return; // 복습 중에는 학습 화면만
      ui.mode = arg;
      persist();
      render();
      window.scrollTo({ top: 0 });
      break;
    case 'shuffle': {
      const idx = state.words.map((w, i) => (has(w.hanzi) ? i : -1)).filter((i) => i >= 0);
      for (let k = idx.length - 1; k > 0; k--) {
        const j = Math.floor(Math.random() * (k + 1));
        [idx[k], idx[j]] = [idx[j], idx[k]];
      }
      ui.wordOrder = idx;
      persist();
      render();
      break;
    }
    case 'unshuffle':
      ui.wordOrder = null;
      persist();
      render();
      break;
    case 'dir':
      ui.wordDir = arg;
      persist();
      render();
      break;
    case 'audio-pick': pickAudio(arg); break;
    case 'audio-multi': pickAudio(null); break;
    case 'audio-play': audioPlay(arg); break;
    case 'audio-back': if (player.id) au.currentTime = Math.max(0, au.currentTime - 5); break;
    case 'audio-remove': audioRemove(arg); break;
    case 'clear-review':
      if (!confirm('지난 회차 단어를 모두 지우시겠습니까?')) return;
      state.review = [];
      persist();
      render();
      break;
    case 'add-row': {
      const make = /\.questions$/.test(arg) ? blank.question : { words: blank.word, listening: blank.listening, sentences: blank.sentence, writing: blank.writing }[arg];
      getPath(state, arg).push(make());
      if (arg === 'words') ui.wordOrder = null;
      persist();
      render();
      break;
    }
    case 'add-passage':
      (state.readingMore = state.readingMore || []).push(blank.passage());
      persist();
      render();
      document.querySelector('#sec-read .passage-block:last-of-type')?.scrollIntoView({ block: 'start' });
      break;
    case 'del-passage': {
      const j = Number(arg), P = state.readingMore?.[j];
      if (!P) break;
      if ((has(P.passage) || P.questions.some((q) => has(q.q))) && !confirm(`지문 ${j + 2}와 그 문제를 지우시겠습니까?`)) break;
      state.readingMore.splice(j, 1);
      if (!state.readingMore.length) delete state.readingMore;
      persist();
      render();
      break;
    }
    case 'del-row': {
      const [parent, idx] = splitPath(arg);
      getPath(state, parent).splice(idx, 1);
      if (parent === 'words') { ui.wordOrder = null; ui.card = null; }
      if (pickKey) { pickKey = null; pickSet = new Set(); }
      persist();
      render();
      break;
    }
    case 'pick-start':
      pickKey = arg; pickSet = new Set();
      render();
      break;
    case 'pick-stop':
      pickKey = null; pickSet = new Set();
      render();
      break;
    case 'pick-all':
      pickSet = pickSet.size === state[arg].length ? new Set() : new Set(state[arg].map((_, i) => i));
      render();
      break;
    case 'pick-copy':
      if (pickSet.size) pickCopy(arg, document.activeElement?.dataset?.action === 'pick-copy' ? document.activeElement : $('.pick-copy'));
      break;
    case 'pick-del': {
      const n = pickSet.size;
      if (!n) return;
      state[arg] = state[arg].filter((_, i) => !pickSet.has(i));
      if (arg === 'words') { ui.wordOrder = null; ui.card = null; }
      pickKey = null; pickSet = new Set();
      persist();
      render();
      break;
    }
    case 'toggle-bulk': {
      const box = $(`#bulkbox-${arg}`);
      box.hidden = !box.hidden;
      if (!box.hidden) $(`#bulk-${arg}`).focus();
      break;
    }
    case 'bulk-apply':
      bulkApply(arg);
      break;
    case 'w-edit': {
      const i = Number(arg);
      if (wEditing.has(i)) wEditing.delete(i); else wEditing.add(i);
      render();
      if (wEditing.has(i)) document.querySelector(`[data-bind="writing.${i}.mine"]`)?.focus();
      break;
    }
    case 'pic-open':
      showPicSet();
      break;
    case 'pic-next':
      showPicSet(true);
      break;
    case 'pic-use':
      usePicSet();
      break;
    case 'pic-close':
      $('#picDialog').close();
      break;
    case 'examples':
      openExamples();
      break;
    case 'ex-open':
      exAct('open');
      break;
    case 'ex-mode':
      exAct('mode', arg);
      break;
    case 'ex-check':
      exAct('check');
      break;
    case 'ex-slow':
      exAct('slow');
      break;
    case 'ex-scope':
      exAct('scope', arg);
      break;
    case 'ex-prev':
      exAct('move', -1);
      break;
    case 'ex-next':
      exAct('move', 1);
      break;
    case 'ex-shuffle':
      exAct('shuffle');
      break;
    case 'ex-known':
      exAct('known', !!$('#exBody input[data-action="ex-known"]')?.checked);
      break;
    case 'ex-close':
      $('#exDialog').close();
      break;
    case 'say': {
      // 단어 ▶ (이번 단어 · 지난 회차 단어 · 모아 복습): 소리는 글자 내용으로 저장되므로 어느 학습지에서 받았든 같은 단어·예문이면 그대로 씀
      const m = arg.match(SEG_SAY);
      if (m && !ttsOn()) { speak(segWord(m)?.[m[3]]); break; }
      if (m && segBusy.has(segKey(arg))) break;
      if (m) { const w = segWord(m); saySegment(w, m[3]).then((ok) => { if (!ok) speak(w?.[m[3]]); }); break; }
      // AI 풀이·첨삭 속 문장·표현 ▶: 그 상자의 문장·표현을 한꺼번에 받아 두고 하나씩 (요청 1~2번)
      const grp = ttsOn() && arg.match(/^(.+\.ai\.data)\.(?:sentences|phrases|better|lines)\.\d+\.zh$/);
      if (grp) { aiGroupSay(grp[1], arg); break; }
      // Gemini 음성: 독해 지문 · 프리노트 「중국어로」, 그리고 mp3를 올리지 않은 듣기 문항의 들린 내용
      const lq = ttsOn() && /^listening\.\d+\.script$/.test(arg) && getPath(state, arg.replace(/\.script$/, ''));
      if (lq && !lq.audio?.id) { listenSay(lq); break; }
      speak(getPath(state, arg), false, 0.9, false, GEM_SAY.test(arg)); // 지문 · 프리노트 「중국어로」는 Gemini 음성
      break;
    }
      break;
    case 'ai-ask':
      aiAsk(arg);
      break;
    case 'tts-all':
      ttsAll();
      break;
    case 'quote-say':
      quoteSay();
      break;
    case 'quote-tts':
      quoteTtsAll();
      break;
    case 'tts-listen':
      ttsListenAll();
      break;
    case 'ai-lesson-new':
      $('#newDialog').close();
      startNewLesson(true, newAiLesson);
      break;
    case 'fab-toggle':
      fabToggle();
      break;
    case 'gen-open':
      fabToggle(false);
      genOpen();
      break;
    case 'snap-open':
      fabToggle(false);
      snapOpen();
      break;
    case 'snap-pick':
      $('#snapFile').click();
      break;
    case 'snap-cam':
      $('#snapCam').click();
      break;
    case 'snap-go':
      snapGo();
      break;
    case 'gen-go':
      genGo();
      break;
    case 'gen-pick':
      genPick(arg);
      break;
    case 'gen-say':
      genSay(arg);
      break;
    case 'gen-fb':
      genFeedback();
      break;
    case 'gen-word':
      genWord(arg);
      break;
    case 'free-word':
      freeWord(arg);
      break;
    case 'free-words':
      freeAddWords();
      break;
    case 'gen-words':
      genAddWords();
      break;
    case 'gen-save':
      genSave();
      break;
    case 'gen-close':
      waStop();
      $('#genDialog').close();
      break;
    case 'ai-clear': {
      const it = getPath(state, arg.replace(/\|model$/, ''));
      if (!it || !confirm('AI 결과를 지울까요?')) break;
      if (arg.endsWith('|model')) { if (it.aiAns) { it.answer = ''; it.revealed = false; delete it.aiAns; } }
      else if (it.aiSolve) { it.answer = ''; delete it.aiSolve; }
      else delete it.ai;
      persist();
      render();
      break;
    }
    case 'tts-clear': {
      // 이 학습지(단어·듣기·지문) 음성만, 또는 모두. 다음에 들을 때 새로 받음
      const lines = arg === 'lesson' ? [...wordsReadText().lines, ...state.words.flatMap((w) => ['hanzi', 'example'].map((k) => has(w.hanzi) && has(segText(w, k)) ? segText(w, k) + '。' : '')).filter(Boolean), ...state.listening.filter((q) => !q.audio?.id).flatMap(scriptLines),
        ...[...passageBases().map((b) => getPath(state, b)?.passage), state.free?.ai?.data?.zh].map(zhOnly).filter(has), ...aiList(state.free?.ai?.data?.lines).map((l) => aiLine(l.zh)).filter(has)] : null;
      if (lines && !lines.length) { alert('이 학습지에는 지울 음성이 없습니다.'); break; }
      if (!confirm(`${lines ? '이 학습지의' : '받아 둔'} Gemini 음성을 ${lines ? '' : '모두 '}지울까요?\n다음에 들을 때 새로 받으며, 그만큼 하루 한도를 씁니다.`)) break;
      aiFetch('tts-clear', lines ? { lines } : {}).then((r) => {
        if (lines) lines.forEach((l) => lineBufs.delete(l)); else lineBufs.clear();
        waStop(); wa.buf = null; wa.key = '';
        alert(`음성 ${r.removed}개를 지웠습니다.`);
      }).catch((err) => aiAlert(err, aiErrorText(err)));
      break;
    }
    case 'ai-remove':
      if (!confirm('서버에 저장한 Gemini API 키를 지울까요?')) break;
      aiFetch('config', { remove: true }).then((r) => { aiInfo = r; renderSettings(); render(); }).catch((err) => alert(`키를 지우지 못했습니다.\n\n${aiErrorLine(err)}`));
      break;
    case 'reveal': {
      const w = getPath(state, arg);
      w.revealed = !w.revealed;
      persist();
      render();
      break;
    }
    case 'grade': {
      const [path, g] = arg.split('|');
      const w = getPath(state, path);
      w.grade = w.grade === g ? '' : g;
      persist();
      render();
      break;
    }
    case 'check': {
      const q = getPath(state, arg);
      q.checked = true;
      recordAttempt(q);
      persist();
      render();
      break;
    }
    case 'retry': {
      const q = getPath(state, arg);
      q.checked = false;
      q.mine = '';
      persist();
      render();
      break;
    }
    case 'sync-archive':
      syncArchive(true);
      break;
    case 'shelf-kind':
      ui.shelfKind = arg;
      ui.shelfPage = 0;
      persist();
      renderShelf();
      break;
    case 'shelf-page':
      ui.shelfPage = +arg;
      persist();
      renderShelf();
      $('#shelf').scrollTop = 0;
      break;
    case 'toggle-shelf': {
      const open = !ui.shelfOpen;
      const apply = () => {
        ui.shelfOpen = open;
        if (open) syncArchive(true);
        persist();
        shiftPaper(render);
        if (open && narrow()) window.scrollTo({ top: 0 }); // 한 칸 화면: 노트 위에 열린 보관함으로
      };
      if (open) apply();
      else playOut($('#shelf'), apply, 150); // 닫을 때: 살짝 빠지는 모습을 보여 준 뒤 닫음
      break;
    }
    case 'load-archive':
      closeShelfIfNarrow();
      openArchive(arg, 'edit');
      break;
    case 'collect':
      closeShelfIfNarrow();
      startCollect(arg);
      break;
    case 'collect-view':
      ui.collectView = arg;
      ui.wordOrder = null;
      syncText = arg === 'wrong' ? '오답 복습 중' : '모아 복습 중';
      persist();
      render();
      window.scrollTo({ top: 0 });
      break;
    case 'print-as':
      ui.printMode = arg;
      persist();
      doPrint();
      break;
    case 'close-review-session':
      closeReviewSession();
      break;
    case 'delete-archive':
      if ((isVocab() && reviewSession.id === arg) || (isArchiveEdit() && session.archiveId === arg)) { deleteOpen(); break; }
      if (!confirm('이 학습기록을 보관함에서 지우시겠습니까?')) return;
      archiveChange(arg, false);
      library = library.filter((x) => x.id !== arg);
      persist();
      render();
      break;
    case 'delete-open':
      deleteOpen();
      break;
    case 'save':
      saveNow();
      break;
    case 'save-file':
      saveFile();
      break;
    case 'save-full':
      saveFullBackup();
      break;
    case 'backup-later':
      setBackupInfo({ snooze: Date.now() + 3 * DAY });
      render();
      break;
    case 'load-file':
      $('#fileInput').click();
      break;
    case 'server-backups':
      openServerBackups();
      break;
    case 'backup-get':
      downloadServerBackup(arg);
      break;
    case 'backup-restore':
      restoreServerBackup(arg);
      break;
    case 'share':
      createShare();
      break;
    case 'share-copy':
      copyShare(arg);
      break;
    case 'share-remove':
      removeShare(arg);
      break;
    case 'shares-close':
      $('#sharesDialog').close();
      break;
    case 'files-cleanup':
      filesCleanup($('[data-action="files-cleanup"]'));
      break;
    case 'backups-close':
      $('#backupsDialog').close();
      break;
    case 'new': // 새 학습지: 어떤 학습지로 시작할지 먼저 고름
      closeShelfIfNarrow();
      $('#newDialog').showModal();
      break;
    case 'new-close':
      $('#newDialog').close();
      break;
    case 'new-basic':
      $('#newDialog').close();
      startNewLesson(true);
      break;
    case 'free-new':
      $('#newDialog').close();
      startNewLesson(true, newFree);
      break;
    case 'new-today':
      startNewLesson(false);
      break;
    case 'keep-day':
      ui.dayBarSkip = today();
      persist();
      render();
      break;
    case 'close-review-new':
      closeReviewSession();
      startNewLesson(false);
      break;
    case 'settings':
      renderSettings();
      if (!$('#settingsDialog').open) $('#settingsDialog').showModal();
      loadAiStatus();
      loadSetShares();
      break;
    case 'set-close':
      $('#settingsDialog').close();
      break;
    case 'set-theme':
      settings.theme = arg;
      settingsChanged(true);
      break;
    case 'set-tone':
      if (arg) settings.tone = arg; else delete settings.tone;
      settingsChanged(true);
      break;
    case 'set-add':
      ownSettingList(arg).push(arg === 'ddays' ? { label: '', date: today() } : { zh: '', ko: '', src: '' });
      settingsChanged(true);
      { const rows = $('#settingsBody').querySelectorAll(`[data-set^="${arg}."]`); if (rows.length) rows[rows.length - (arg === 'ddays' ? 2 : 3)].focus(); }
      break;
    case 'set-del': {
      const [key, idx] = splitPath(arg);
      ownSettingList(key).splice(idx, 1);
      settingsChanged(true);
      break;
    }
    case 'app-refresh':
      refreshApp();
      break;
    case 'device-signout':
      deviceSignOut($('[data-action="device-signout"]'));
      break;
    case 'set-reset':
      if (!confirm('테마·디데이·대사를 기본값으로 되돌리시겠습니까?')) return;
      settings = {};
      settingsChanged(true);
      break;
    case 'vocab-new':
      $('#newDialog').close();
      closeShelfIfNarrow();
      enterVocab(newVocab(), null);
      setStatus('새 단어 학습지');
      break;
    case 'vocab-rows':
      state.words.push(...times(Number(arg) || 10, blank.word));
      persist();
      render();
      break;
    case 'vocab-tab':
      ui.vocabTab = arg;
      if (arg === 'card' && !deckValid()) buildDeck();
      persist();
      render();
      if (arg === 'input') focusVocabAdd();
      break;
    case 'collect-card': // 모아 복습 단어: 목록 / 카드
      ui.collectCard = !!arg;
      if (ui.collectCard && !deckValid()) buildDeck();
      persist();
      render();
      break;
    case 'card-flip':
      if (!ui.card) return;
      ui.card.flip = !ui.card.flip;
      render();
      break;
    case 'card-mark': {
      const c = ui.card;
      const w = c && cardWord(c.keys[c.pos]);
      if (!w) return;
      c.marks[c.keys[c.pos]] = arg;
      setKnown(w.hanzi, arg === 'yes');
      c.pos += 1;
      c.flip = false;
      persist();
      render();
      break;
    }
    case 'card-prev':
      if (!ui.card || ui.card.pos <= 0) return;
      ui.card.pos -= 1;
      ui.card.flip = false;
      render();
      break;
    case 'card-again':
      buildDeck(ui.card.keys.filter((k) => ui.card.marks[k] === 'no'));
      persist();
      render();
      break;
    case 'card-restart':
      buildDeck();
      persist();
      render();
      break;
    case 'card-all':
      buildDeck(deckSource().map((x) => x.w.hanzi.trim()));
      persist();
      render();
      break;
  }
}
// 보관함과 노트가 한 칸으로 쌓이는 좁은 화면(폰·태블릿)
const narrow = () => window.matchMedia('(max-width: 1100px)').matches;
// 작은 움직임 (style.css 끝 「작은 움직임」): 기기에서 '동작 줄이기'를 켜면 모두 건너뜀
const calmMotion = () => !window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
// 닫히는 효과(.fx-out)를 ms만큼 보여 준 뒤 done()으로 실제로 닫음
function playOut(el, done, ms) {
  if (!el || calmMotion()) { done(); return; }
  if (el.classList.contains('fx-out')) return; // 이미 닫히는 중
  el.classList.add('fx-out');
  setTimeout(() => { el.classList.remove('fx-out'); done(); }, ms);
}
// 보관함을 여닫으면 PC에서는 학습지 자리가 바뀜: 바뀐 자리로 툭 뛰지 않고 미끄러지듯 옮김
function shiftPaper(change) {
  const p = document.querySelector('.workspace > .paper');
  const before = p && !narrow() && !calmMotion() && p.animate ? p.getBoundingClientRect().left : null;
  change();
  if (before === null) return;
  const dx = before - p.getBoundingClientRect().left;
  if (Math.abs(dx) > 1) p.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .7, .3, 1)' });
}
const closeMenu = (m) => playOut(m, () => { m.open = false; }, 120);
function closeShelfIfNarrow() {
  if (narrow() && ui.shelfOpen) { ui.shelfOpen = false; renderShelf(); }
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-action]');
  // e.target === m: 휴대폰에서 메뉴 뒤 어두운 바깥을 누른 경우
  // 열린 메뉴의 버튼을 다시 누르면: 바로 접지 않고 닫히는 효과 뒤에 접음
  const sum = e.target.closest('.tb-more > summary');
  if (sum && sum.parentElement.open) { e.preventDefault(); closeMenu(sum.parentElement); return; }
  document.querySelectorAll('.tb-more[open]').forEach((m) => { if (!m.contains(e.target) || a || e.target === m) closeMenu(m); });
  if (a) {
    if (a.matches(SAY_BTN) && segHeld) { segHeld = false; return; } // 꾹 눌러 이미 다시 받는 중
    if (a.dataset.action === 'say' && e.shiftKey && sayAgain(a.dataset.arg)) return;
    if (a.matches(SAY_BTN) && e.shiftKey && sayLines(a)) { sayAgainLines(a); return; }
    handleAction(a.dataset.action, a.dataset.arg);
    return;
  }
  // 학습 모드: 가려진 칸을 누르면 그 칸만 잠깐 보기
  const h = e.target.closest('.hp, .hm, .hk');
  if (h && ui.mode === 'study') h.classList.toggle('peek');
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if ('pinyin' in el.dataset) {
    // 숫자 성조를 부호로 바꾸고 커서 위치 유지 (ni3 → nǐ)
    const before = el.value, after = numToTone(before);
    if (after !== before) {
      const np = Math.max(0, (el.selectionStart ?? after.length) - (before.length - after.length));
      el.value = after;
      el.setSelectionRange(np, np);
    }
  }
  if (el.dataset.set) {
    const path = el.dataset.set;
    if (path === 'color') {
      settings.theme = 'custom';
      settings.color = el.value;
      el.closest('.swatch')?.style.setProperty('--sw', readableAccent(el.value)); // 실제로 쓰이는 색
      document.querySelectorAll('#settingsBody .swatch').forEach((b) => b.classList.toggle('on', b.contains(el)));
    } else {
      ownSettingList(path.split('.')[0]);
      setPath(settings, path, el.value);
    }
    settingsChanged();
    return;
  }
  if (el.dataset.bind) {
    const path = el.dataset.bind;
    const v = el.type === 'checkbox' ? el.checked : el.value;
    const typed = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'date'].includes(el.type));
    if (typed) {
      // 되돌리기 단위: 칸을 옮기거나, 쓰기↔지우기가 바뀌거나, 띄어쓰기·문장부호를 치거나, 1초 넘게 멈추면 한 단계
      const kind = /^delete/.test(e.inputType || '') ? 'del' : 'ins';
      const now = Date.now();
      const brk = undoField !== el || kind !== undoKind || now - undoAt > 1000
        || (kind === 'ins' && /[\s,.;:!?，。、；：！？]/.test(e.data || ''));
      if (brk) { undoField = null; checkpoint(); undoField = el; }
      undoKind = kind; undoAt = now;
    }
    setPath(state, path, v);
    const km = path.match(/^(words|review)\.(\d+)\.known$/);
    if (km) setKnown(state[km[1]][Number(km[2])]?.hanzi, v);
    if (path.endsWith('.type')) setPath(state, path.replace(/\.type$/, '.answer'), ''); // 문제 유형 바꾸면 정답 초기화
    const mirror = el.nextElementSibling;
    if (mirror && mirror.classList.contains('print-text')) mirror.innerHTML = has(v) ? nl2br(v) : '';
    const wm = path.match(/^writing\.(\d+)\.mine$/);
    if (wm) {
      // 모범답안이 열려 있으면 비교 결과를 바로 갱신
      const i = Number(wm[1]);
      const w = state.writing[i];
      const card = el.closest('.wq');
      if (card) card.classList.toggle('has-diff', has(w.mine) && has(w.answer));
      const cnt = card?.querySelector('.hint-s');
      if (cnt) cnt.textContent = `현재 ${normZh(w.mine).length}자`;
      const chips = card?.querySelector('.hints');
      if (chips) chips.outerHTML = hintChips(w);
      const box = card?.querySelector('.answer-box');
      if (box) box.outerHTML = answerBox(w, i);
    }
    if ('rerender' in el.dataset) {
      persist();
      render();
    } else {
      scheduleSave();
    }
  } else if (el.dataset.ui) {
    ui[el.dataset.ui] = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.ui === 'shelfDateQuery' || el.dataset.ui === 'shelfTitleQuery') { ui.shelfPage = 0; renderShelf(); }
    else if ('rerender' in el.dataset) render();
    else applyUi();
    scheduleSave();
  }
});
// 글자 칸을 떠나면 그 칸에 친 내용이 되돌리기 한 단계가 됩니다
document.addEventListener('focusout', (e) => {
  if (undoField && e.target === undoField) { undoField = null; checkpoint(); }
});
// 중국어 칸: 입력기에서 단어를 확정할 때마다 한 단계 (한국어는 글자마다 확정되므로 제외)
// (사파리는 확정한 글자의 input이 compositionend 뒤에 올 때가 있어, 한 박자 뒤에 한 단계로 담습니다)
document.addEventListener('compositionend', (e) => {
  const t = e.target;
  if (t.lang !== 'zh-CN') return;
  setTimeout(() => { if (undoField === t) { undoField = null; checkpoint(); undoField = t; } }, 0);
});
// Ctrl+Z / ⌘Z 되돌리기 · Ctrl+Shift+Z / Ctrl+Y / ⌘⇧Z 다시 실행: 학습지 안 글자 칸에서도 단어 단위. 설정 창·검색 칸·단어 넣기 칸은 브라우저 기본 동작
document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const redo = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey && e.ctrlKey && !e.metaKey);
  if (!(k === 'z' || redo) || !(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
  const t = e.target;
  if (t.closest?.('dialog') || t.isContentEditable) return;
  const field = t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(t.type));
  if (field && !t.dataset.bind) return;
  e.preventDefault();
  const path = field ? t.dataset.bind : null;
  undo(redo);
  if (path) {
    // 같은 칸으로 돌아가 글자 끝에 커서
    const f = document.querySelector(`[data-bind="${CSS.escape(path)}"]`);
    if (f) { f.focus(); const n = f.value.length; try { f.setSelectionRange(n, n); } catch (x) {} }
  }
});
// 선택 체크 칸
document.addEventListener('change', (e) => {
  const i = e.target.dataset?.pick;
  if (i === undefined) return;
  e.target.checked ? pickSet.add(Number(i)) : pickSet.delete(Number(i));
  e.target.closest('tr')?.classList.toggle('picked', e.target.checked);
  const key = pickKey, bar = e.target.closest('.sec')?.querySelector('.pick-bar');
  if (key && bar) bar.outerHTML = pickBar(key);
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'vocabAdd') return;
  e.preventDefault();
  addVocabWord(e.target);
});
// Ctrl+S / ⌘S: 저장 버튼과 같음 (브라우저의 「페이지 저장」 대신)
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 's' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.isComposing) return;
  e.preventDefault();
  if (!document.querySelector('dialog[open]')) saveNow();
});
// 예문 받아쓰기: Ctrl+Enter 맞춰 보기 (맞춰 본 뒤에는 다음 문장)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing || !$('#exDialog')?.open || exr?.mode !== 'dict') return;
  e.preventDefault();
  const x = exList()[exr.pos];
  if (!x) return;
  if (exr.checked.has(x)) exAct('move', 1);
  else exAct('check');
});
// 예문: ←/→ 넘기기, Space 뜻 보기 · 휴대폰은 옆으로 밀어 넘기기
document.addEventListener('keydown', (e) => {
  if (!exr || !$('#exDialog')?.open || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches?.('input, textarea')) return;
  const k = { ArrowLeft: ['move', -1], ArrowRight: ['move', 1], ' ': ['open'] }[e.key];
  if (!k) return;
  e.preventDefault();
  exAct(...k);
});
let exSwipe = null;
document.addEventListener('touchstart', (e) => {
  exSwipe = exr && e.target.closest?.('#exBody') && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!exSwipe || !exr) return;
  const t = e.changedTouches[0], dx = t.clientX - exSwipe.x, dy = t.clientY - exSwipe.y;
  exSwipe = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) exAct('move', dx < 0 ? 1 : -1);
}, { passive: true });
// 툴바 드롭다운: Esc로 닫고 그 메뉴 버튼으로 돌아감 (바깥 누르기는 위 click에서 닫음)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = [...document.querySelectorAll('.tb-more[open]')];
  if (!open.length) return;
  e.preventDefault();
  open.forEach(closeMenu);
  open[0].querySelector('summary').focus();
});
// 카드로 외우기: Space 뒤집기 · ← 아직 · → 외웠음
document.addEventListener('keydown', (e) => {
  if (!cardOn() || !ui.card || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.closest('input, textarea, select, dialog') || document.querySelector('dialog[open]')) return;
  const act = { ' ': ['card-flip'], Enter: ['card-flip'], ArrowLeft: ['card-mark', 'no'], ArrowRight: ['card-mark', 'yes'] }[e.key];
  if (!act) return;
  if (ui.card.pos >= ui.card.keys.length && act[0] !== 'card-flip') return;
  if (e.target.closest('button') && (e.key === ' ' || e.key === 'Enter') && !e.target.closest('.vcard')) return; // 버튼 자체 누르기는 그대로
  e.preventDefault();
  handleAction(act[0], act[1]);
});
$('#fileInput').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) loadFile(f);
  e.target.value = '';
});
$('#quote').addEventListener('click', (e) => {
  if (e.target.closest('.say')) return;
  quoteIdx = (quoteIdx + 1) % Math.max(1, shownQuotes().length);
  renderQuote();
});
window.addEventListener('beforeunload', persist);
// 브라우저가 저장 공간이 부족할 때 이 사이트 기록을 지우지 않도록 요청 (지원하는 브라우저만)
if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then((p) => p || navigator.storage.persist()).catch(() => {});
// 홈 화면 앱: https(또는 localhost)에서만 등록됩니다
if (!SHARE && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // updateViaCache: 'none' → sw.js를 브라우저 캐시 없이 확인. 앱으로 돌아올 때마다 새 버전이 있는지 봄
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); }))
    .catch(() => {}));
}
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // 일부 브라우저는 음성 목록을 미리 불러와야 함

/* ========================= 시작 ========================= */
// 홈(index.html)의 버튼은 note.html#collect 처럼 열 화면을 주소 뒤에 붙여 보냅니다.
// 서버 확인이 끝난 뒤(접속 창이 떠 있으면 닫힌 뒤) 한 번만 실행하고, 주소에서는 지웁니다.
const START_ACTIONS = { new: ['new'], collect: ['collect'], shelf: ['toggle-shelf'], settings: ['settings'], backup: ['save-full'], study: ['mode', 'study'] };
function runStartAction() {
  const go = decodeURIComponent(location.hash.slice(1));
  if (!go) return;
  const key = $('#keyDialog');
  if (key && key.open) { key.addEventListener('close', () => setTimeout(runStartAction, 300), { once: true }); return; }
  history.replaceState(null, '', location.pathname + location.search);
  if (go === 'shelf' && ui.shelfOpen) return; // 이미 열려 있음
  const act = START_ACTIONS[go];
  if (act) handleAction(act[0], act[1]);
}
window.addEventListener('hashchange', runStartAction);
// 서버가 있는 사이트인데 이 기기에 답이 없으면, 확인이 끝나기 전에도 학습지를 가려 둡니다 (잠깐 보였다 사라지지 않게).
// 공용 PC(기억 안 함)에서 브라우저를 닫았다 다시 열었으면: 접속이 풀렸으므로 남은 기록부터 지웁니다.
if (!SHARE && tempDevice() && !cookieKey()) { wipeDevice(); deviceWiped = false; }
if (!SHARE) expireKey();
try { if (!SHARE && onHttp && localStorage.getItem(serverKey) === '1' && !accessKey()) document.body.classList.add('locked'); } catch (e) { /* 저장소 사용 불가 */ }
restore();
applyTheme();
renderDday();
renderQuote();
render();
setStatus(syncText);
if (SHARE) document.body.classList.add('share-mode');
else probeServer().then((ok) => {
  serverChecked = true;
  if (ok) {
    backend = 'php';
    web = true;
    document.body.classList.add('has-server');
    render(); // 서버에서만 보이는 것(듣기 파일)
    return unlock().then(startServerSync);
  }
  document.body.classList.remove('locked');
  if (adoptMarks()) applyMarks(state); // 서버 없이 쓰는 경우: 이 기기 기록으로 바로 정리
  render(); // 백업 알림
  document.body.classList.add('serverless');
  offlineText = '이 기기에 저장됨';
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') persist(); });
  if (!isReviewing()) setStatus(syncText = session.syncable ? offlineText : localText());
}).catch(() => {}).then(runStartAction);
let serverSyncStarted = false;
function startServerSync() {
  if (serverSyncStarted) { planSync(0); syncArchive(); return; }
  serverSyncStarted = true;
  loadAiStatus();
  syncLesson();
  syncSettings();
  syncMarks();
  syncArchive(ui.shelfOpen);
  window.addEventListener('online', () => { planSync(0); syncArchive(); syncMarks(); });
  window.addEventListener('offline', () => setStatus(syncText = offlineText));
  // 다른 기기에서 공부하고 돌아오면 최신 노트를 다시 받아 옵니다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      planSync(0);
      if (ui.shelfOpen || isVocab() || isArchiveEdit()) syncArchive();
      syncSettings();
      syncMarks();
      if (needDayBar() && !document.querySelector('.day-bar')) render();
    }
    else persist();
  });
}
