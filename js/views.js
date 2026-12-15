'use strict';
/* 편집 화면 · 학습 화면 · 쓰기 예제 · 프리노트 */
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
      <input type="radio" name="${name}" value="${v}" data-bind="${p}.mine" data-rerender${q.mine === v ? ' checked' : ''}${q.checked ? ' disabled' : ''}>
      <span class="L">${v}</span>${label === null ? '' : `<span class="zh">${esc(label)}</span>`}
    </label>`).join('');
  const done = isCollecting() && !isMock() && !q.wrong; // 모아 복습에서 오답이 풀린 문제는 흐리게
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
      const done = isCollecting() && !isMock() && w.grade === 'o'; // 모아 복습에서 ○로 다시 매긴 쓰기는 흐리게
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
        <div class="wq-tools no-print"><span class="hint-s">현재 ${count}자</span>${editBtn}<button class="mini" data-action="reveal" data-arg="writing.${i}">${w.revealed ? '모범답안 숨기기' : '모범답안 보기'}</button>${has(w.mine) && (!isCollecting() || isMock()) ? aiBtn(`writing.${i}`, 'AI 첨삭') : ''}${!has(w.answer) && has(w.prompt) ? aiBtn(`writing.${i}|model`, 'AI 모범답안') : w.aiAns && !w.revealed && aiOn() ? '<span class="hint-s">AI 답 준비됨</span>' : ''}<span class="grade">${Object.keys(marks)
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
  const text = SHARE ? `<div class="free-text">${nl2br(F.text)}</div>`
    : `${area('free.text', F.text, 'free-area', '일기, 다른 문제, 생각나는 것… 자유롭게', 14)}
    <div class="print-text">${has(F.text) ? nl2br(F.text) : ''}</div>
    ${aiOn() ? `<div class="wq-tools no-print">${aiBtn('free', 'AI 보기')}</div>` : ''}
    ${F.ai?.data?.zh || F.ai?.data?.lines ? aiFreeBox(F) : aiWriteBox(F, 'free', F.text)}`;
  return section('sec-free', '✎', '프리노트', '自由笔记', text) + notesFold();
}
// 프리노트·말하기 학습지 아래 접힌 「단어」「메모」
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

/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'mode': (arg) => {
    if (isReviewing() && arg === 'edit') return; // 복습 중에는 학습 화면만
    PLUG.modeChange.forEach((f) => f());
    ui.mode = arg;
    persist();
    render();
    window.scrollTo({ top: 0 });
  },
  'shuffle': () => {
    const idx = state.words.map((w, i) => (has(w.hanzi) ? i : -1)).filter((i) => i >= 0);
    for (let k = idx.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [idx[k], idx[j]] = [idx[j], idx[k]];
    }
    ui.wordOrder = idx;
    persist();
    render();
  },
  'unshuffle': () => {
    ui.wordOrder = null;
    persist();
    render();
  },
  'dir': (arg) => {
    ui.wordDir = arg;
    persist();
    render();
  },
  'clear-review': () => {
    if (!confirm('지난 회차 단어를 모두 지우시겠습니까?')) return;
    state.review = [];
    persist();
    render();
  },
  'add-row': (arg) => {
    const make = /\.questions$/.test(arg) ? blank.question : { words: blank.word, listening: blank.listening, sentences: blank.sentence, writing: blank.writing }[arg];
    getPath(state, arg).push(make());
    if (arg === 'words') ui.wordOrder = null;
    persist();
    render();
  },
  'add-passage': () => {
    (state.readingMore = state.readingMore || []).push(blank.passage());
    persist();
    render();
    document.querySelector('#sec-read .passage-block:last-of-type')?.scrollIntoView({ block: 'start' });
  },
  'del-passage': (arg) => {
    const j = Number(arg), P = state.readingMore?.[j];
    if (!P) return;
    if ((has(P.passage) || P.questions.some((q) => has(q.q))) && !confirm(`지문 ${j + 2}와 그 문제를 지우시겠습니까?`)) return;
    state.readingMore.splice(j, 1);
    if (!state.readingMore.length) delete state.readingMore;
    persist();
    render();
  },
  'del-row': (arg) => {
    const [parent, idx] = splitPath(arg);
    getPath(state, parent).splice(idx, 1);
    if (parent === 'words') { ui.wordOrder = null; ui.card = null; }
    if (pickKey) { pickKey = null; pickSet = new Set(); }
    persist();
    render();
  },
  'pick-start': (arg) => {
    pickKey = arg; pickSet = new Set();
    render();
  },
  'pick-stop': () => {
    pickKey = null; pickSet = new Set();
    render();
  },
  'pick-all': (arg) => {
    pickSet = pickSet.size === state[arg].length ? new Set() : new Set(state[arg].map((_, i) => i));
    render();
  },
  'pick-copy': (arg) => {
    if (pickSet.size) pickCopy(arg, document.activeElement?.dataset?.action === 'pick-copy' ? document.activeElement : $('.pick-copy'));
  },
  'pick-del': (arg) => {
    const n = pickSet.size;
    if (!n) return;
    state[arg] = state[arg].filter((_, i) => !pickSet.has(i));
    if (arg === 'words') { ui.wordOrder = null; ui.card = null; }
    pickKey = null; pickSet = new Set();
    persist();
    render();
  },
  'w-edit': (arg) => {
    const i = Number(arg);
    if (wEditing.has(i)) wEditing.delete(i); else wEditing.add(i);
    render();
    if (wEditing.has(i)) document.querySelector(`[data-bind="writing.${i}.mine"]`)?.focus();
  },
  'pic-open': () => {
    showPicSet();
  },
  'pic-next': () => {
    showPicSet(true);
  },
  'pic-use': () => {
    usePicSet();
  },
  'pic-close': () => {
    $('#picDialog').close();
  },
  'reveal': (arg) => {
    const w = getPath(state, arg);
    w.revealed = !w.revealed;
    persist();
    render();
  },
  'grade': (arg) => {
    const [path, g] = arg.split('|');
    const w = getPath(state, path);
    w.grade = w.grade === g ? '' : g;
    persist();
    render();
  },
  'check': (arg) => {
    const q = getPath(state, arg);
    q.checked = true;
    recordAttempt(q);
    persist();
    render();
  },
  'retry': (arg) => {
    const q = getPath(state, arg);
    q.checked = false;
    q.mine = '';
    persist();
    render();
  },
});
