'use strict';
/* =========================================================
   개발자 안내 창 — 홈(index.html)과 학습지(note.html)가 함께 씁니다.
   창은 처음 열 때 페이지에 붙이고, 지금 화면 위에 띄웁니다 (다른 페이지로 넘어가지 않음).
   새 버전이 나왔을 때 한 번 자동으로 띄우는 건 홈에서만 합니다 (home.js).
   ========================================================= */
const NOTICE_HTML = `
<dialog class="key-dialog notice-dialog" id="noticeDialog" aria-labelledby="noticeTitle">
  <form method="dialog">
    <h3 id="noticeTitle">개발자 안내</h3>
    <div class="notice-body">
      <div class="notice-moved" id="noticeMoved" hidden>
        <p><b>새 주소로 옮겼습니다: app.hsk5ji.study</b></p>
        <p>이 주소에 적은 기록은 새 주소로 자동으로 옮겨지지 않습니다. 「전체 백업」을 받은 뒤, 새 주소의 학습지에서 「파일 불러오기」로 불러오세요.</p>
        <div class="notice-moved-tools"><a class="mini" href="note.html#backup">전체 백업</a><a class="mini notice-moved-go" id="noticeMovedGo" href="https://app.hsk5ji.study/">새 주소로 가기</a></div>
      </div>
      <p>안녕하세요, 개발자입니다.</p>
      <p>한자를 손으로 쓰며 외우기가 쉽지 않고, 쓰다 보면 금방 지치는 저를 위해 간단한 웹 앱을 만들기 시작했는데 여기까지 왔습니다.</p>
      <p>큰 업데이트만 이 창에 정리하고, 나머지는 아래의 현재 버전과 최근 수정 일시로 갈음하겠습니다.</p>
      <p class="notice-quote">‘바빠 죽겠는데 언제 다 외워, 내 필기는 너무 느려!’</p>
      <p>저만 이렇게 생각하는 것이 아니기를 바라며 학습지를 공유합니다.</p>
      <p>감사합니다.</p>
      <div class="notice-news">
        <h4>12월 10일 이후 달라진 점</h4>
        <ul>
          <li>홈과 학습지가 나뉘었습니다. 학습지 위쪽 탭에서 보관함을 바로 열 수 있고, 휴대폰에서는 화면 아래에 탭이 있습니다.</li>
          <li>단어만 모아 외우는 「단어 학습지」를 만들 수 있습니다.</li>
          <li>모아 복습에서 전체 · 단어만 · 오답만을 골라 볼 수 있습니다.</li>
          <li>외웠다고 체크한 단어는 다른 학습지에서도 외운 것으로 표시됩니다.</li>
          <li>학습 모드에서 병음과 뜻을 각각 가릴 수 있습니다.</li>
          <li>설정에서 바탕(검정 · 화이트), 테마 색, 디데이, 대사를 바꿀 수 있습니다.</li>
          <li>「전체 백업」 파일 하나로 기록을 옮기거나 되살릴 수 있고, 백업할 때가 되면 알려 드립니다.</li>
        </ul>
        <h4>PHP 서버에 올린 사이트에서만</h4>
        <ul>
          <li>여러 기기에서 학습지, 보관함, 설정, 외운 단어가 자동으로 맞춰집니다.</li>
          <li>처음 들어올 때 나만 아는 질문과 답을 정하고, 설정에서 바꿀 수 있습니다. 5번 틀리면 10분 동안 잠깁니다.</li>
          <li>서버가 날마다 기록을 백업해 14일치를 보관합니다. 실수로 지워도 날짜를 골라 되돌릴 수 있습니다.</li>
          <li>학습지를 링크로 공유할 수 있습니다. 받은 사람은 보기만 할 수 있고, 학습지를 고치면 링크에도 바로 반영됩니다.</li>
        </ul>
      </div>
      <p>아이폰/애플 사용 환경을 위해 모의 테스트를 최대한 진행해 보았습니다만, 사용 중 치명적인 오류나 테스트가 제대로 되지 않은 듯한 버그는 꼭 이메일로 알려주십사 부탁을 드립니다.</p>
      <p class="notice-mail">버그 제보만 받습니다. (건의는 받지 않습니다.)<br><a href="mailto:yaobuyao@hsk5ji.study">yaobuyao@hsk5ji.study</a></p>
    </div>
    <p class="notice-ver" id="noticeVer"></p>
    <div class="key-tools"><button class="mini key-submit" value="ok" autofocus>확인</button></div>
  </form>
</dialog>
`;

function openNotice() {
  let dlg = document.getElementById('noticeDialog');
  if (!dlg) {
    document.body.insertAdjacentHTML('beforeend', NOTICE_HTML);
    dlg = document.getElementById('noticeDialog');
    // 예전 주소에서는 안내 창 맨 위에 새 주소 안내를 넣음
    if (typeof MOVED_FROM === 'string' && location.hostname === MOVED_FROM) {
      dlg.querySelector('#noticeMoved').hidden = false;
      dlg.querySelector('#noticeMovedGo').href = MOVED_TO + location.pathname;
    }
  }
  if (typeof dlg.showModal !== 'function' || dlg.open) return;
  dlg.querySelector('#noticeVer').textContent = `현재 버전 ${APP_VERSION} · 최근 수정 ${APP_UPDATED}`;
  dlg.showModal();
  dlg.scrollTop = 0; // 확인 버튼에 포커스가 가며 아래로 내려가지 않도록 맨 위부터 보여 줌
  try { localStorage.setItem(CONFIG.storageKey + '.noticeSeen', APP_VERSION); } catch (e) { /* 저장소 사용 불가 */ }
}
