'use strict';
/* 시작 (홈에서 넘어온 화면 열기 · 첫 그리기) */
/* ========================= 시작 ========================= */
// 홈(index.html)의 버튼은 note.html#collect 처럼 열 화면을 주소 뒤에 붙여 보냅니다.
// 서버 확인이 끝난 뒤(접속 창이 떠 있으면 닫힌 뒤) 한 번만 실행하고, 주소에서는 지웁니다.
const START_ACTIONS = { new: ['new'], collect: ['collect'], shelf: ['toggle-shelf'], settings: ['settings'], backup: ['save-full'], study: ['mode', 'study'] };
function runStartAction() {
  const go = decodeURIComponent(location.hash.slice(1));
  if (!go) return;
  const key = $('#keyDialog');
  if (key && key.open) { key.addEventListener('close', () => setTimeout(runStartAction, 300), { once: true }); return; }
  history.replaceState(null, '', location.pathname + location.search);
  if (go === 'shelf' && ui.shelfOpen) return; // 이미 열려 있음
  const act = START_ACTIONS[go] || PLUG.start[go];
  if (act) handleAction(act[0], act[1]);
}
window.addEventListener('hashchange', runStartAction);
// 서버가 있는 사이트인데 이 기기에 답이 없으면, 확인이 끝나기 전에도 학습지를 가려 둡니다 (잠깐 보였다 사라지지 않게).
// 공용 PC(기억 안 함)에서 브라우저를 닫았다 다시 열었으면: 접속이 풀렸으므로 남은 기록부터 지웁니다.
if (!SHARE && tempDevice() && !cookieKey()) { wipeDevice(); deviceWiped = false; }
if (!SHARE) expireKey();
try { if (!SHARE && onHttp && localStorage.getItem(serverKey) === '1' && !accessKey()) document.body.classList.add('locked'); } catch (e) { /* 저장소 사용 불가 */ }
restore();
applyTheme();
renderDday();
renderQuote();
render();
setStatus(syncText);
if (SHARE) document.body.classList.add('share-mode');
else probeServer().then((ok) => {
  serverChecked = true;
  if (ok) {
    backend = 'php';
    web = true;
    document.body.classList.add('has-server');
    render(); // 서버에서만 보이는 것(듣기 파일)
    return unlock().then(startServerSync);
  }
  document.body.classList.remove('locked');
  if (adoptMarks()) applyMarks(state); // 서버 없이 쓰는 경우: 이 기기 기록으로 바로 정리
  render(); // 백업 알림
  document.body.classList.add('serverless');
  offlineText = '이 기기에 저장됨';
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') persist(); });
  if (!isReviewing()) setStatus(syncText = session.syncable ? offlineText : localText());
}).catch(() => {}).then(runStartAction);
let serverSyncStarted = false;
function startServerSync() {
  if (serverSyncStarted) { planSync(0); syncArchive(); return; }
  serverSyncStarted = true;
  loadAiStatus();
  syncLesson();
  syncSettings();
  syncMarks();
  syncArchive(ui.shelfOpen);
  window.addEventListener('online', () => { planSync(0); syncArchive(); syncMarks(); });
  window.addEventListener('offline', () => setStatus(syncText = offlineText));
  // 다른 기기에서 공부하고 돌아오면 최신 노트를 다시 받아 옵니다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      planSync(0);
      if (ui.shelfOpen || isVocab() || isArchiveEdit()) syncArchive();
      syncSettings();
      syncMarks();
      if (needDayBar() && !document.querySelector('.day-bar')) render();
    }
    else persist();
  });
}
