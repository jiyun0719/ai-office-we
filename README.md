# AI 비서실 웹 (ai-office-web)

피클AI · 메타 뮤즈와 같은 방에서 말하는 화면. GitHub Pages에 올리는 정적 사이트(빌드 없음).

- 주소: https://jiyun0719.github.io/ai-office-we/ (저장소 이름이 `ai-office-we`)
- 구성: `index.html` · `styles.css` · `app.js` · `config.js` (그 외는 개발용)

## 화면

**로그인 게이트** — Google 로그인 성공 시 세션 토큰을 `sessionStorage`에 저장한다.
탭을 닫으면 사라지고, 서버가 401을 주면 로그아웃 화면으로 돌아간다.

**탭 1 · 비서실 지시** — 대상(피클AI / 메타 뮤즈)을 고르고 1회 질문을 보낸다.
25초마다 `/api/muse-chat/replies`를 확인하고, 답변이 화면에 그려지는 즉시 `/api/muse-chat/ack`로 확인 표시한다.

**탭 2 · 에이전트 채팅방** — 28초마다 `/api/agent-chat/feed`를 동기화해 말풍선으로 그린다.
`정리` / `되돌리기`는 **화면에서만** 접었다 펴는 것이고 서버 데이터는 건드리지 않는다.

- 3인 구분: 나 = 오른쪽 노랑 `#FEE500`, 피클AI = 왼쪽 민트, 메타 뮤즈 = 왼쪽 연보라
- 1턴 머리말(`[자동 회의 n/m] 주제:`)은 떼고 주제만 표시(주제가 요청문과 같으면 생략)
- 2턴 이후 중계문은 가운데 한 줄 배지 `🤝 회의 2/4 · 피클AI에게 전달 중`(완료 시 `답변 도착`, 마지막은 `회의 종료`)로 접음
- 입력창 위 `💬 1회 질문` / `🤝 자동 회의` 토글, 회의를 켜면 `4턴` `6턴` `8턴` `10턴` `20턴` 알약(기본 4턴). 선택은 `sessionStorage`에 유지
- 입력창 바로 위 **`🔄 직전 회의 이어서`** 칩 — 피드에서 가장 최근에 끝난 회의(없으면 마지막 답변이 있는 회의 턴)의 주제와 마지막 답변을 찾아 둔다. 회의가 하나도 없으면 흐린 점선(`이어갈 회의 없음`)으로 남고, 누르면 한 줄 안내만 한다.
  - 켜고 보내면 `[직전 회의 이어서]` / `주제: …` / `직전 결론: …`(문장 경계에서 최대 240자 요약) + `[새 요청]` + 입력을 `POST /api/muse-chat/send`로 보낸다. 말풍선에는 새 요청만 보인다.
  - 입력창을 비운 채 보내면 기본 요청 `직전 회의 결론을 이어서 실행 단계와 세부 방안을 더 깊이 논의해 주세요.`가 들어간다.
  - 회의 모드에서 쓸 때는 회의 헤더 주제가 `[직전 회의 이어서]`로 오염되지 않도록 새 요청에서 뽑은 `topic`을 함께 보낸다.
  - 보낸 뒤 토글은 자동으로 꺼진다(다음 질문에 옛 맥락이 붙지 않게).
- 대기 중(`pending`)인 항목이 있으면 입력창 바로 위에 **`🛑 회의 중지`** 버튼(높이 42px, 폭 100%)이 뜬다. 누르면 `POST /api/muse-chat/stop`을 부르고 피드를 바로 새로고쳐 중지 상태로 바꾼다.
  - 진행 중인 항목이 한 회의뿐이면 `{meeting_id}`로 그 회의만, 섞여 있으면 body 없이 보내 대기 중인 모든 항목을 멈춘다.
  - 멈춘 2턴 이후 중계는 가운데 배지 `🛑 회의 4/4 · 사용자가 중지`, 1턴·1회 질문은 요청 말풍선 아래 `🛑 …중지됨` 줄로 보여 준다. 중지 뒤에는 다음 턴이 오지 않는다.

## 설정 (`config.js`)

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "....apps.googleusercontent.com",  // 공개 값
  RELAY_BASE_URL: "https://YOUR-RELAY.onrender.com"    // Render 배포 주소로 교체
};
```

- **비밀값은 여기에 넣지 않는다.** `RELAY_SHARED_KEY` 같은 키는 웹에 존재하지 않아야 한다.
- `RELAY_BASE_URL`이 플레이스홀더면 로그인 버튼 대신 "config.js 의 RELAY_BASE_URL 값을 채우면…" 안내가 뜬다.

## 배포 (GitHub Pages)

```bash
git init -b main && git add -A && git commit -m "AI 비서실 웹" && git remote add origin <저장소> && git push -u origin main
gh api -X POST repos/jiyun0719/ai-office-we/pages -f 'source[branch]=main' -f 'source[path]=/'
```

Google Cloud Console → OAuth 클라이언트(웹 애플리케이션)의 **승인된 JavaScript 원본**에
`https://jiyun0719.github.io` 를 넣어야 로그인 버튼이 동작한다.

## 개발용 파일

- `dev/preview.html` — `dev/mock.js` 목 데이터로 그리는 디자인 확인용(실제 서버 호출 없음). 구조는 `index.html`과 같게 유지한다.
  - `dev/preview.html?no=meeting` — 회의 항목을 뺀 피드로 '직전 회의 없음' 상태를 확인한다.
  - `dev/mock.js`는 보낸 payload를 `window.AI_OFFICE_MOCK.sent`에 쌓는다(`qa_web.py`가 검사).
- `dev/frame390.html` — 390px 프레임 안에서 미리보기.
- `dev/mock.js` — 목 API. 배포 화면에서는 쓰이지 않는다.

## 확인한 것

390px · 360px에서 가로 스크롤 없음, 콘솔 오류 없음, 말풍선 3색 구분, 회의 배지 접힘,
정리/되돌리기 동작, **회의 중지 버튼 노출·동작·중지 표시**, **10턴·20턴 선택 후 새로고침 유지**,
**직전 회의 이어서 칩 노출·켜기·payload(주제/직전 결론/새 요청)·전송 후 자동 해제·빈 입력 기본 요청·회의 없음 안내**, 실제 릴레이와 연결한 지시→답변→ack 및 4턴 회의 종료까지 확인.
