'use strict';
/* 我的中文本 — 학습지 앱 (note.html)
   불러오는 순서: config.js(기본값) → version.js(버전) → js/ 아래 파일을 note.html에 적힌 순서대로
   이 파일: 유틸 · 설정 · 학습지 데이터 · 상태 · 이 기기 저장 · 되돌리기 · 외움 상태
   파일끼리는 전역 이름을 같이 씁니다. 불러오는 동안 바로 실행되는 코드는 앞 파일의 이름만 씀 */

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

// 분:초 (타이머)
const mmss = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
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

/* ========================= 끼워 넣는 기능 =========================
   말하기·TSC처럼 비공개판에만 있는 파일(js/speak.js, js/tsc.js)이 불러올 때 여기에 자기를 등록합니다.
   본체는 이 자리만 보므로, 그 파일을 빼면(공개판) 그 기능만 통째로 없어집니다. */
const PLUG = {
  kinds: {}, // 학습지 종류(meta.kind) → { title, untitled(보관 이름), tag(보관함 색인), beta, noteLike, speaking, view() }
  parts: [], // 학습지 안의 추가 칸 → { key, normalize(d, out), hasContent(x) }
  start: {}, // 홈에서 넘어온 화면 이름(note.html#…) → [버튼 이름, arg]
  shelfAlias: {}, // 보관함 검색: 이 종류를 찾으면 같이 보일 종류
  ai: [], // AI 요청 종류 → aiJob과 같은 모양 (ai.js)
  gemSay: [], // Gemini 음성으로 읽는 ▶의 경로
  audioIds: [], // 학습지 안의 녹음 파일 id 목록 (lesson) → [id]
  leave: [], // 다른 학습지로 넘어갈 때 멈출 것
  modeChange: [], // 편집·학습 모드를 바꿀 때 멈출 것
  input: [], // 입력 칸이 바뀐 뒤 (path, value, el)
  newPick: [], // 새 학습지 창을 열 때
  sayBtns: {}, // ▶ 버튼 종류(data-action) → 꾹 눌러 다시 받을 줄 (arg) → [줄] · null이면 경로로 찾음
  ttsLines: [], // 학습지에서 AI 음성으로 읽는 줄 (경로로 찾지 못하는 것) (lesson) → [줄] · 서버 파일 정리가 남길 음성
};
const plugKind = (lesson) => PLUG.kinds[lesson?.meta?.kind];
const ACTIONS = {}; // 버튼 이름(data-action) → 처리 (arg). handleAction의 switch에 없는 버튼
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
const isNoteLike = (lesson) => isFreeLesson(lesson) || !!PLUG.kinds[lesson?.meta?.kind]?.noteLike; // 단어·메모만 접어 두는 학습지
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
  PLUG.parts.forEach((p) => p.normalize(d, out));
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
  return standardLessonHasContent(x) || PLUG.parts.some((p) => p.hasContent(x));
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
function recordAttempt(q, blankWrong = false) { // blankWrong: 모의시험 채점 (안 푼 문제도 오답)
  if (!has(q.answer) || (!has(q.mine) && !blankWrong)) return;
  const ok = has(q.mine) && q.mine === q.answer;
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
  flushOpenArchive();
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
    const owner = reviewSession;
    archiveTimer = setTimeout(() => { if (reviewSession === owner) flushOpenArchive(); }, 1500);
    return;
  }
  if (isReviewing()) return;
  if (session.source === 'archive' && session.archiveId) {
    // 보관함에서 연 기록은 고친 내용을 그 기록에 바로 반영 (서버 보관함으로 동기화)
    clearTimeout(archiveTimer);
    const owner = session, id = session.archiveId;
    archiveTimer = setTimeout(() => {
      if (session === owner && session.archiveId === id && flushOpenArchive()) { persist(); renderShelf(); }
    }, 3000);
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
// 기기 저장(localStorage) 실패는 한 번 알림 창으로 알림 (다시 저장되면 풀려서, 또 막히면 다시 알림)
let storeFailWarned = false;
function storeFailAlert(e) {
  if (storeFailWarned) return;
  storeFailWarned = true;
  const full = e?.name === 'QuotaExceededError' || e?.code === 22 || e?.code === 1014;
  alert(`이 기기에 저장하지 못했습니다.\n\n원인: ${full ? '브라우저 저장 공간이 가득 참 (보관 기록이 많음)' : `브라우저가 저장을 막음 (${e?.name || '오류'}${e?.message ? `: ${String(e.message).slice(0, 80)}` : ''})`}\n`
    + (web ? '서버에는 계속 저장되지만, 이 기기의 사본은 더 바뀌지 않습니다.' : '지금 적은 내용이 사라지지 않게 「출력·백업 → 전체 백업」을 받은 뒤, 보관함에서 오래된 기록을 지워 주세요.'));
}
function persist() {
  clearTimeout(saveTimer);
  if (deviceWiped) return false; // 접속 해제 직후: 지운 기록을 다시 쓰지 않음
  if (!undoField) checkpoint();
  if (SHARE) return false;
  try {
    trackLesson();
    const lesson = isReviewing() && draftState ? draftState : state;
    // 복습 중이면 복습 상태도 함께 저장해 새로고침 뒤에 그대로 이어 갑니다.
    const review = isReviewing() ? { session: reviewSession, lesson: state, draftUi } : null;
    const stored = library.map((x, i) => (!web || i < CACHE_LESSONS || archivePending.get(x.id) ? x : { id: x.id, title: x.title, date: x.date, savedAt: x.savedAt, ...(x.kind ? { kind: x.kind } : {}), ...(x.sents != null ? { sents: x.sents } : {}), ...(Array.isArray(x.hz) ? { hz: x.hz } : {}) }));
    localStorage.setItem(CONFIG.storageKey, JSON.stringify({ lesson, library: stored, archivePending: [...archivePending], archiveBase: [...archiveBase], archivePatches: [...archivePatches], ui, sync: { baseAt, dirty }, session, review, marks, marksPending: [...marksPending] }));
    setStatus(syncText);
    storeFailWarned = false;
    return true;
  } catch (e) {
    setStatus('기기에 저장하지 못했습니다 · 파일로 저장하십시오');
    storeFailAlert(e);
    return false;
  } finally {
    updateFooter();
  }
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
const validMarkKey = (k) => new TextEncoder().encode(k).length <= 1000; // api.php ?words와 같은 한도
const validMark = (m) => !!m && typeof m === 'object' && (m.k === 0 || m.k === 1) && typeof m.at === 'string' && m.at.length > 0 && m.at.length <= 64;
function isKnown(w) {
  return knownBy(marks, wordKey(w), w?.known); // 기준은 js/words.js
}
// 사본(known 칸)을 marks에 맞춥니다. 바뀐 칸 수를 돌려줌.
function applyMarks(L) {
  if (!L) return 0;
  let n = 0;
  for (const w of lessonWords(L)) {
    const m = marks[wordKey(w)];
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
// 외운 단어를 새로 적으면(직접 입력·빠른 추가·붙여넣기·AI 단어 넣기) 다시 공부하는 것으로 보고 외움을 풉니다.
// 지난 회차로 넘어옴·모아 복습·기록 열기·되돌리기·불러오기는 새로 적은 게 아니라 부르지 않습니다.
// 푼 단어 수를 돌려줌
function relearn(words) {
  let n = 0;
  for (const w of words) {
    const k = typeof w === 'string' ? w.trim() : wordKey(w);
    if (k && isKnown({ hanzi: k })) { setKnown(k, false); n++; }
  }
  return n;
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
    for (const w of lessonWords(x.L)) {
      const k = wordKey(w);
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
  marksBusy = true;
  try {
    if (!(await ensureAccess(false))) return;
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
    marksPulled = complete;
    if (first && complete && adoptMarks()) changed = true;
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
