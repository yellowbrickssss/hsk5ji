'use strict';
/* 단어 기준: 학습지 앱(note.html)과 홈·통계(index.html)가 같이 씁니다.
   서버의 보관함 목록(api.php archiveMeta의 hz·kn)도 같은 기준을 PHP로 셉니다: 바꿀 때 함께 바꿈. */
// 학습지의 단어 = 이번 단어 + 지난 회차 단어
const lessonWords = (L) => [...(Array.isArray(L?.words) ? L.words : []), ...(Array.isArray(L?.review) ? L.review : [])];
// 같은 단어인지 가르는 열쇠: 앞뒤 빈칸을 뺀 한자
const wordKey = (w) => String(w?.hanzi ?? '').trim();
// 외움: 외움 상태(marks, 한자마다 하나)에 있으면 그것, 없으면 기록 안의 외움 칸(사본)
const knownBy = (marks, key, copy) => (marks[key] ? marks[key].k === 1 : !!copy);
