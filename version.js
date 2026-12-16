'use strict';
// 앱 버전: 날짜 + 그날 몇 번째 수정(v1, v2…). 고칠 때마다 이 두 줄과 sw.js의 CACHE를 함께 올립니다.
// 홈(index.html)과 학습지(note.html)가 함께 읽습니다. 설정 창에서 기기끼리 비교하는 값이기도 합니다.
const APP_VERSION = '2026.12.16 v2';
const APP_UPDATED = '2026.12.16 10:00'; // 최근 수정 일시 (한국 시간)

// 예전 주소(hsk5ji.netlify.app)에서만: 홈 맨 위에 새 주소 안내를 보여 줍니다 (home.js).
// 「zip 받기」로 각자 올린 넷리파이 사이트에는 뜨지 않도록 주소를 정확히 비교합니다.
const MOVED_FROM = 'hsk5ji.netlify.app';
const MOVED_TO = 'https://app.hsk5ji.study';
// 예전 주소에서 이 기기에 적은 기록이 없으면 새 주소로 바로 넘김 (같은 화면으로).
// 기록이 있으면 그대로 열고, 홈 맨 위에 안내(전체 백업 → 새 주소에서 불러오기)를 보여 줌.
if (typeof document !== 'undefined' && location.hostname === MOVED_FROM) { // 서비스 워커(sw.js)도 이 파일을 읽으므로 화면에서만
  let has = false;
  try { has = !!localStorage.getItem('zhNotepad.v1'); } catch (e) { /* 저장소를 못 읽으면 넘김 */ }
  if (!has) location.replace(MOVED_TO + location.pathname + location.search + location.hash);
}
