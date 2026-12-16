'use strict';
/* 화면 그리기 (알림 띠 · 제목 · 보관함 · 바로 가기 줄) · 일괄 붙여넣기 · 인쇄 */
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
  if (isMock()) return mockBar();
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
    <div class="session-stats">${isNoteLike(state) ? `<span class="chip">외우는 중 ${p.unknown}</span>` : `<span class="chip">지난 회차 남음 ${p.review}</span><span class="chip">외우는 중 ${p.unknown}</span><span class="chip">오답 ${p.wrong}</span><span class="chip">새 학습지로 넘어가요 ${p.carry}</span>`}</div>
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
      <label class="grow">${isNoteLike(state) ? '제목' : '주제'} <input class="f" data-bind="meta.title" value="${esc(state.meta.title)}" placeholder="${isNoteLike(state) ? '제목' : '주제'}"></label>
    </div>`;
  } else {
    el.innerHTML = `<div class="meta-view">
      <span class="meta-date">${esc((state.meta.date || '').replace(/-/g, '.'))}</span>
      <span class="meta-title">${has(state.meta.title) ? esc(state.meta.title) : isVocabLesson(state) ? '단어 학습지' : isFreeLesson(state) ? '프리노트' : plugKind(state)?.title || '제목 없음'}${plugKind(state)?.beta ? ' <em class="beta">Beta</em>' : ''}</span>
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
function updateFooter() {
  $('#footText').textContent = `我的中文本 · ${(state.meta.date || '').replace(/-/g, '.')}${has(state.meta.title) ? ' · ' + state.meta.title : ''}`;
}
const SHELF_PER_PAGE = 5;
// 보관함 색인: 기록 종류 → 이름. 주제 검색에 이 이름을 치면 그 종류만 보임
const shelfTags = () => ({ vocab: '단어', free: '노트', ...Object.fromEntries(Object.entries(PLUG.kinds).map(([k, v]) => [k, v.tag])), ai: 'AI' });
const entryTag = (e) => entryIsVocab(e) ? 'vocab' : shelfTags()[e.kind] ? e.kind : e.lesson?.meta?.ai ? 'ai' : '';
function shelfQuery(text) {
  const tags = new Set(), words = [], names = shelfTags();
  String(text || '').trim().toLowerCase().split(/\s+/).filter(Boolean).forEach((w) => {
    const k = Object.keys(names).find((x) => names[x].toLowerCase() === w);
    if (k) tags.add(k); else words.push(w);
    (PLUG.shelfAlias[k] || []).forEach((x) => tags.add(x)); // 예: 「말하기」는 HSK 말하기·TSC 둘 다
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
        <button type="button" class="shelf-open" data-action="load-archive" data-arg="${item.id}"><span class="shelf-meta"><strong>${tag ? `<em class="kind-tag t-${tag}">${shelfTags()[tag]}</em>` : ''}${dupN > 1 ? `<em class="kind-tag dup-tag" title="같은 학습지로 보이는 기록이 ${dupN}개 있습니다. 내용을 확인하고 필요 없는 것을 삭제하십시오.">중복 ${dupN}</em>` : ''}${esc(item.title || '제목 없음')}</strong><span>${esc((item.date || '').replace(/-/g, '.'))}</span></span></button>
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
  if (pickRef !== state) { pickKey = null; pickSet = new Set(); freeSel = new Set(); pickRef = state; PLUG.leave.forEach((f) => f()); } // 다른 학습지를 열면 선택 끝 (말하기 타이머 등도 멈춤)
  applyUi();
  renderMeta();
  const html = isVocab()
    ? vocabView()
    : isMock()
    ? mockView()
    : isCollecting()
    ? collectView()
    : isFreeLesson(state)
    ? freeView()
    : plugKind(state)
    ? plugKind(state).view()
    : ui.mode === 'edit'
      ? editWords() + editReview() + editListening() + editSentences() + editReading() + editWriting() + memoSection()
      : state.meta.ai
      ? (state.words.some((w) => !isBlankWord(w)) ? studyWords() : '') + (state.review.length ? studyReview() : '') + studyListening()
        + (state.sentences.some((x) => has(x.zh)) ? studySentences() : '') + studyReading() + studyWriting() + memoSection()
      : studyWords() + studyReview() + studyListening() + studySentences() + studyReading() + studyWriting() + memoSection();
  if (SHARE) { $('#app').innerHTML = html; updateFooter(); return; }
  $('#app').innerHTML = renderBackupBar() + renderDayBar() + (isReviewing() ? '' : renderSessionBar()) + renderReviewBar() + jumpNav(html) + html; // 복습 중엔 복습 막대 하나만
  watchJump();
  document.body.classList.toggle('mock-test', mockTesting()); // 시험 중엔 정답·풀이·AI 도구를 가림
  mockTick();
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
  if (isVocab() || isNoteLike(state)) return '';
  const got = JUMP.filter(([id]) => html.includes(`id="${id}"`));
  if (got.length < 3) return '';
  return `<nav class="jump no-print" aria-label="바로 가기">${got.map(([id, t]) => `<a href="#${id}" data-jump="${id}">${t}</a>`).join('')}</nav>`;
}
let jumpMark = null;
function watchJump() {
  const nav = document.querySelector('.jump');
  jumpMark = null;
  const tb = document.querySelector('.toolbar');
  const top = tb && getComputedStyle(tb).position === 'sticky' ? tb.offsetHeight : 0;
  document.documentElement.style.setProperty('--tbh', top + 'px'); // 바로 가기 줄·모의시험 막대가 도구 막대 밑에 붙는 위치
  if (!nav) return;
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
// 표 머리줄의 칸 이름 (붙여넣기 종류마다 그 종류의 칸만 봄)
const BULK_LABELS = {
  hanzi: /^(한자|汉字|단어|单词|生词|词语|중국어)$/,
  pinyin: /^(병음|拼音|pinyin)$/i,
  pos: /^(품사|词性)$/,
  meaning: /^(뜻|의미|해석|意思|释义)$/,
  example: /^(예문|例句)$/,
  zh: /^(중국어|원문|문장|原文|句子|中文)$/,
  ko: /^(해석|번역|뜻|翻译)$/,
  point: /^(포인트|요점|설명|메모|语法)$/,
  q: /^(문제|题目|问题)$/,
  a: /^A$/i, b: /^B$/i, c: /^C$/i, d: /^D$/i,
  answer: /^(정답|答案)$/,
  explain: /^(해설|설명|解析)$/,
};
const BULK_NO = /^(#|no\.?|번호|序号)$/i;
// 첫 줄의 칸이 모두 칸 이름이면 머리줄: 칸마다 넣을 곳(번호 칸·빈 칸은 null)을 돌려줌. 머리줄이 아니면 null
function bulkColumns(cfg, cells) {
  const cols = cells.map((c, i) => (!has(c) || (i === 0 && BULK_NO.test(c)) ? null : cfg.fields.find((f) => BULK_LABELS[f]?.test(c)) || ''));
  return cols.some(Boolean) && !cols.includes('') ? cols : null;
}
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
  const lines = text
    .split(/\r?\n/)
    .map((l) => (l.includes('\t') ? l.split('\t') : l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|')).map((c) => c.trim()))
    .filter((cells) => cells.some(has) && !cells.every((c) => /^:?-{2,}:?$/.test(c))); // 빈 줄·마크다운 표 구분선 제거
  // 머리줄이 있으면 그 칸 이름대로 넣고, 없으면 정해진 칸 순서대로
  const cols = lines.length ? bulkColumns(cfg, lines[0]) : null;
  const rows = (cols ? lines.slice(1) : lines).map((cells) => {
    const o = Object.assign(cfg.make(), Object.fromEntries(cfg.fields.map((f) => [f, ''])));
    if (cols) cols.forEach((f, i) => { if (f) o[f] = cells[i] || ''; });
    else {
      // 맨 앞 번호 칸 제거 (칸이 남거나, 단어·문장인데 둘째 칸이 한자일 때)
      if (/^\d+[.)]?$/.test(cells[0]) && (cells.length > cfg.fields.length || (!cfg.path && /\p{Script=Han}/u.test(cells[1] || '')))) cells.shift();
      // 단어: 예전 순서(뜻 | 품사)로 붙여 넣어도 품사 칸을 알아보고 맞춰 넣습니다.
      if (key === 'words' && !POS_LIKE.test(cells[2] || '') && POS_LIKE.test(cells[3] || '')) [cells[2], cells[3]] = [cells[3] || '', cells[2] || ''];
      cfg.fields.forEach((f, i) => (o[f] = cells[i] || ''));
    }
    if (!cfg.fields.some((f) => has(o[f]))) return null; // 번호만 있는 줄 등
    if ('pinyin' in o) o.pinyin = numToTone(o.pinyin);
    return cfg.done ? cfg.done(o) : o;
  }).filter(Boolean);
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
    relearn(fresh);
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
  if (key === 'words') { ui.wordOrder = null; relearn(how === 0 ? add : rows); }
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
let printSnapshot = null;
function doPrint() {
  window.print();
}
// 인쇄할 때는 가리기를 풀고, 단어는 원래 순서·중→한 방향으로 (Ctrl+P로 인쇄해도 동일)
function preparePrint() {
  if (printing) return;
  printSnapshot = { title: document.title, mode: ui.mode };
  printing = true;
  ui.mode = 'study';
  document.body.classList.toggle('print-exam', ui.printMode === 'exam');
  document.title = fileBase() + (ui.printMode === 'exam' ? '_시험지' : '');
  render();
}
window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', () => {
  if (!printSnapshot) return;
  printing = false;
  document.body.classList.remove('print-exam');
  document.title = printSnapshot.title;
  ui.mode = printSnapshot.mode;
  printSnapshot = null;
  render();
});

/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'shelf-kind': (arg) => {
    ui.shelfKind = arg;
    ui.shelfPage = 0;
    persist();
    renderShelf();
  },
  'shelf-page': (arg) => {
    ui.shelfPage = +arg;
    persist();
    renderShelf();
    $('#shelf').scrollTop = 0;
  },
  'toggle-shelf': () => {
    const open = !ui.shelfOpen;
    const apply = () => {
      ui.shelfOpen = open;
      if (open) syncArchive(true);
      persist();
      shiftPaper(render);
      if (open && narrow()) window.scrollTo({ top: 0 }); // 한 칸 화면: 노트 위에 열린 보관함으로
    };
    if (open) apply();
    else playOut($('#shelf'), apply, 150);
  },
  'toggle-bulk': (arg) => {
    const box = $(`#bulkbox-${arg}`);
    box.hidden = !box.hidden;
    if (!box.hidden) $(`#bulk-${arg}`).focus();
  },
  'bulk-apply': (arg) => {
    bulkApply(arg);
  },
  'print-as': (arg) => {
    ui.printMode = arg;
    persist();
    doPrint();
  },
});
