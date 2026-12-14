'use strict';
/* =========================================================
   통계 창 (홈) — 내 단어 · 외운 단어, HSK 3.0 필수 단어 급별 막대
   home.js가 모은 내 단어(한자 → 외움 여부)를 받아서 보여 주기만 합니다.
   필수 단어 목록(hsk30.js)은 이 창을 처음 열 때 불러옵니다.
   ========================================================= */
const STATS_LEVELS = [4, 5, 6]; // 막대로 보여 줄 급 (1~3급은 변별력이 적어 뺌)

let hsk30Loading = null;
function loadHsk30() {
  if (typeof HSK30 !== 'undefined') return Promise.resolve();
  if (!hsk30Loading) {
    hsk30Loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'hsk30.js';
      s.onload = () => resolve();
      s.onerror = () => { hsk30Loading = null; reject(new Error('hsk30.js')); };
      document.head.append(s);
    });
  }
  return hsk30Loading;
}

// 그 급 필수 단어 중 { total, known: 외운 단어, written: 적었지만 못 외운 단어 }
function countLevel(line, words) {
  const r = { total: 0, known: 0, written: 0 };
  for (const h of line.split(' ')) {
    if (!h) continue;
    r.total++;
    if (!words.has(h)) continue;
    if (words.get(h)) r.known++;
    else r.written++;
  }
  return r;
}

const statsNum = (n) => n.toLocaleString();

function statsBar(label, r) {
  const pct = (n) => (n / r.total) * 100;
  return `<div class="st-row">
    <span class="st-l">${label}</span>
    <span class="st-bar" role="img" aria-label="${label} ${r.total}개 중 외움 ${r.known}, 적었지만 못 외움 ${r.written}"><i class="st-k" style="width:${pct(r.known)}%"></i><i class="st-w" style="width:${pct(r.written)}%"></i></span>
    <span class="st-n"><b>${statsNum(r.known)}</b> / ${statsNum(r.total)}</span>
  </div>`;
}

function renderStats(dlg, words) {
  const knownN = [...words.values()].filter(Boolean).length;
  dlg.querySelector('#statsBody').innerHTML = `
    <p class="st-sum">내 단어 <b>${statsNum(words.size)}</b><span>·</span>외움 <b>${statsNum(knownN)}</b></p>
    <h4>HSK 3.0 필수 단어</h4>
    ${STATS_LEVELS.map((lv) => statsBar(`${lv}급`, countLevel(HSK30[lv - 1], words))).join('')}
    <p class="st-legend"><span><i class="st-k"></i>외움</span><span><i class="st-w"></i>적었지만 못 외움</span></p>
    <p class="st-note">기준: 2025 HSK 考试大纲</p>`;
}

const STATS_HTML = `
<dialog class="key-dialog stats-dialog" id="statsDialog" aria-labelledby="statsTitle">
  <form method="dialog">
    <h3 id="statsTitle">통계</h3>
    <div id="statsBody"></div>
    <div class="key-tools"><button class="mini key-submit" value="ok">확인</button></div>
  </form>
</dialog>
`;

async function openStats(words) {
  let dlg = document.getElementById('statsDialog');
  if (!dlg) {
    document.body.insertAdjacentHTML('beforeend', STATS_HTML);
    dlg = document.getElementById('statsDialog');
  }
  if (typeof dlg.showModal !== 'function' || dlg.open) return;
  try {
    await loadHsk30();
  } catch (e) {
    alert('필수 단어 목록을 불러오지 못했습니다.\n원인: hsk30.js 파일을 받지 못함 (인터넷 연결을 확인해 주세요)');
    return;
  }
  renderStats(dlg, words);
  dlg.showModal();
  dlg.scrollTop = 0;
}
