'use strict';
/* 발음 (기기 음성 · Gemini 음성 재생) */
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
  pauseFileAudio();
  if (!retry && !device && gem && ttsOn()) {
    const gen = beginTtsPlayback(); // 소리 장치도 누른 순간에 켬 (아이폰)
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
  const go = () => { if (gen === speakGen) { speechSynthesis.resume(); speechSynthesis.speak(u); } };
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
// AI 풀이·첨삭 상자 속 문장·표현 경로 (상자 = 앞부분)
const AI_SAY_RE = /^(.+\.(?:ai|recAi)\.data)\.(?:sentences|phrases|better|lines)\.\d+\.zh$/;
const sayBtn = (path, label = '▶') =>
  `<button class="say" data-action="say" data-arg="${path}" title="발음 듣기">${label}</button>`;

/* ---------- 버튼 (data-action → 처리. events.js handleAction이 부름) ---------- */
Object.assign(ACTIONS, {
  'say': (arg) => {
    // 단어 ▶ (이번 단어 · 지난 회차 단어 · 모아 복습): 소리는 글자 내용으로 저장되므로 어느 학습지에서 받았든 같은 단어·예문이면 그대로 씀
    const m = arg.match(SEG_SAY);
    if (m && !ttsOn()) { speak(segWord(m)?.[m[3]]); return; }
    if (m && segBusy.has(segKey(arg))) return;
    if (m) { const w = segWord(m); saySegment(w, m[3]).then((ok) => { if (!ok) speak(w?.[m[3]]); }); return; }
    // AI 풀이·첨삭 속 문장·표현 ▶: 그 상자의 문장·표현을 한꺼번에 받아 두고 하나씩 (요청 1~2번)
    const grp = ttsOn() && arg.match(AI_SAY_RE);
    if (grp) { aiGroupSay(grp[1], arg); return; }
    // Gemini 음성: 독해 지문 · 프리노트 「중국어로」, 그리고 mp3를 올리지 않은 듣기 문항의 들린 내용
    const lq = ttsOn() && /^listening\.\d+\.script$/.test(arg) && getPath(state, arg.replace(/\.script$/, ''));
    if (lq && !lq.audio?.id) { listenSay(lq); return; }
    speak(getPath(state, arg), false, 0.9, false, gemSay(arg)); // 지문 · 프리노트 「중국어로」 · 말하기 원문·다듬은 대본은 Gemini 음성
  },
  'quote-say': () => {
    quoteSay();
  },
});
