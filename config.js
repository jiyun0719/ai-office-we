/*
 * 비서실 웹 설정.
 * 여기에는 절대 비밀값을 넣지 않는다. 들어가는 것은 공개 값 두 개뿐이다.
 *  1) GOOGLE_CLIENT_ID : 구글 로그인 화면에 보이는 공개 클라이언트 ID (비밀 아님)
 *  2) RELAY_BASE_URL   : 릴레이 서버 주소 (Render)
 * RELAY_SHARED_KEY 같은 비밀 키는 이 파일에도, 이 저장소 어디에도 두지 않는다.
 */
window.AI_OFFICE_CONFIG = {
  // 김지윤 님 구글 OAuth 클라이언트 ID (웹 애플리케이션). 공개 값이며 비밀이 아니다.
  GOOGLE_CLIENT_ID: "203509700309-hcnv9cd33vt1jim07t8t36j8dikg56qu.apps.googleusercontent.com",
  // Render 배포가 끝나면 아래 주소를 실제 서비스 주소로 바꾼다. (예: https://ai-office-relay.onrender.com)
  RELAY_BASE_URL: "https://ai-office-relay-ng3v.onrender.com",
  // 화면에 표시할 안내 문구(선택)
  HINT: "피클AI · 메타 뮤즈"
};
