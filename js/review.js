'use strict';
/* 예문 · 받아쓰기 · 모아 복습 · 모의시험 · 단어 학습지 · 보관 기록 열기 */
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
    for (const w of lessonWords(L)) {
      if (!has(w.hanzi) || !has(w.example)) continue;
      const k = dictKey(zhOnly(w.example));
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push({ w: { ...w }, from, _known0: isKnown(w) });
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
/* ========================= 모아 복습 =========================
   보관함 전체에서 아직 못 외운 단어와 오답 표시된 문제를 모아 한 화면에서 복습합니다.
   외움 체크·풀이 기록은 복습을 마칠 때 원래 기록에 반영합니다. */
const DRAFT_SRC = 'draft'; // 모아 복습에서 「지금 학습지」를 가리키는 출처 id
// 문제만 담을 빈 학습지 (모아 복습·모의시험)
function bareLesson() {
  const lesson = newLesson();
  lesson.words = [];
  lesson.listening = [];
  lesson.sentences = [];
  lesson.reading.questions = [];
  lesson.writing = [];
  return lesson;
}
// 보관함 전체 + 지금 학습지, 최근 기록부터 (모아 복습·모의시험 공통)
function poolEntries() {
  let pool = library.filter((x) => x.lesson);
  // 지금 학습지도 포함: 보관함에 같은 내용이 없으면(아직 보관 안 했거나, 보관한 뒤에 더 적었으면) 지금 내용을 씁니다.
  const draftIncluded = hasContent() && !(session.archiveId && session.archivedFp === fingerprint(state));
  if (draftIncluded) {
    if (session.archiveId) pool = pool.filter((x) => x.id !== session.archiveId); // 보관된 예전 내용 대신 지금 내용
    pool.push({ id: DRAFT_SRC, date: state.meta.date || today(), savedAt: new Date().toISOString(), lesson: state });
  }
  const entries = pool.sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) || b.savedAt.localeCompare(a.savedAt));
  return { entries, draftIncluded };
}
// 원래 기록을 가리키는(_src) 문제 사본: 빈 답으로 시작, 마칠 때 풀이 기록만 원래 기록에 반영 (writeBackCollected)
const srcQ = (q, id, path, date) => ({ ...q, mine: '', checked: false, _wrong0: q.wrong, _base: q.attempts.length, _src: [{ id, path }], _from: date });
const srcW = (w, id, path, date) => ({ ...w, mine: '', revealed: false, _grade0: w.grade, _src: [{ id, path }], _from: date });
function collectLesson() {
  const lesson = bareLesson();
  const words = new Map();
  const { entries, draftIncluded } = poolEntries();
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
      if (wrong(q)) lesson.listening.push(srcQ(q, e.id, `listening.${i}`, date));
    });
    passageBases(L).forEach((base, j) => {
      const P = passagesOf(L)[j];
      P.questions.forEach((q, i) => {
        if (wrong(q)) lesson.reading.questions.push({ ...srcQ(q, e.id, `${base}.questions.${i}`, date), _rtitle: P.title, _passage: P.passage });
      });
    });
    // 자가평가 ✕·△인 쓰기: 빈 칸으로 다시 써 보고, ○로 매기면 다음부터 빠짐
    L.writing.forEach((w, i) => {
      if (has(w.prompt) && (w.grade === 'x' || w.grade === 't')) lesson.writing.push(srcW(w, e.id, `writing.${i}`, date));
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
  flushOpenArchive(); // 복습 목록을 만들기 전에 원본 갱신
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
  [...state.listening, ...allReadingQs()].forEach((q) => {
    const added = q.attempts.slice(q._base || 0);
    if (!added.length && q.wrong === q._wrong0) return;
    const op = { q: q.question ?? q.q, added, lastResult: q.lastResult, wrong: q.wrong };
    for (const s of q._src || []) { addOp(s, op); toDraft(s, op); }
    q._base = q.attempts.length;
    q._wrong0 = q.wrong;
  });
  // 쓰기: 다시 매긴 자가평가만 원래 기록에 반영 (○면 다음 모아 복습에서 빠짐)
  state.writing.forEach((w) => {
    if (!w._src || !w.grade || w.grade === (w._grade0 || '')) return;
    const op = { prompt: w.prompt, grade: w.grade };
    for (const s of w._src || []) { addOp(s, op); toDraft(s, op); }
    w._grade0 = w.grade;
  });
  let n = 0;
  for (const [id, list] of ops) {
    const e = library.find((x) => x.id === id);
    if (!e) continue; // 원본이 지워졌으면 되살리지 않음
    if (!e.lesson) {
      archivePatches.set(id, [...(archivePatches.get(id) || []), ...list]);
      archiveChange(id, true);
    } else {
      upsertArchive(applyOps(cloneLesson(e.lesson), list), id, e.title, list);
    }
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

/* ========================= 모의시험 =========================
   보관함의 내 문제(정답이 있는 것)를 HSK 3.0 5급 순서(듣기 → 독해 → 쓰기)로 뽑아 시간을 재며 풉니다.
   모아 복습과 같은 방식: 원래 기록을 가리키는 사본으로 풀고, 채점 결과(회독·오답·자가평가)만 원래 기록에 반영. */
// HSK 3.0 5급 (汉考国际 「新版HSK考试结构与样题示例」 2025.12): 듣기 1부 대화 19 · 2부 단문 16, 독해 1부 빈칸 10 · 2부 배열 10 · 3부 장문 15, 쓰기 그림 100자 1 · 주제 200자 1
const MOCK_SUB = { listen: [['talk', 19], ['mono', 16]], read: [['blank', 10], ['order', 10], ['long', 15]] };
const MOCK_SUB_NAME = { talk: '대화', mono: '단문', blank: '빈칸', order: '배열', long: '장문' };
const MOCK_MIN = { read: 1, write: 20 }; // 문항당 분: 독해 35문항 35분, 쓰기 2문항 40분. 듣기는 음성 길이대로라 잰 시간만
const MOCK_PARTS = { listen: '듣기', read: '독해', write: '쓰기' };
const isMock = () => isCollecting() && !!reviewSession.mock;
const mockTesting = () => isMock() && reviewSession.mock.step >= 0 && reviewSession.mock.step < reviewSession.mock.steps.length;
// 아직 덜 푼 것부터 (같으면 무작위)
const fewestFirst = (list, tries) => shuffled(list).sort((a, b) => tries(a) - tries(b));
const qKey = (q) => [q.question ?? q.q, q.script, q.audio?.id, ...q.options].join('|');
// 듣기 부: 男/女 표시가 있으면 대화(1부), 없으면 단문(2부). 대본 없이 mp3만 있는 문제는 대화 쪽으로
const listenSub = (q) => (has(q.script) && !/[男女][一二12]?\s*[:：]/.test(q.script) ? 'mono' : 'talk');
// 독해 부: 빈칸(밑줄·빈 괄호) / 배열(①②③… 또는 A~E 단락이 셋 이상) / 그 밖은 장문
const readSub = (P) => (/_{2,}|（\s*）|\(\s*\)/.test(P.passage) ? 'blank'
  : (P.passage.match(/[①②③④⑤]/g) || []).length >= 3 || (P.passage.match(/^\s*[A-E][\s.．、]/gm) || []).length >= 3 ? 'order' : 'long');
// 부마다 정해진 문항 수까지, 덜 푼 묶음부터 (묶음 = 한 대본·지문의 문제들, 쪼개지 않음). 부 순서대로 이어 붙임
function fillSubs(units, subs) {
  const out = [];
  for (const [sub, max] of subs) {
    let n = 0;
    for (const u of fewestFirst(units.filter((x) => x.sub === sub), (x) => x.tries)) {
      if (n + u.qs.length > max) continue;
      out.push(u);
      n += u.qs.length;
    }
  }
  return out;
}
const unitTries = (qs) => qs.reduce((n, q) => n + q.attempts.length, 0) / qs.length;
function mockLesson() {
  const lesson = bareLesson();
  const listen = [], passages = [], w100 = [], w200 = [], seen = new Set();
  const once = (k) => !seen.has(k) && !!seen.add(k);
  for (const e of poolEntries().entries) {
    const L = normalize(e.lesson);
    const date = L.meta.date || e.date || '';
    const byScript = new Map(); // 같은 대본(또는 mp3)의 문제는 한 묶음
    L.listening.forEach((q, i) => {
      const audible = has(q.script) || (audioOn() && q.audio?.id);
      if (!has(q.answer) || !audible || !once(qKey(q))) return;
      const k = has(q.script) ? q.script : q.audio.id;
      if (!byScript.has(k)) byScript.set(k, []);
      byScript.get(k).push(srcQ(q, e.id, `listening.${i}`, date));
    });
    for (const qs of byScript.values()) listen.push({ sub: listenSub(qs[0]), qs, tries: unitTries(qs) });
    passageBases(L).forEach((base, j) => {
      const P = passagesOf(L)[j];
      const qs = P.questions.map((q, i) => (has(q.q) && has(q.answer) && once(JSON.stringify(['read', P.passage, q.q, q.type, q.options])) ? srcQ(q, e.id, `${base}.questions.${i}`, date) : null)).filter(Boolean);
      if (qs.length) passages.push({ sub: readSub(P), qs, tries: unitTries(qs), P: { title: P.title, passage: P.passage, translation: P.translation, questions: qs } });
    });
    L.writing.forEach((w, i) => {
      if (has(w.prompt) && once(w.prompt)) (w.kind === 'essay200' ? w200 : w100).push(srcW(w, e.id, `writing.${i}`, date));
    });
  }
  lesson.listening = fillSubs(listen, MOCK_SUB.listen).flatMap((u) => u.qs);
  const reads = fillSubs(passages, MOCK_SUB.read).map((u) => u.P);
  if (reads.length) { lesson.reading = reads[0]; lesson.readingMore = reads.slice(1); }
  lesson.writing = [w100, w200].map((list) => fewestFirst(list, (w) => (w.grade ? 1 : 0))[0]).filter(Boolean);
  lesson.meta.title = '모의시험';
  return lesson;
}
// 지금 시험지의 부별 문항 수 { talk, mono, blank, order, long }
function mockSubCount(L = state) {
  const n = { talk: 0, mono: 0, blank: 0, order: 0, long: 0 };
  L.listening.forEach((q) => { n[listenSub(q)]++; });
  passagesOf(L).forEach((P) => { n[readSub(P)] += P.questions.filter((q) => has(q.q)).length; });
  return n;
}
const mockCount = (L = state) => ({ listen: L.listening.length, read: allReadingQs(L).length, write: L.writing.filter((w) => has(w.prompt)).length });
const mockUnanswered = (part) => ({ listen: state.listening, read: allReadingQs(), write: state.writing.filter((w) => has(w.prompt)) }[part] || []).filter((q) => !has(q.mine)).length;
const mockLimit = (part, n) => (MOCK_MIN[part] ? MOCK_MIN[part] * n * 60 : 0); // 초, 0 = 제한 없음
async function startMock() {
  if (isReviewing()) closeReviewSession();
  flushOpenArchive();
  if (!library.length && !hasContent()) { alert('보관함에 기록이 없습니다.'); return; }
  if (!(await loadEverything())) return;
  const lesson = mockLesson();
  const n = mockCount(lesson);
  const steps = Object.keys(MOCK_PARTS).filter((k) => n[k]);
  if (!steps.length && !aiOn()) {
    alert('풀 문제가 없습니다.\n\n정답을 적어 둔 듣기·독해 문제나 쓰기 문제가 있어야 모의시험에 들어갑니다.');
    return;
  }
  stashDraft();
  reviewSession = { id: 'collect', collect: true, mock: { step: -1, steps, at: 0, used: {} }, title: '모의시험', date: today() };
  state = normalize(lesson);
  reviewSession.savedFp = fingerprint(state);
  observed = JSON.stringify(state);
  session = { source: 'review', label: '모의시험', syncable: false };
  ui.mode = 'study';
  syncText = '모의시험 중';
  persist();
  render();
  window.scrollTo({ top: 0 });
}
// 다음 영역으로 (마지막이면 채점). 지난 영역에 쓴 시간을 기록
function mockNext(auto = false) {
  const m = reviewSession.mock;
  const part = m.steps[m.step];
  if (part) m.used[part] = Math.round((Date.now() - m.at) / 1000);
  m.step++;
  m.at = Date.now();
  if (m.step >= m.steps.length) mockGrade();
  persist();
  render();
  window.scrollTo({ top: 0 });
  if (auto) setTimeout(() => alert(`${MOCK_PARTS[part]} 시간이 끝났습니다.`), 0);
}
function mockGrade() {
  for (const q of [...state.listening, ...allReadingQs()]) { q.checked = true; recordAttempt(q, true); }
  state.writing.forEach((w) => { w.revealed = false; });
  saveReviewResult(true); // 회독·오답 기록은 바로 원래 기록에 (쓰기 자가평가는 마칠 때)
  syncText = '모의시험 결과';
}
function mockClockText() {
  const m = reviewSession.mock, part = m.steps[m.step];
  const used = Math.round((Date.now() - m.at) / 1000);
  const limit = mockLimit(part, mockCount()[part]);
  return { text: limit ? `남은 시간 ${mmss(Math.max(0, limit - used))}` : `${mmss(used)} 지남`, over: !!limit && used >= limit };
}
let mockTimer = 0;
function mockTick() {
  clearInterval(mockTimer);
  if (!mockTesting()) return;
  const paint = () => {
    if (!mockTesting()) { clearInterval(mockTimer); return; }
    const c = mockClockText();
    const el = $('#mockClock');
    if (el) el.textContent = c.text;
    if (c.over) mockNext(true);
  };
  paint();
  mockTimer = setInterval(paint, 1000);
}
// AI 새 문제: 한 번에 몇 개씩 만들어 오늘 AI 문제 학습지에 넣고 다시 뽑음 (새 문제는 안 푼 문제라 먼저 뽑힘)
const MOCK_AI = { listen: 5, read: 2 }; // 한 번에: 듣기 5문항, 독해 지문 2개(3문항씩), 쓰기는 100자·200자 하나씩
// 만들 것 목록: 부마다 모자란 수가 큰 쪽부터 (다 찼으면 정해진 비율대로 다음 회차 몫)
function mockAiPlan(part) {
  if (part === 'write') return [['write100'], ['write200']];
  const sn = mockSubCount(), per = part === 'read' ? 3 : 1;
  return Array.from({ length: MOCK_AI[part] }, () => {
    const [sub] = MOCK_SUB[part].map(([x, max]) => [x, (Math.floor((max - sn[x]) / per) * per) / max]).sort((a, b) => b[1] - a[1])[0];
    sn[sub] += per;
    return [part, sub];
  });
}
let mockAi = null; // { part, done, total }
async function mockAiMake(part) {
  if (mockAi || !MOCK_PARTS[part] || !(await ensureAccess(true))) return;
  const list = mockAiPlan(part), items = [];
  mockAi = { part, done: 0, total: list.length };
  render();
  try {
    for (const [p, sub] of list) {
      items.push(await genMake(p, 'auto', null, sub));
      mockAi.done++;
      render();
    }
  } catch (err) {
    if (err.status === 401) authLost();
    alert(`${items.length ? `${items.length}개만 만들었습니다.` : '문제를 만들지 못했습니다.'}\n\n${aiErrorText(err)}`);
  }
  try {
    if (items.length) await intoAiLesson((L) => items.forEach((it) => genInsert(L, it)));
  } finally {
    mockAi = null;
    if (isMock() && reviewSession.mock.step < 0) mockRedraw(); else render();
  }
}
function mockRedraw() {
  state = normalize(mockLesson());
  reviewSession.mock.steps = Object.keys(MOCK_PARTS).filter((k) => mockCount()[k]);
  reviewSession.savedFp = fingerprint(state);
  persist();
  render();
}
function mockBar() {
  const m = reviewSession.mock, n = mockCount();
  const steps = m.steps.map((k, i) => `<span class="mock-step${i === m.step ? ' on' : i < m.step ? ' done' : ''}">${MOCK_PARTS[k]} ${n[k]}</span>`).join('');
  const last = m.step === m.steps.length - 1;
  const tools = m.step < 0
    ? '<button class="mini" data-action="mock-redraw">다시 뽑기</button><button class="mini" data-action="close-review-session">닫기</button>'
    : mockTesting()
    ? `<span class="mock-clock" id="mockClock">${esc(mockClockText().text)}</span><button class="mini" data-action="mock-next">${last ? '제출' : '다음 영역'}</button><button class="mini ghost" data-action="close-review-session">그만두기</button>`
    : '<button class="mini" data-action="close-review-session">마치고 돌아가기</button>';
  return `<div class="review-bar mock-bar no-print"><div class="mock-steps"><strong>모의시험</strong>${steps}</div><div class="review-tools">${tools}</div></div>`;
}
function mockView() {
  const m = reviewSession.mock, n = mockCount();
  const parts = { listen: studyListening, read: studyReading, write: studyWriting };
  if (m.step < 0) {
    const fill = (k) => (!aiOn() ? '' : ` <button class="mini ai-btn" data-action="mock-ai" data-arg="${k}"${mockAi ? ' disabled' : ''}>${mockAi?.part === k ? `만드는 중 ${mockAi.done}/${mockAi.total}` : 'AI 새 문제'}</button>`);
    const sn = mockSubCount();
    const subs = (k) => (MOCK_SUB[k] ? ` <small>${MOCK_SUB[k].map(([x, max]) => `${MOCK_SUB_NAME[x]} ${sn[x]}/${max}`).join(' · ')}</small>` : '');
    const line = (k) => (n[k] || aiOn() ? `<li><b>${MOCK_PARTS[k]}</b> ${n[k]}문항${mockLimit(k, n[k]) ? ` · ${mockLimit(k, n[k]) / 60}분` : ''}${fill(k)}${subs(k)}</li>` : '');
    return `<section class="sec mock-ready">
      <ul class="mock-list">${Object.keys(MOCK_PARTS).map(line).join('')}</ul>
      <button class="pa-btn" data-action="mock-next"${m.steps.length ? '' : ' disabled'}>시작</button>
    </section>`;
  }
  if (mockTesting()) return parts[m.steps[m.step]]();
  const score = (qs) => { const ok = qs.filter((q) => q.mine === q.answer).length; return `${ok} / ${qs.length} · ${Math.round((ok / qs.length) * 100)}점`; };
  const rows = m.steps.map((k) => `<li><b>${MOCK_PARTS[k]}</b> ${k === 'listen' ? score(state.listening) : k === 'read' ? score(allReadingQs()) : `${n.write}문항`}${m.used[k] != null ? ` <small>${mmss(m.used[k])}</small>` : ''}</li>`).join('');
  return `<section class="sec mock-ready"><ul class="mock-list">${rows}</ul></section>`
    + m.steps.map((k) => parts[k]()).join('');
}

/* ========================= 단어 학습지 =========================
   문제집에서 만난 단어를 빠르게 모아 두고 목록·카드로 외우는 화면.
   보관함에 kind: 'vocab' 기록으로 저장되고, 모아 복습에도 들어갑니다. */
function flushOpenArchive() {
  clearTimeout(archiveTimer);
  if (isVocab()) return reviewSession.savedFp !== fingerprint(state) && saveReviewResult(true);
  return isArchiveEdit() && session.archivedFp !== fingerprint(state) && saveToLibrary(true, true);
}
function enterVocab(lesson, id, savedAt = '') {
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
  relearn([word]);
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
      <div class="vc-tools">${again.length ? `<button class="mini on" data-action="card-again">아직인 ${again.length}개만 다시</button>` : ''}<button class="mini" data-action="card-restart">못 외운 단어로 새로 섞기</button><button class="mini" data-action="card-all">전체 다시</button></div>`);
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
    `${lead}<div class="word-tools no-print">${dirSeg}<button class="mini" data-action="card-restart">새로 섞기</button></div>
    <div class="vc-progress"><span style="width:${pct}%"></span></div>
    <div class="vcard${c.flip ? ' flipped' : ''}${isKnown(w) ? ' was-known' : ''}" data-action="card-flip" role="button" tabindex="0" aria-label="카드 뒤집기">
      <span class="vc-no">${c.pos + 1} / ${c.keys.length}${isKnown(w) ? ' · 외운 단어' : ''}</span>
      ${front}${sayBtn(`words.${i}.hanzi`)}
      ${c.flip ? back : ''}
    </div>
    <div class="vc-tools">
      <button class="mini" data-action="card-prev"${c.pos ? '' : ' disabled'}>이전</button>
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
  let item = await fetchEntry(id);
  if (!item) return;
  if (isVocabLesson(item.lesson)) return openVocab(id);
  if (isArchiveEdit()) {
    flushOpenArchive();
    item = library.find((entry) => entry.id === id && entry.lesson) || item;
  } else if (hasContent() && session.archivedFp !== fingerprint(state)) saveToLibrary(true);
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
function startNewLesson(ask = true, make = null, discardCurrent = false) {
  if (isReviewing()) {
    if (ask && !isVocab() && !confirm('복습을 마치고 새 학습지를 시작하시겠습니까?\n\n복습 결과는 원래 기록에 저장됩니다.')) return;
    closeReviewSession(); // 복습 결과는 마칠 때 자동 저장
    ask = false;
  }
  const carry = make ? [] : carryWords();
  const keep = !discardCurrent && (isArchiveEdit() || hasContent()) && session.archivedFp !== fingerprint(state);
  const msg = '새 학습지를 시작하시겠습니까?' + (keep ? '\n\n지금 학습지는 보관함에 자동으로 보관됩니다.' : '') + (carry.length ? `\n못 외운 단어 ${carry.length}개는 「지난 회차 단어」로 이어집니다.` : '');
  if (ask && hasContent() && !confirm(msg)) return;
  clearTimeout(archiveTimer);
  if (keep) {
    if (isArchiveEdit()) flushOpenArchive();
    else saveToLibrary(true);
  }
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
  const id = isReviewing() ? reviewSession.id : session.archiveId || (session.syncable ? sameLessonId(state) : '');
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
  const reviewing = isReviewing();
  const slot = !reviewing && session.syncable;
  if (reviewing) {
    reviewSession.savedFp = fingerprint(state); // 닫을 때 다시 보관하지 않게
    closeReviewSession(); // 단어 학습지 밑에 있던 학습지로 돌아온 뒤 새 학습지로 (그 학습지는 보관됨)
  }
  startNewLesson(false, newLesson, !reviewing);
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

/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'examples': () => {
    openExamples();
  },
  'ex-open': () => {
    exAct('open');
  },
  'ex-mode': (arg) => {
    exAct('mode', arg);
  },
  'ex-check': () => {
    exAct('check');
  },
  'ex-slow': () => {
    exAct('slow');
  },
  'ex-scope': (arg) => {
    exAct('scope', arg);
  },
  'ex-prev': () => {
    exAct('move', -1);
  },
  'ex-next': () => {
    exAct('move', 1);
  },
  'ex-shuffle': () => {
    exAct('shuffle');
  },
  'ex-known': () => {
    exAct('known', !!$('#exBody input[data-action="ex-known"]')?.checked);
  },
  'ex-close': () => {
    $('#exDialog').close();
  },
  'load-archive': (arg) => {
    closeShelfIfNarrow();
    openArchive(arg, 'edit');
  },
  'collect': (arg) => {
    closeShelfIfNarrow();
    startCollect(arg);
  },
  'mock': () => {
    closeShelfIfNarrow();
    startMock();
  },
  'mock-redraw': () => {
    mockRedraw();
  },
  'mock-ai': (arg) => {
    mockAiMake(arg);
  },
  'mock-next': () => {
    const m = reviewSession.mock;
    const left = m.step >= 0 ? mockUnanswered(m.steps[m.step]) : 0;
    if (left && !confirm(`안 푼 문제가 ${left}개 있습니다. ${m.step === m.steps.length - 1 ? '제출할' : '다음 영역으로 넘어갈'}까요?`)) return;
    mockNext();
  },
  'collect-view': (arg) => {
    ui.collectView = arg;
    ui.wordOrder = null;
    syncText = arg === 'wrong' ? '오답 복습 중' : '모아 복습 중';
    persist();
    render();
    window.scrollTo({ top: 0 });
  },
  'close-review-session': () => {
    if (mockTesting() && !confirm('모의시험을 그만둘까요?\n푼 답은 기록되지 않습니다.')) return;
    closeReviewSession();
  },
  'delete-archive': (arg) => {
    if ((isVocab() && reviewSession.id === arg) || (isArchiveEdit() && session.archiveId === arg)) { deleteOpen(); return; }
    if (!confirm('이 학습기록을 보관함에서 지우시겠습니까?')) return;
    archiveChange(arg, false);
    library = library.filter((x) => x.id !== arg);
    persist();
    render();
  },
  'delete-open': () => {
    deleteOpen();
  },
  'new': () => { // 새 학습지: 어떤 학습지로 시작할지 먼저 고름
    closeShelfIfNarrow();
    PLUG.newPick.forEach((f) => f());
    $('#newDialog').showModal();
  },
  'new-close': () => {
    $('#newDialog').close();
  },
  'new-basic': () => {
    $('#newDialog').close();
    startNewLesson(true);
  },
  'free-new': () => {
    $('#newDialog').close();
    startNewLesson(true, newFree);
  },
  'new-today': () => {
    startNewLesson(false);
  },
  'keep-day': () => {
    ui.dayBarSkip = today();
    persist();
    render();
  },
  'close-review-new': () => {
    closeReviewSession();
    startNewLesson(false);
  },
  'vocab-new': () => {
    $('#newDialog').close();
    closeShelfIfNarrow();
    enterVocab(newVocab(), null);
    setStatus('새 단어 학습지');
  },
  'vocab-rows': (arg) => {
    state.words.push(...times(Number(arg) || 10, blank.word));
    persist();
    render();
  },
  'vocab-tab': (arg) => {
    ui.vocabTab = arg;
    if (arg === 'card' && !deckValid()) buildDeck();
    persist();
    render();
    if (arg === 'input') focusVocabAdd();
  },
  'collect-card': (arg) => { // 모아 복습 단어: 목록 / 카드
    ui.collectCard = !!arg;
    if (ui.collectCard && !deckValid()) buildDeck();
    persist();
    render();
  },
  'card-flip': () => {
    if (!ui.card) return;
    ui.card.flip = !ui.card.flip;
    render();
  },
  'card-mark': (arg) => {
    const c = ui.card;
    const w = c && cardWord(c.keys[c.pos]);
    if (!w) return;
    c.marks[c.keys[c.pos]] = arg;
    setKnown(w.hanzi, arg === 'yes');
    c.pos += 1;
    c.flip = false;
    persist();
    render();
  },
  'card-prev': () => {
    if (!ui.card || ui.card.pos <= 0) return;
    ui.card.pos -= 1;
    ui.card.flip = false;
    render();
  },
  'card-again': () => {
    buildDeck(ui.card.keys.filter((k) => ui.card.marks[k] === 'no'));
    persist();
    render();
  },
  'card-restart': () => {
    buildDeck();
    persist();
    render();
  },
  'card-all': () => {
    buildDeck(deckSource().map((x) => x.w.hanzi.trim()));
    persist();
    render();
  },
});
