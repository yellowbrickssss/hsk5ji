'use strict';
// 앱 버전: 날짜 + 그날 몇 번째 수정(v1, v2…). 고칠 때마다 이 두 줄과 sw.js의 CACHE를 함께 올립니다.
// 홈(index.html)과 학습지(note.html)가 함께 읽습니다. 설정 창에서 기기끼리 비교하는 값이기도 합니다.
const APP_VERSION = '2026.12.12 v20';
const APP_UPDATED = '2026.12.12 16:25'; // 최근 수정 일시 (한국 시간)

// 예전 주소(hsk5ji.netlify.app)에서만: 개발자 안내 창 맨 위에 새 주소 안내를 보여 줍니다 (notice.js).
// 「zip 받기」로 각자 올린 넷리파이 사이트에는 뜨지 않도록 주소를 정확히 비교합니다.
const MOVED_FROM = 'hsk5ji.netlify.app';
const MOVED_TO = 'https://app.hsk5ji.study';
