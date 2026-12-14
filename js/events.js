'use strict';
/* 버튼 · 입력 · 키보드 처리 */
/* ========================= 이벤트 ========================= */
function handleAction(action, arg) {
  ACTIONS[action]?.(arg);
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
    if (a.matches(sayBtnSel()) && segHeld) { segHeld = false; return; } // 꾹 눌러 이미 다시 받는 중
    if (a.dataset.action === 'say' && e.shiftKey && sayAgain(a.dataset.arg)) return;
    if (a.matches(sayBtnSel()) && e.shiftKey && sayLines(a)) { sayAgainLines(a); return; }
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
    if (path.endsWith('.type') && !PLUG.parts.some((p) => path.startsWith(p.key + '.'))) setPath(state, path.replace(/\.type$/, '.answer'), ''); // 문제 유형 바꾸면 정답 초기화 (끼워 넣은 칸은 자기 규칙대로)
    const mirror = el.nextElementSibling;
    if (mirror && mirror.classList.contains('print-text')) mirror.innerHTML = has(v) ? nl2br(v) : '';
    PLUG.input.forEach((f) => f(path, v, el));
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
// 단어 칸에 한자를 적고 칸을 떠나면(확정) 외운 단어였어도 다시 공부하는 단어로 (relearn)
document.addEventListener('change', (e) => {
  const path = e.target.dataset?.bind;
  if (!path || !/^words\.\d+\.hanzi$/.test(path)) return;
  if (relearn([e.target.value])) { persist(); renderWhenIdle(); }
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
