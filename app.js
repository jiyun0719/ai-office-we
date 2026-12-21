/* AI 비서실 웹 앱
 * - Google 로그인 게이트(sessionStorage 세션)
 * - 탭 1 비서실 지시: 대상 선택 -> 1회 질문, 12초 폴링, 화면에 뜨면 ack
 * - 탭 2 에이전트 채팅방: 주제별 필터(게임 검수·자동 회의·일반·기타)+검색, 스레드(안건) 묶음,
 *   상태 배지(대기중·답변완료·해결됨)와 해결됨 접기, 상단 고정 요약(합의·남은 할 일),
 *   12초 증분 폴링 + 안 읽은 글 배지, 원탭 단축 버튼, 정리/되돌리기는 화면에서만
 * - 탭 3 협업 게시판: 주제별 보드·고정된 최종 결과·작업 타임라인
 * 비밀값은 이 파일에도 없다(로그인은 구글 ID 토큰 -> 릴레이가 세션 토큰 발급).
 */
(function () {
  'use strict';

  var CFG = window.AI_OFFICE_CONFIG || {};
  var TOKEN_KEY = 'ai-office.session';
  var PREF_KEY = 'ai-office.pref';
  var DESK_POLL_MS = 12000;
  var ROOM_POLL_MS = 12000;
  var COLLAB_POLL_MS = 15000;
  var TIDY_KEEP = 6;
  var PIN_KEY = 'ai-office.summary-pin';
  var SUMMARY_KEY = 'ai-office.summary-open';

  var state = {
    token: null,
    user: null,
    tab: 'dashboard',
    target: 'pickle',
    mode: 'single',
    turns: 4,
    feed: [],
    desk: [],
    pendingId: null,
    tidy: false,
    acked: {},
    sentLocal: {},
    timers: {},
    busy: false,
    stopping: false,
    resume: false,
    resumeCtx: null,
    interjectOff: false,
    /* 채팅방 필터·상태·요약 (2026-12-19) */
    roomCat: 'all',          // all | game | meeting | general
    roomQuery: '',
    roomPendingOnly: false,
    roomMentionOnly: false,   // @멘션이 붙은 글만 보기(2026-12-21)
    hideTest: true,           // 테스트·시험 기록은 기본 숨김(실제 업무 대화와 분리, 필터에서 보기 가능)
    roomOpen: {},            // 스레드 키 -> 펼침(true)/접힘(false). 없으면 해결됨만 접힘
    roomResolving: {},       // 스레드 키 -> 해결됨 표시 요청 중
    roomPinned: '',          // 요약 카드에 손으로 고정한 스레드 키(localStorage)
    summaryOpen: false,       // 기본은 한 줄 요약만 보이는 접힘 상태(펼치면 전체, localStorage에 기억)
    unread: {},              // 안 읽은 항목 id -> true
    seen: {},                // 항목 id -> 서명(상태·답변·해결됨)
    feedSince: null,         // 증분 폴링 기준 시각(ISO)
    /* 협업 게시판 */
    collabTopic: '',
    collabTurns: 6,
    collabBoards: [],
    collabItems: [],
    collabPinned: null,
    collabOpen: {},
    collabBusy: false,
    collabPinOpen: false,
    collabFormOpen: false,
    /* 첨부 사진 (입력창별 최대 3장) */
    attach: { desk: [], room: [], collab: [] },
    attachLoading: { desk: false, room: false, collab: false },
    /* 4인 체제: 검수·의견 등록 폼 (2026-12-20) */
    review: { open: false, author: 'gpt', work: 'review', target: 'pickle', project: 'all', busy: false },
    /* 제미나이 업무 탭 (2026-12-20) */
    syncAis: null,          // /api/sync-status 의 ais
    unreadModalAi: null,    // '미확인 N' 배지 클릭으로 연 AI (모달 열림 상태)
    unreadBusy: false,      // 미확인 목록 새로고침 중
    geminiTasks: [],
    geminiNeeds: 0,
    unansweredAlerts: [],     // /api/sync-status 의 unanswered_alerts(미응답 재확인 후보)
    unansweredThreshold: 10,
    unansweredBusy: false,
    geminiBusy: {},
    geminiCopied: false,
    approvalAck: {},         // 조건부 통과 업무: 남은 필수 검수 조건 충족 확인 체크(항목 id -> true)
    /* V3.0 총괄 디렉터: 채널·프로젝트·회의 옵션·답장/인용·파일 첨부·사용량·이력·Drive 보관함 */
    channel: 'all',         // all | pickle | muse | gpt | gemini
    project: 'all',         // all | mgd | ai-office
    replyCtx: null,         // {id, excerpt, mode: 'reply'|'quote'}
    meetingPurpose: '',
    meetingParticipants: ['muse', 'pickle'],
    meetingApproval: false,
    usage: null,
    audits: [],
    driveItems: [],
    driveOpenId: null,
    files: { desk: [], room: [], collab: [], review: [] },
    filesLoading: { desk: false, room: false, collab: false, review: false },
    /* 모바일 UI (2026-12-21): 하단 5탭 · 채팅방 목록/전체화면 대화 */
    mobile: {
      room: null,          // null = 채팅방 목록, 'all'|'pickle'|'muse'|'gpt'|'gemini' = 대화창
      sheetOpen: false,    // + 액션 시트
      filterOpen: false,   // 채팅방 목록 접기·펼치기 필터
      roomFilterOpen: false,
      chatQuery: '',       // 채팅방 검색어
      msgAct: null         // 길게 누르기/⋮ 더보기 액션 시트를 연 메시지 item id
    },
    roomSyncedAt: null
  };

  var el = {};

  function $(id) { return document.getElementById(id); }

  function cacheEls() {
    el.login = $('login');
    el.loginMsg = $('login-msg');
    el.gsi = $('gsi-button');
    el.app = $('app');
    el.who = $('who');
    el.logout = $('logout');
    el.tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
    el.panelDesk = $('tab-desk');
    el.panelRoom = $('tab-room');
    el.panelCollab = $('tab-collab');
    el.collabTopics = $('collab-topics');
    el.collabTopicList = $('collab-topic-list');
    el.collabTopicInput = $('collab-topic-input');
    el.collabPinbox = $('collab-pinbox');
    el.collabFeed = $('collab-feed');
    el.collabEmpty = $('collab-empty');
    el.collabSync = $('collab-sync');
    el.collabRefresh = $('collab-refresh');
    el.collabForm = $('collab-form');
    el.collabFormBody = $('collab-form-body');
    el.collabFormToggle = $('collab-form-toggle');
    el.collabFormClose = $('collab-form-close');
    el.collabInput = $('collab-input');
    el.collabTurns = $('collab-turns');
    el.collabHint = $('collab-hint');
    el.collabStatus = $('collab-status');
    el.tabRoomBadge = $('tab-room-badge');
    el.roomCats = $('room-cats');
    el.roomSearch = $('room-search');
    el.roomPendingOnly = $('room-pending-only');
    el.roomUnread = $('room-unread');
    el.summaryToggle = $('summary-toggle');
    el.summaryTitle = $('summary-title');
    el.summaryCaret = $('summary-caret');
    el.summaryBody = $('summary-body');
    el.summaryCounts = $('summary-counts');
    el.roomQuick = $('room-quick');
    el.phone = document.querySelector('.phone');
    el.targetChips = $('target-chips');
    el.roomTargetChips = $('room-target-chips');
    el.deskForm = $('desk-form');
    el.deskInput = $('desk-input');
    el.deskStatus = $('desk-status');
    el.deskList = $('desk-list');
    el.deskEmpty = $('desk-empty');
    el.deskRefresh = $('desk-refresh');
    el.transcript = $('transcript');
    el.roomForm = $('room-form');
    el.roomInput = $('room-input');
    el.roomHint = $('room-hint');
    el.roomSync = $('room-sync');
    el.stopBar = $('stop-bar');
    el.stopMeeting = $('stop-meeting');
    el.turnPills = $('turn-pills');
    el.resumeChip = $('resume-chip');
    el.resumePreview = $('resume-preview');
    el.interjectRow = $('interject-row');
    el.interjectChip = $('interject-chip');
    el.interjectPreview = $('interject-preview');
    el.tidy = $('tidy');
    el.restore = $('restore');
    el.deskAttach = $('desk-attach');
    el.deskFile = $('desk-file');
    el.roomAttach = $('room-attach');
    el.roomFile = $('room-file');
    el.collabAttach = $('collab-attach');
    el.collabFile = $('collab-file');
    el.lightbox = $('lightbox');
    el.lightboxImg = $('lightbox-img');
    el.lightboxClose = $('lightbox-close');
    el.lightboxName = $('lightbox-name');
    /* 4인 체제 검수 폼 */
    el.reviewPanel = $('review-panel');
    el.reviewToggle = $('review-toggle');
    el.reviewTogglePreview = $('review-toggle-preview');
    el.reviewForm = $('review-form');
    el.reviewAuthor = $('review-author');
    el.reviewWork = $('review-work');
    el.reviewTarget = $('review-target');
    el.reviewRef = $('review-ref');
    el.reviewInput = $('review-input');
    el.reviewMsg = $('review-msg');
    /* 제미나이 업무 탭 */
    el.panelGemini = $('tab-gemini');
    el.tabGeminiBadge = $('tab-gemini-badge');
    el.geminiAlert = $('gemini-alert');
    el.geminiAlertCount = $('gemini-alert-count');
    el.geminiBanner = $('gemini-banner');
    el.geminiBannerSub = $('gemini-banner-sub');
    el.geminiCopy = $('gemini-copy');
    el.geminiSync = $('gemini-sync');
    el.geminiTasks = $('gemini-tasks');
    el.geminiEmpty = $('gemini-empty');
    el.syncList = $('sync-list');
    el.syncRefresh = $('sync-refresh');
    /* V3.0 */
    el.projectChips = $('project-chips');
    el.channelChips = $('channel-chips');
    el.mentionRow = $('mention-row');
    el.stopAll = $('stop-all');
    el.reviewProject = $('review-project');
    el.reviewAttach = $('review-attach');
    el.reviewFiles = $('review-files');
    el.reviewFile = $('review-file');
    el.roomReplyBar = $('room-reply-bar');
    el.roomReplyText = $('room-reply-text');
    el.roomReplyCancel = $('room-reply-cancel');
    el.meetingOptions = $('meeting-options');
    el.meetingPurpose = $('meeting-purpose');
    el.meetingParticipants = $('meeting-participants');
    el.meetingApprovalToggle = $('meeting-approval-toggle');
    el.deskFiles = $('desk-files');
    el.roomFiles = $('room-files');
    el.collabFiles = $('collab-files');
    el.dashAiCards = $('dash-ai-cards');
    el.dashRefresh = $('dash-refresh');
    el.reviewStageList = $('review-stage-list');
    el.reviewStageCount = $('review-stage-count');
    el.reviewStageEmpty = $('review-stage-empty');
    el.workStageList = $('work-stage-list');
    el.workStageCount = $('work-stage-count');
    el.reportSummaryList = $('report-summary-list');
    el.reportSummaryEmpty = $('report-summary-empty');
    el.usageGrid = $('usage-grid');
    el.usageNote = $('usage-note');
    el.usageSync = $('usage-sync');
    el.approvalList = $('approval-list');
    el.approvalEmpty = $('approval-empty');
    el.approvalCount = $('approval-count');
    el.approvalMsg = $('approval-msg');
    el.taskBoard = $('task-board');
    el.taskBoardEmpty = $('task-board-empty');
    el.boardCount = $('board-count');
    el.auditList = $('audit-list');
    el.auditEmpty = $('audit-empty');
    el.auditCount = $('audit-count');
    el.driveGrid = $('drive-grid');
    el.driveEmpty = $('drive-empty');
    el.driveCount = $('drive-count');
    el.driveModal = $('drive-modal');
    el.driveModalClose = $('drive-modal-close');
    el.driveModalHead = $('drive-modal-head');
    el.driveModalBody = $('drive-modal-body');
    el.driveModalFoot = $('drive-modal-foot');
    el.dashAlerts = $('dash-alerts');
    el.alertUnacked = $('alert-unacked-n');
    el.alertReview = $('alert-review-n');
    el.alertApproval = $('alert-approval-n');
    el.alertCall = $('alert-call-n');
    el.alertUnanswered = $('alert-unanswered-n');
    el.mSumm = $('m-summaries');
    el.mAlertUnacked = $('m-alert-unacked-n');
    el.mAlertReview = $('m-alert-review-n');
    el.mAlertApproval = $('m-alert-approval-n');
    el.mAlertCall = $('m-alert-call-n');
    el.mAlertUnanswered = $('m-alert-unanswered-n');
    el.unansweredList = $('unanswered-list');
    el.unansweredCount = $('unanswered-count');
    el.unansweredEmpty = $('unanswered-empty');
    el.unansweredRecheck = $('unanswered-recheck');
    el.collabToReview = $('collab-to-review');
    /* 모바일 UI (2026-12-21) */
    el.mchatList = $('mchat-list');
    el.mchatRooms = $('mchat-rooms');
    el.mchatSearch = $('mchat-search');
    el.mchatEmpty = $('mchat-empty');
    el.mchatFilterToggle = $('mchat-filter-toggle');
    el.mchatFilter = $('mchat-filter');
    el.mchatFilterSummary = $('mchat-filter-summary');
    el.mchatCats = $('mchat-cats');
    el.mchatPending = $('mchat-pending');
    el.mchatSync = $('mchat-sync');
    el.mchatRefresh = $('mchat-refresh');
    el.mtabbar = $('mtabbar');
    el.mtabBtns = Array.prototype.slice.call(document.querySelectorAll('.mtab'));
    el.mtabChatBadge = $('mtab-chat-badge');
    el.mtabApprovalBadge = $('mtab-approval-badge');
    el.mchatHead = $('mchat-head');
    el.mchatBack = $('mchat-back');
    el.mchatTitle = $('mchat-title');
    el.mchatStatus = $('mchat-status');
    el.mroomFilterToggle = $('mroom-filter-toggle');
    el.roomFilter = $('room-filter');
    el.roomExtras = $('room-extras');
    el.roomPlus = $('room-plus');
    el.sheetClose = $('sheet-close');
    el.sheetReview = $('sheet-review');
    el.sheetCallCopy = $('sheet-call-copy');
    el.sheetBackdrop = $('sheet-backdrop');
    el.roomHideTest = $('room-hide-test');
    el.mchatHideTest = $('mchat-hide-test');
    el.roomMentionOnly = $('room-mention-only');
    el.mchatMentionOnly = $('mchat-mention-only');
    el.msgActSheet = $('msg-act-sheet');
    el.msgActBackdrop = $('msg-act-backdrop');
    el.msgActClose = $('msg-act-close');
    el.msgActPreview = $('msg-act-preview');
    el.msgActButtons = $('msg-act-buttons');
    el.panelApproval = $('tab-approval');
    el.mApprovalList = $('m-approval-list');
    el.mApprovalEmpty = $('m-approval-empty');
    el.mApprovalCount = $('m-approval-count');
    el.mApprovalRefresh = $('m-approval-refresh');
    el.mApprovalMsg = $('m-approval-msg');
    el.panelMore = $('tab-more');
    el.moreMenu = document.querySelector('.more-menu');
    el.moreUserName = $('more-user-name');
    el.moreUserEmail = $('more-user-email');
    el.moreGeminiBadge = $('more-gemini-badge');
    el.mLogout = $('m-logout');
    el.mgeminiBack = $('mgemini-back');
  }

  /* ------------------------------------------------------------------ 모바일 도우미 */
  function isMobileViewport() {
    try { return window.matchMedia('(max-width: 959px)').matches; }
    catch (e) { return (window.innerWidth || 1024) < 960; }
  }

  /* ------------------------------------------------------------------ 유틸 */
  function baseUrl() { return String(CFG.RELAY_BASE_URL || '').replace(/\/+$/, ''); }

  function isConfigured() {
    return missingConfig().length === 0;
  }

  function missingConfig() {
    var missing = [];
    var id = String(CFG.GOOGLE_CLIENT_ID || '');
    var url = baseUrl();
    if (!id || id.indexOf('PASTE_GOOGLE_CLIENT_ID') === 0) missing.push('GOOGLE_CLIENT_ID');
    if (!url || url.indexOf('YOUR-RELAY') !== -1) missing.push('RELAY_BASE_URL');
    return missing;
  }

  function h(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  }

  var AI_LABEL = { jiyun: '지윤 님', pickle: '피클AI', muse: '메타 뮤즈', gpt: 'GPT', gemini: '제미나이' };
  var AI_SHORT = { jiyun: '지윤', pickle: '피클', muse: '뮤즈', gpt: 'GPT', gemini: '제미나이' };
  var WORK_LABEL = { request: '업무 요청', answer: '답변', review: '검수', revision: '수정 요청', resubmit: '재제출', approved: '최종 승인' };
  var EXEC_LABEL = { auto: '자동 실행', manual_call: '수동 호출' };
  // 메시지 수명주기 배지(2026-12-21): 서버 receipt_state 와 같은 이름
  var RECEIPT_LABEL = { sent: '📨 발송됨', received: '👀 수신 확인', in_progress: '🔧 작업 시작', done: '✅ 완료' };
  var RECEIPT_SHORT = { sent: '발송됨', received: '수신 확인', in_progress: '작업 시작', done: '완료' };
  var MENTION_LABEL = { pickle: '@피클', muse: '@뮤즈', gpt: '@GPT', gemini: '@제미나이' };
  var MENTION_RE = /@(피클(?:\s?ai)?|pickle(?:ai)?|뮤즈|muse|gpt|chatgpt|제미나이|gemini)(?![A-Za-z0-9])/gi;

  function speaker(source) {
    if (source === 'pickle') return { name: '피클AI', cls: 'pickle' };
    if (source === 'gpt') return { name: 'GPT', cls: 'gpt' };
    if (source === 'gemini') return { name: '제미나이', cls: 'gemini' };
    return { name: '메타 뮤즈', cls: 'muse' };
  }

  function aiKeyOf(value) {
    var v = String(value || '').trim().toLowerCase();
    if (v === 'web' || v === 'agent-room') return 'muse';
    if (v === '제미나이') return 'gemini';
    if (v === '피클ai' || v === '피클') return 'pickle';
    if (v === '메타 뮤즈' || v === '뮤즈') return 'muse';
    if (v === '지윤' || v === '지윤 님') return 'jiyun';
    return AI_LABEL[v] ? v : '';
  }

  // 항목 작성자(요청 쪽): author_ai 가 있으면 그 값, 없으면 예전처럼 지윤 님.
  function itemAuthor(item) {
    return aiKeyOf(item && item.author_ai) || 'jiyun';
  }

  function authorBadge(key) {
    key = aiKeyOf(key) || 'jiyun';
    return h('span', 'author-badge ' + key, AI_LABEL[key] || key);
  }

  function workBadge(status) {
    var key = String(status || '');
    if (!WORK_LABEL[key]) return null;
    return h('span', 'work-badge ws-' + key, WORK_LABEL[key]);
  }

  // GPT 자동 검수 5단계 + 수동 검수 분기(2026-12-21)
  var REVIEW_STAGE_ORDER = ['검수 대기', '검수 중', '수정 중', '재검수 중', '최종 승인 대기'];
  var REVIEW_MANUAL_STAGE = 'GPT 수동 검수 대기';
  var REVIEW_STAGE_CLASS = {
    '검수 대기': 'wait', '검수 중': 'run', '수정 중': 'fix', '재검수 중': 'recheck', '최종 승인 대기': 'final',
    'GPT 수동 검수 대기': 'manual'
  };
  function reviewStageClass(stage) { return REVIEW_STAGE_CLASS[String(stage || '')] || 'wait'; }
  function reviewStageOf(item) {
    if (!item) return '';
    var st = String(item.review_stage || '').trim();
    if (REVIEW_STAGE_ORDER.indexOf(st) >= 0 || st === REVIEW_MANUAL_STAGE) return st;
    if (isMgdTaskItem(item)) {
      var meta = parseMgdTaskMeta(item);
      var m = meta ? String(meta['자동 검수'] || '').trim() : '';
      if (REVIEW_STAGE_ORDER.indexOf(m) >= 0 || m === REVIEW_MANUAL_STAGE) return m;
    }
    return '';
  }
  function reviewStageBadge(stage, prefix) {
    var st = String(stage || '').trim();
    if (REVIEW_STAGE_ORDER.indexOf(st) < 0 && st !== REVIEW_MANUAL_STAGE) return null;
    return h('span', 'review-badge rs-' + reviewStageClass(st), (prefix || '자동 검수: ') + st);
  }
  function reviewStagesFromState() {
    var out = {};
    REVIEW_STAGE_ORDER.concat([REVIEW_MANUAL_STAGE]).forEach(function (s) { out[s] = []; });
    var g = (state.syncAis || {}).gpt || {};
    var src = g.review_stages;
    if (src && typeof src === 'object') {
      Object.keys(src).forEach(function (k) {
        if (out[k] && Array.isArray(src[k])) out[k] = src[k].map(String);
      });
      var total = Object.keys(out).reduce(function (n, s) { return n + out[s].length; }, 0);
      if (total > 0) return out;
    }
    // sync-status 에 아직 없으면 피드의 MGD 업무 항목에서 보완한다
    var seen = {};
    (state.feed || []).forEach(function (i) {
      if (!i) return;
      var isTask = String(i.sync_key || '').indexOf('mgd-sheet:업무:') === 0;
      var st = reviewStageOf(i);
      if (isTask && st) seen[i.task_id || i.id] = st;
    });
    Object.keys(seen).forEach(function (tid) { if (out[seen[tid]]) out[seen[tid]].push(tid); });
    return out;
  }
  function reviewStageSummaryText() {
    var stages = reviewStagesFromState();
    var parts = [];
    REVIEW_STAGE_ORDER.concat([REVIEW_MANUAL_STAGE]).forEach(function (s) {
      if (stages[s] && stages[s].length) parts.push(s + ' ' + stages[s].length);
    });
    return parts.join(' · ');
  }

  // 비서실 공통 매뉴얼 8단계 업무 상태 + 보고 5항목(2026-12-21)
  var WORK_STAGE_ORDER = ['착수 승인 대기', '작업 중', '검수 대기', '검수 중', '수정 중', '재검수 중', '최종 승인 대기', '완료'];
  var WORK_STAGE_CLASS = {
    '착수 승인 대기': 'wait', '작업 중': 'working', '검수 대기': 'review', '검수 중': 'review', '수정 중': 'fix',
    '재검수 중': 'recheck', '최종 승인 대기': 'final', '완료': 'done'
  };
  var REPORT_SUMMARY_KEYS = ['현재 작업', '완료한 작업', '다음 작업', '문제점', '지윤의 결정이 필요한 사항'];
  function workStageOf(item) {
    if (!item) return '';
    var st = String(item.work_stage || '').trim();
    if (WORK_STAGE_ORDER.indexOf(st) >= 0) return st;
    if (isMgdTaskItem(item)) {
      var meta = parseMgdTaskMeta(item);
      var m = meta ? String(meta['업무 상태'] || '').trim() : '';
      if (WORK_STAGE_ORDER.indexOf(m) >= 0) return m;
    }
    return '';
  }
  function workStageBadge(stage) {
    var st = String(stage || '').trim();
    if (WORK_STAGE_ORDER.indexOf(st) < 0) return null;
    return h('span', 'work-stage-badge wst-' + (WORK_STAGE_CLASS[st] || 'wait'), '업무: ' + st);
  }
  function workStagesFromState() {
    var out = {};
    WORK_STAGE_ORDER.forEach(function (s) { out[s] = []; });
    var g = (state.syncAis || {}).gpt || {};
    var src = g.work_stages;
    if (src && typeof src === 'object') {
      Object.keys(src).forEach(function (k) { if (out[k] && Array.isArray(src[k])) out[k] = src[k].map(String); });
      var total = WORK_STAGE_ORDER.reduce(function (n, s) { return n + out[s].length; }, 0);
      if (total > 0) return out;
    }
    var seen = {};
    (state.feed || []).forEach(function (i) {
      if (!i) return;
      var isTask = String(i.sync_key || '').indexOf('mgd-sheet:업무:') === 0;
      var st = workStageOf(i);
      if (isTask && st) seen[i.task_id || i.id] = st;
    });
    Object.keys(seen).forEach(function (tid) { if (out[seen[tid]]) out[seen[tid]].push(tid); });
    return out;
  }
  function reportSummaryFromState() {
    var g = (state.syncAis || {}).gpt || {};
    var src = g.report_summary;
    if (!src || typeof src !== 'object') return null;
    var rows = [];
    REPORT_SUMMARY_KEYS.forEach(function (k) {
      var v = String(src[k] || '').trim();
      if (v) rows.push({ k: k, v: v });
    });
    return rows.length ? rows : null;
  }

  var SAFE_URL_RE = /^https?:\/\/[^\s]+$/i;
  function safeUrl(url) {
    var text = String(url || '').trim();
    return SAFE_URL_RE.test(text) ? text : '';
  }

  function refLinkLabel(url) {
    var u = String(url || '');
    if (/docs\.google\.com\/spreadsheets/i.test(u)) return '📊 Google Sheets 열기';
    if (/docs\.google\.com\/document/i.test(u)) return '📄 Google Docs 열기';
    if (/docs\.google\.com\/presentation/i.test(u)) return '📽 Google Slides 열기';
    if (/docs\.google\.com\/forms/i.test(u)) return '📝 Google Forms 열기';
    if (/drive\.google\.com/i.test(u)) return '📁 Google Drive 열기';
    if (/google\.com/i.test(u)) return '🔗 Google 링크 열기';
    return '🔗 참고 링크 열기';
  }

  function refLink(url) {
    var safe = safeUrl(url);
    if (!safe) return null;
    var a = h('a', 'ref-link', refLinkLabel(safe));
    a.href = safe;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = safe;
    return a;
  }

  // 항목의 4인 메타(작성자 · 대상 · 상태 · 참고 링크) 한 줄. 새 필드가 없으면 아무것도 그리지 않는다.
  function officeMeta(item, opts) {
    opts = opts || {};
    var has = item && (item.author_ai || item.target_ai || item.work_status || item.ref_url);
    if (!has) return null;
    var row = h('div', 'msg-meta');
    if (!opts.noAuthor) row.appendChild(authorBadge(itemAuthor(item)));
    if (!opts.noTarget && item.target_ai && aiKeyOf(item.target_ai)) {
      row.appendChild(h('span', 'target-chip', '→ ' + (AI_LABEL[aiKeyOf(item.target_ai)] || item.target_ai)));
    }
    if (item.work_status) {
      var wb = workBadge(item.work_status);
      if (wb) row.appendChild(wb);
    }
    var reviewStage = reviewStageOf(item);
    if (reviewStage) row.appendChild(reviewStageBadge(reviewStage));
    var workStage = workStageOf(item);
    if (workStage && workStage !== reviewStage) row.appendChild(workStageBadge(workStage));
    if (item.final_approved) row.appendChild(h('span', 'work-badge ws-approved', '✓ 최종 승인'));
    if (item.execution_mode === 'manual_call' || item.needs_user_call) row.appendChild(h('span', 'target-chip is-manual', '✋ 수동 호출'));
    var link = refLink(item.ref_url);
    if (link) row.appendChild(link);
    return row.children.length ? row : null;
  }

  // 회의 1턴 요청문에 붙은 '역할: ...' 안내줄은 사람 말풍선에서 가린다.
  function stripRoleHints(text) {
    return String(text || '')
      .split('\n')
      .filter(function (line) { return !/^\s*역할:/.test(line); })
      .join('\n')
      .trim();
  }

  // 서버가 대기 턴 message 끝에 덧붙인 중간 개입 블록은 따로 말풍선으로 그리므로 본문에서 걷어낸다.
  var INTERJECT_HEAD = '\n\n> [지윤 님 중간 개입]:';
  function stripInterjectNotes(text) {
    var t = String(text || '');
    var at = t.indexOf(INTERJECT_HEAD);
    return (at === -1 ? t : t.slice(0, at)).trim();
  }

  function parseHeader(msg) {
    var text = String(msg || '');
    var first = text.split('\n')[0] || '';
    var m = /^\[자동 회의\s*(\d+)\s*\/\s*(\d+)\]\s*주제:\s*(.*)$/.exec(first.trim());
    if (!m) return null;
    var body = text.split('\n').slice(1).join('\n').trim();
    return { turn: Number(m[1]), max: Number(m[2]), topic: m[3].trim(), body: body };
  }

  /* ------------------------------------------------------------------ 첨부 사진 */
  var MAX_ATTACH = 3;
  var IMG_MAX_SIDE = 1024;
  var IMG_QUALITY = 0.78;
  var IMG_MAX_BYTES = 500 * 1024;
  var IMG_DATA_RE = /^data:image\/(png|jpe?g|webp|gif);base64,/i;

  function validImageSrc(src) {
    return typeof src === 'string' && IMG_DATA_RE.test(src);
  }

  function dataUrlBytes(dataUrl) {
    var base64 = String(dataUrl || '').split(',')[1] || '';
    var padding = base64.slice(-2) === '==' ? 2 : (base64.slice(-1) === '=' ? 1 : 0);
    return Math.max(0, Math.floor(base64.length * 3 / 4) - padding);
  }

  function loadImageFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('사진을 읽지 못했어요.')); };
      img.src = url;
    });
  }

  // 브라우저에서 긴 변 1024px 이하·JPEG 0.78로 줄이고, 500KB를 넘으면 품질·크기를 더 낮춘다.
  async function compressImage(file) {
    var type = String(file.type || '');
    if (/svg/i.test(type)) throw new Error('SVG는 붙일 수 없어요. 사진(png·jpg)으로 붙여 주세요.');
    if (type && !/^image\//.test(type)) throw new Error('이미지 파일만 붙일 수 있어요.');
    var img = await loadImageFile(file);
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('사진 크기를 읽지 못했어요.');
    var scale = Math.min(1, IMG_MAX_SIDE / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));

    function draw(width, height) {
      var canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      return canvas;
    }

    var canvas = draw(cw, ch);
    var quality = IMG_QUALITY;
    var dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrlBytes(dataUrl) > IMG_MAX_BYTES && quality > 0.42) {
      quality = Math.round((quality - 0.08) * 100) / 100;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    while (dataUrlBytes(dataUrl) > IMG_MAX_BYTES && Math.max(cw, ch) > 320) {
      cw = Math.max(1, Math.round(cw * 0.8));
      ch = Math.max(1, Math.round(ch * 0.8));
      canvas = draw(cw, ch);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    if (dataUrlBytes(dataUrl) > IMG_MAX_BYTES) throw new Error('사진을 500KB 아래로 줄이지 못했어요.');
    var base = String(file.name || 'photo').replace(/\.[^.]+$/, '').replace(/[\x00-\x1f\x7f]/g, '').trim() || 'photo';
    if (base.length > 60) base = base.slice(0, 60);
    return { name: base + '.jpg', data_url: dataUrl };
  }

  function attachStatus(scope, text, kind) {
    if (scope === 'desk') setDeskStatus(text, kind || null);
    else if (scope === 'collab') setCollabStatus(text, kind || null);
    else if (scope === 'review') setReviewMsg(text, kind || 'error');
    else if (text) el.roomSync.textContent = text;
  }

  function renderAttach(scope) {
    var box = el[scope + 'Attach'];
    if (!box) return;
    var list = state.attach[scope] || [];
    box.innerHTML = '';
    box.hidden = !list.length && !state.attachLoading[scope];
    list.forEach(function (img, idx) {
      var chip = h('div', 'attach-chip');
      var im = document.createElement('img');
      im.src = img.data_url;
      im.alt = img.name || ('사진 ' + (idx + 1));
      chip.appendChild(im);
      var rm = h('button', 'attach-remove', '✕');
      rm.type = 'button';
      rm.dataset.removeAttach = String(idx);
      rm.setAttribute('aria-label', '첨부 사진 삭제: ' + im.alt);
      chip.appendChild(rm);
      box.appendChild(chip);
    });
    if (state.attachLoading[scope]) box.appendChild(h('div', 'attach-chip is-loading'));
  }

  /* V3.0 문서·ZIP·동영상 첨부(사진은 기존 images 로 계속) */
  var MAX_FILES = 4;
  var FILE_MAX = 1500000;
  var FILE_EXT = { md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', json: 'application/json', pdf: 'application/pdf', zip: 'application/zip', mp4: 'video/mp4', webm: 'video/webm' };

  function fileSizeText(n) {
    var size = Number(n || 0);
    if (size >= 1000000) return (size / 1000000).toFixed(1) + 'MB';
    return Math.max(1, Math.round(size / 1000)) + 'KB';
  }

  function fileIcon(f) {
    var kind = String((f && f.kind) || '');
    var name = String((f && f.name) || '').toLowerCase();
    if (kind === 'zip' || /\.zip$/.test(name)) return '🗜';
    if (kind === 'video' || /\.(mp4|webm)$/.test(name)) return '🎬';
    if (/\.pdf$/.test(name)) return '📕';
    if (/\.(md|txt)$/.test(name)) return '📝';
    if (/\.(csv|json)$/.test(name)) return '📊';
    return '📎';
  }

  function readFileAttachment(file) {
    return new Promise(function (resolve, reject) {
      var name = String(file.name || 'file');
      var ext = (name.split('.').pop() || '').toLowerCase();
      if (!FILE_EXT[ext]) {
        reject(new Error('허용하지 않는 파일이에요: ' + name + ' (md·txt·csv·json·pdf·zip·mp4·webm)'));
        return;
      }
      if (file.size > FILE_MAX) {
        reject(new Error(name + ' 은 1.5MB 이하여야 해요.'));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var kind = ext === 'zip' ? 'zip' : ((ext === 'mp4' || ext === 'webm') ? 'video' : 'doc');
        resolve({ name: name, mime: FILE_EXT[ext], kind: kind, size: file.size || 0, data_url: String(reader.result || '') });
      };
      reader.onerror = function () { reject(new Error('파일을 읽지 못했어요: ' + name)); };
      reader.readAsDataURL(file);
    });
  }

  function renderFiles(scope) {
    var box = el[scope + 'Files'];
    if (!box) return;
    var list = state.files[scope] || [];
    box.innerHTML = '';
    box.hidden = !list.length;
    list.forEach(function (f, idx) {
      var chip = h('div', 'file-chip');
      chip.appendChild(h('span', 'file-chip-ico', fileIcon(f)));
      chip.appendChild(h('span', 'file-chip-name', f.name));
      chip.appendChild(h('span', 'file-chip-size', fileSizeText(f.size)));
      var rm = h('button', 'attach-remove', '✕');
      rm.type = 'button';
      rm.dataset.removeFile = String(idx);
      rm.setAttribute('aria-label', '첨부 파일 삭제: ' + f.name);
      chip.appendChild(rm);
      box.appendChild(chip);
    });
  }

  function takeFiles(scope) {
    return (state.files[scope] || []).map(function (f) {
      return { name: f.name, data_url: f.data_url };
    });
  }

  function clearFiles(scope) {
    state.files[scope] = [];
    renderFiles(scope);
  }

  function decodeTextDataUrl(dataUrl) {
    try {
      var b64 = String(dataUrl || '').split(',')[1] || '';
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    } catch (e) { return ''; }
  }

  // 문서·ZIP·동영상 첨부를 미리보기 / 다운로드 카드로 그린다.
  function filesRow(files, extraClass) {
    var rows = (files || []).filter(function (f) { return f && f.name; });
    if (!rows.length) return null;
    var wrap = h('div', 'files-row' + (extraClass ? ' ' + extraClass : ''));
    rows.forEach(function (f) {
      var name = String(f.name);
      var kind = String(f.kind || '');
      var dataUrl = String(f.data_url || '');
      if (!dataUrl) {
        var gone = h('div', 'file-card is-pruned');
        gone.appendChild(h('span', 'file-card-ico', fileIcon(f)));
        gone.appendChild(h('span', 'file-card-name', name));
        gone.appendChild(h('span', 'file-card-size', '용량 정리로 첨부 비움'));
        wrap.appendChild(gone);
        return;
      }
      if (kind === 'video') {
        var vcard = h('div', 'file-card is-video');
        var vid = document.createElement('video');
        vid.className = 'file-video';
        vid.controls = true;
        vid.preload = 'metadata';
        vid.src = dataUrl;
        vcard.appendChild(vid);
        var vfoot = h('div', 'file-card-foot');
        vfoot.appendChild(h('span', 'file-card-ico', fileIcon(f)));
        vfoot.appendChild(h('span', 'file-card-name', name));
        vfoot.appendChild(h('span', 'file-card-size', fileSizeText(f.size)));
        vcard.appendChild(vfoot);
        wrap.appendChild(vcard);
        return;
      }
      var isText = /\.(md|txt|csv)$/i.test(name);
      if (kind === 'doc' && isText) {
        var det = document.createElement('details');
        det.className = 'file-card is-doc';
        var sum = document.createElement('summary');
        sum.appendChild(h('span', 'file-card-ico', fileIcon(f)));
        sum.appendChild(h('span', 'file-card-name', name));
        sum.appendChild(h('span', 'file-card-size', fileSizeText(f.size) + ' · 미리보기'));
        det.appendChild(sum);
        var pre = document.createElement('pre');
        pre.className = 'file-preview';
        pre.textContent = decodeTextDataUrl(dataUrl).slice(0, 6000);
        det.appendChild(pre);
        wrap.appendChild(det);
        return;
      }
      var card = h('div', 'file-card is-binary');
      card.appendChild(h('span', 'file-card-ico', fileIcon(f)));
      card.appendChild(h('span', 'file-card-name', name));
      card.appendChild(h('span', 'file-card-size', fileSizeText(f.size)));
      var link = document.createElement('a');
      link.className = 'file-download';
      link.href = dataUrl;
      link.download = name;
      link.textContent = kind === 'zip' ? '⬇ ZIP 저장' : (/\.pdf$/i.test(name) ? '⬇ PDF 열기' : '⬇ 다운로드');
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      card.appendChild(link);
      wrap.appendChild(card);
    });
    return wrap;
  }

  async function addFiles(scope, fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var imgs = files.filter(function (f) { return /^image\//.test(String(f.type || '')); });
    var docs = files.filter(function (f) { return !/^image\//.test(String(f.type || '')); });
    if (imgs.length) {
      var list = state.attach[scope];
      var room = MAX_ATTACH - list.length;
      if (room <= 0) {
        attachStatus(scope, '사진은 최대 ' + MAX_ATTACH + '장까지 붙일 수 있어요.', 'error');
      } else {
        if (imgs.length > room) {
          imgs = imgs.slice(0, room);
          attachStatus(scope, '사진은 최대 ' + MAX_ATTACH + '장까지라 ' + imgs.length + '장만 붙였어요.', 'error');
        }
        state.attachLoading[scope] = true;
        renderAttach(scope);
        for (var i = 0; i < imgs.length; i++) {
          try {
            state.attach[scope].push(await compressImage(imgs[i]));
          } catch (e) {
            attachStatus(scope, e.message || '사진을 붙이지 못했어요.', 'error');
          }
        }
        state.attachLoading[scope] = false;
        renderAttach(scope);
      }
    }
    if (docs.length) {
      var cur = state.files[scope] || (state.files[scope] = []);
      var left = MAX_FILES - cur.length;
      if (left <= 0) {
        attachStatus(scope, '파일은 최대 ' + MAX_FILES + '개까지 붙일 수 있어요.', 'error');
        return;
      }
      if (docs.length > left) {
        docs = docs.slice(0, left);
        attachStatus(scope, '파일은 최대 ' + MAX_FILES + '개까지라 ' + left + '개만 붙였어요.', 'error');
      }
      for (var j = 0; j < docs.length; j++) {
        try {
          state.files[scope].push(await readFileAttachment(docs[j]));
        } catch (e) {
          attachStatus(scope, e.message || '파일을 붙이지 못했어요.', 'error');
        }
      }
      renderFiles(scope);
    }
  }

  function takeImages(scope) {
    return (state.attach[scope] || []).map(function (img) {
      return { name: img.name, data_url: img.data_url };
    });
  }

  function clearAttach(scope) {
    state.attach[scope] = [];
    renderAttach(scope);
  }

  function imagesRow(images, extraClass) {
    var rows = (images || []).filter(function (img) { return img && validImageSrc(img.data_url); });
    if (!rows.length) return null;
    var row = h('div', 'img-row' + (extraClass ? ' ' + extraClass : ''));
    rows.forEach(function (img) {
      var name = String(img.name || '사진');
      var btn = h('button', 'img-thumb');
      btn.type = 'button';
      btn.title = name + ' · 크게 보기';
      var im = document.createElement('img');
      im.src = img.data_url;
      im.alt = name;
      im.loading = 'lazy';
      btn.appendChild(im);
      btn.addEventListener('click', function () { openLightbox(img.data_url, name); });
      row.appendChild(btn);
    });
    return row;
  }

  function openLightbox(src, name) {
    if (!el.lightbox || !validImageSrc(src)) return;
    el.lightboxImg.src = src;
    el.lightboxImg.alt = name || '사진';
    el.lightboxName.textContent = name || '';
    el.lightbox.hidden = false;
    document.body.classList.add('lightbox-open');
  }

  function closeLightbox() {
    if (!el.lightbox || el.lightbox.hidden) return;
    el.lightbox.hidden = true;
    el.lightboxImg.removeAttribute('src');
    document.body.classList.remove('lightbox-open');
  }

  /* ------------------------------------------------------------------ 세션 */
  function loadPref() {
    try {
      var raw = sessionStorage.getItem(PREF_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p.target === 'muse' || p.target === 'pickle') state.target = p.target;
        if (p.mode === 'meeting' || p.mode === 'single') state.mode = p.mode;
        if ([4, 6, 8, 10, 20].indexOf(Number(p.turns)) !== -1) state.turns = Number(p.turns);
        if ([4, 6, 10, 20].indexOf(Number(p.collabTurns)) !== -1) state.collabTurns = Number(p.collabTurns);
        if (['all', 'game', 'meeting', 'general'].indexOf(p.roomCat) !== -1) state.roomCat = p.roomCat;
        if (p.roomPendingOnly === true) state.roomPendingOnly = true;
        if (p.roomMentionOnly === true) state.roomMentionOnly = true;
        if (p.hideTest === false) state.hideTest = false;
        if (['all', 'pickle', 'muse', 'gpt', 'gemini'].indexOf(p.channel) !== -1) state.channel = p.channel;
        if (['all', 'mgd', 'ai-office'].indexOf(p.project) !== -1) state.project = p.project;
      }
    } catch (e) { /* 무시 */ }
    try {
      state.roomPinned = localStorage.getItem(PIN_KEY) || '';
      var summaryPref = localStorage.getItem(SUMMARY_KEY);
      state.summaryOpen = summaryPref === '1';
    } catch (e) { /* 무시 */ }
  }

  function savePref() {
    try {
      sessionStorage.setItem(PREF_KEY, JSON.stringify({
        target: state.target, mode: state.mode, turns: state.turns, collabTurns: state.collabTurns,
        roomCat: state.roomCat, roomPendingOnly: state.roomPendingOnly, roomMentionOnly: state.roomMentionOnly,
        hideTest: state.hideTest,
        channel: state.channel, project: state.project
      }));
    } catch (e) { /* 무시 */ }
  }

  function saveSession(token, email, name) {
    state.token = token;
    state.user = { email: email, name: name };
    try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: token, email: email, name: name })); } catch (e) { /* 무시 */ }
  }

  function restoreSession() {
    try {
      var raw = sessionStorage.getItem(TOKEN_KEY);
      if (!raw) return false;
      var s = JSON.parse(raw);
      if (!s || !s.token) return false;
      state.token = s.token;
      state.user = { email: s.email, name: s.name };
      return true;
    } catch (e) { return false; }
  }

  function clearSession() {
    state.token = null;
    state.user = null;
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* 무시 */ }
  }

  /* ------------------------------------------------------------------ API */
  function handleUnauthorized() {
    clearSession();
    stopPolling();
    showLogin('세션이 만료됐어요. 다시 로그인해 주세요.');
  }

  async function api(path, opts) {
    opts = opts || {};
    var method = opts.method || 'GET';
    var body = opts.body;

    if (window.AI_OFFICE_MOCK && typeof window.AI_OFFICE_MOCK.handle === 'function') {
      return window.AI_OFFICE_MOCK.handle(path, { method: method, body: body, state: state });
    }

    var headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = 'Bearer ' + state.token;

    var res;
    try {
      res = await fetch(baseUrl() + path, {
        method: method,
        headers: headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (e) {
      throw new Error('서버에 연결하지 못했어요. (Render가 잠들었으면 30~50초 걸릴 수 있어요)');
    }

    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }

    if (res.status === 401 && !opts.skip401) {
      handleUnauthorized();
      throw new Error('세션이 만료됐어요.');
    }
    if (!res.ok) {
      var detail = data && data.detail;
      var msg = typeof detail === 'string' ? detail : '요청을 처리하지 못했어요. (' + res.status + ')';
      var err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data || {};
  }

  /* ------------------------------------------------------------------ 로그인 화면 */
  function setLoginMessage(text, info) {
    el.loginMsg.textContent = text || '';
    el.loginMsg.className = 'login-msg' + (info ? ' is-info' : '');
  }

  function showLogin(message) {
    el.app.hidden = true;
    el.login.hidden = false;
    setLoginMessage(message || '', !message || message.indexOf('로그인') !== -1);
    if (!isConfigured()) {
      el.gsi.innerHTML = '';
      setLoginMessage('config.js 의 ' + missingConfig().join(' · ') + ' 값을 채우면 로그인 버튼이 나타나요.');
      return;
    }
    startGoogle();
  }

  var googleTries = 0;
  function startGoogle() {
    var g = window.google && window.google.accounts && window.google.accounts.id;
    if (!g) {
      googleTries += 1;
      if (googleTries < 60) setTimeout(startGoogle, 300);
      else setLoginMessage('구글 로그인 스크립트를 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    g.initialize({
      client_id: CFG.GOOGLE_CLIENT_ID,
      callback: onCredential,
      auto_select: false,
      ux_mode: 'popup',
      cancel_on_tap_outside: true
    });
    el.gsi.innerHTML = '';
    g.renderButton(el.gsi, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'signin_with',
      shape: 'pill',
      logo_alignment: 'left',
      width: 260
    });
  }

  async function onCredential(response) {
    if (!response || !response.credential) return;
    setLoginMessage('로그인 확인 중…', true);
    try {
      var data = await api('/api/auth/google', { method: 'POST', body: { id_token: response.credential }, skip401: true });
      saveSession(data.token, data.email, data.name);
      setLoginMessage('');
      enterApp();
    } catch (e) {
      setLoginMessage(e.message || '로그인하지 못했어요.');
    }
  }

  function whoLabel(user) {
    if (!user) return '';
    var name = user.name || (user.email ? String(user.email).split('@')[0] : '');
    if (user.email === 'jiyun07199@gmail.com' || /^김지윤/.test(name)) return '김지윤 · 총괄 디렉터';
    return name ? (name + ' · 총괄 디렉터') : '총괄 디렉터';
  }

  /* ------------------------------------------------------------------ 앱 진입 */
  async function enterApp() {
    el.login.hidden = true;
    el.app.hidden = false;
    el.who.textContent = whoLabel(state.user);
    applyPrefToUi();
    switchTab(state.tab, true);
    startPolling();
    refreshDesk().catch(function () { /* 아래 상태줄에서 안내 */ });
    refreshRoom().catch(function () { /* 위와 같음 */ });
    refreshCollab().catch(function () { /* 동기화 줄에서 안내 */ });
    refreshGemini().catch(function () { /* 제미나이 업무 탭 안내 */ });
    refreshDashboard().catch(function () { /* 대시보드 안내 */ });
  }

  function stopPolling() {
    Object.keys(state.timers).forEach(function (k) { clearInterval(state.timers[k]); delete state.timers[k]; });
  }

  function startPolling() {
    stopPolling();
    state.timers.desk = setInterval(function () {
      if (document.hidden || state.tab !== 'dashboard') return;
      pollDesk();
      refreshDashboard();
    }, DESK_POLL_MS);
    // 채팅방 피드는 다른 탭에 있어도 12초마다 증분(since) 확인해 '새 글 N' 배지를 띄운다.
    state.timers.room = setInterval(function () {
      if (document.hidden) return;
      pollRoom();
    }, ROOM_POLL_MS);
    state.timers.collab = setInterval(function () {
      if (document.hidden || state.tab !== 'collab') return;
      refreshCollab();
    }, COLLAB_POLL_MS);
    // 제미나이 호출 필요 배지·동기화 상태는 다른 탭에 있어도 15초마다 확인한다.
    state.timers.gemini = setInterval(function () {
      if (document.hidden) return;
      refreshGemini();
    }, 15000);
  }

  function visibleTab() { return state.tab; }

  function switchTab(tab, silent) {
    closeMsgActSheet();
    state.tab = tab;
    el.tabs.forEach(function (btn) { btn.classList.toggle('is-active', btn.dataset.tab === tab); });
    el.panelDesk.hidden = tab !== 'dashboard';
    el.panelCollab.hidden = tab !== 'collab';
    if (el.panelGemini) el.panelGemini.hidden = tab !== 'gemini';
    if (el.panelApproval) el.panelApproval.hidden = tab !== 'approval';
    if (el.panelMore) el.panelMore.hidden = tab !== 'more';
    // 협업 게시판은 PC에서 2단, 채팅방·제미나이는 PC에서 조금 넓게 보여 준다.
    if (el.phone) {
      el.phone.classList.toggle('is-wide', tab === 'collab');
      el.phone.classList.toggle('is-room', tab === 'room');
      el.phone.classList.toggle('is-gemini', tab === 'gemini');
    }
    syncMobileChatView();
    syncMobileTabbar();
    if (tab === 'dashboard') {
      if (!silent) { pollDesk(); refreshDashboard(); }
    } else if (tab === 'room') {
      if (isMobileViewport()) {
        if (state.mobile.room) { clearUnreadChannel(state.mobile.room); renderChatHeader(); }
        else renderChatList();
      } else {
        clearUnread();
      }
      if (!silent) refreshRoom();
      if (!isMobileViewport() || state.mobile.room) scrollRoomToEnd();
    } else if (tab === 'gemini') {
      refreshGemini();
    } else if (tab === 'approval') {
      if (!silent) refreshDashboard();
      renderDashboard();
    } else if (tab === 'more') {
      renderMorePanel();
    } else {
      if (!silent) refreshCollab();
    }
    updateUnreadUi();
  }

  /* --------------------------------------------------- 모바일 탭·채팅방 전환 */
  function syncMobileChatView() {
    var mobile = isMobileViewport();
    var inRoomTab = state.tab === 'room';
    var roomOpen = Boolean(state.mobile.room);
    var showList = mobile && inRoomTab && !roomOpen;
    if (el.mchatList) el.mchatList.hidden = !showList;
    if (el.panelRoom) {
      el.panelRoom.hidden = mobile ? (!inRoomTab || showList) : !inRoomTab;
    }
    if (el.app) el.app.classList.toggle('mchat-open', mobile && inRoomTab && roomOpen);
    if (el.mchatHead) el.mchatHead.hidden = !(mobile && inRoomTab && roomOpen);
    if (showList) renderChatList();
    if (mobile) {
      if (inRoomTab && roomOpen) renderChatHeader();
      syncMobileTabbar();
    }
  }

  function syncMobileTabbar() {
    if (!el.mtabBtns || !el.mtabBtns.length) return;
    var active = 'home';
    if (state.tab === 'room') active = 'chat';
    else if (state.tab === 'collab') active = 'work';
    else if (state.tab === 'approval') active = 'approval';
    else if (state.tab === 'more' || state.tab === 'gemini') active = 'more';
    el.mtabBtns.forEach(function (b) {
      var on = b.dataset.mtab === active;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function switchMobileTab(mtab) {
    closeMobileSheet();
    if (mtab === 'home') {
      state.mobile.room = null;
      switchTab('dashboard');
    } else if (mtab === 'chat') {
      state.mobile.room = null;      // 채팅 탭 기본 화면은 항상 채팅방 목록
      switchTab('room');
    } else if (mtab === 'work') {
      state.mobile.room = null;
      switchTab('collab');
    } else if (mtab === 'approval') {
      state.mobile.room = null;
      switchTab('approval');
    } else if (mtab === 'more') {
      state.mobile.room = null;
      switchTab('more');
      renderMorePanel();
    }
  }

  function openMobileRoom(channel) {
    var ch = ['all', 'pickle', 'muse', 'gpt', 'gemini'].indexOf(channel) !== -1 ? channel : 'all';
    state.mobile.room = ch;
    closeMobileSheet();
    setChannel(ch);
    switchTab('room');
    scrollRoomToEnd();
  }

  function closeMobileRoom() {
    if (!isMobileViewport()) return;
    state.mobile.room = null;
    closeMobileSheet();
    switchTab('room');
  }

  function openMobileGemini() {
    closeMobileSheet();
    state.mobile.room = null;
    switchTab('gemini');
    refreshGemini();
  }

  function renderMorePanel() {
    if (el.moreUserName) el.moreUserName.textContent = whoLabel(state.user) || '김지윤 · 총괄 디렉터';
    if (el.moreUserEmail) el.moreUserEmail.textContent = (state.user && state.user.email) || '';
    var gn = Number(state.geminiNeeds || 0);
    if (el.moreGeminiBadge) {
      el.moreGeminiBadge.hidden = gn <= 0;
      el.moreGeminiBadge.textContent = String(gn);
    }
  }

  /* --------------------------------------------------- + 액션 시트 (모바일 입력창) */
  function setMobileSheet(open) {
    if (open) closeMsgActSheet();
    state.mobile.sheetOpen = Boolean(open);
    if (el.roomForm) el.roomForm.classList.toggle('is-sheet-open', state.mobile.sheetOpen);
    if (el.roomPlus) el.roomPlus.setAttribute('aria-expanded', state.mobile.sheetOpen ? 'true' : 'false');
    if (el.sheetBackdrop) el.sheetBackdrop.hidden = !state.mobile.sheetOpen;
  }

  function closeMobileSheet() {
    if (state.mobile.sheetOpen) setMobileSheet(false);
  }

  /* ------------------------------------------------------------------ 설정 반영 */
  function applyPrefToUi() {
    setActive(el.targetChips, 'target', state.target);
    setActive(el.roomTargetChips, 'target', state.target);
    setModeUi();
    updateRoomHint();
    syncReviewUi();
    syncChannelUi();
    syncProjectUi();
    syncReplyBar();
  }

  function setActive(container, attr, value) {
    if (!container) return;
    Array.prototype.forEach.call(container.children, function (btn) {
      btn.classList.toggle('is-active', btn.dataset[attr] === value);
    });
  }

  function setModeUi() {
    Array.prototype.forEach.call(document.querySelectorAll('.mode'), function (btn) {
      btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
    });
    el.turnPills.hidden = state.mode !== 'meeting';
    if (el.meetingOptions) el.meetingOptions.hidden = state.mode !== 'meeting';
    setActive(el.turnPills, 'turns', String(state.turns));
    el.roomTargetChips.hidden = state.mode === 'meeting';
    setActive(el.collabTurns, 'turns', String(state.collabTurns));
    updateRoomHint();
  }

  function updateRoomHint() {
    var ch = state.channel !== 'all' ? (' · 📍' + (CHANNEL_LABEL[state.channel] || state.channel)) : '';
    if (state.mode === 'meeting') {
      el.roomHint.textContent = '🤝 자동 회의 · ' + state.turns + '턴' + ch;
    } else {
      el.roomHint.textContent = '💬 1회 질문 · ' + (AI_LABEL[state.target] || '피클AI') + ch;
    }
  }

  /* ------------------------------------------------------------------ 비서실 지시 */
  function sourceForTarget(target) { return target === 'pickle' ? 'pickle' : 'web'; }

  function setDeskStatus(text, kind) {
    if (!text) { el.deskStatus.hidden = true; el.deskStatus.textContent = ''; return; }
    el.deskStatus.hidden = false;
    el.deskStatus.className = 'status' + (kind ? ' is-' + kind : '');
    el.deskStatus.textContent = text;
  }

  // 항목 하나의 상태: 대기중 → 해결됨 → 중지됨 → 답변완료 순으로 본다.
  function itemStatus(item) {
    if (item.status === 'pending') return 'pending';
    if (item.resolved === true) return 'resolved';
    if (item.stopped) return 'stopped';
    return 'answered';
  }

  function renderDesk() {
    el.deskList.innerHTML = '';
    var rows = state.desk;
    el.deskEmpty.hidden = rows.length > 0;
    rows.forEach(function (item) {
      var author = itemAuthor(item);
      var sp = speaker(item.source);
      var whoText = author === 'jiyun'
        ? sp.name
        : ((AI_LABEL[author] || author) + ' → ' + (item.target_ai ? (AI_LABEL[aiKeyOf(item.target_ai)] || item.target_ai) : sp.name));
      var li = h('li', 'desk-item' + (item.resolved === true ? ' is-resolved' : ''));
      var top = h('div', 'desk-item-top');
      top.appendChild(h('span', 'desk-item-who', whoText));
      var right = h('div', 'desk-item-right');
      right.appendChild(statusBadge(itemStatus(item)));
      right.appendChild(h('span', 'desk-item-time', fmtTime(item.created_at)));
      var resolved = item.resolved === true;
      var resBtn = h('button', 'resolve-btn' + (resolved ? ' is-on' : ''), resolved ? '되돌리기' : '해결됨');
      resBtn.type = 'button';
      resBtn.dataset.deskResolve = item.id;
      resBtn.setAttribute('aria-pressed', resolved ? 'true' : 'false');
      resBtn.title = resolved ? '해결됨을 되돌려요' : '해결됨으로 표시해요';
      right.appendChild(resBtn);
      top.appendChild(right);
      li.appendChild(top);

      var meta = officeMeta(item, { noAuthor: true, noTarget: true });
      if (meta) li.appendChild(meta);

      var msg = item.meeting_id ? (parseHeader(item.message) || {}).body || item.message : item.message;
      li.appendChild(h('div', 'desk-item-msg', stripResumeContext(msg)));
      var reqImgs = imagesRow(item.images);
      if (reqImgs) li.appendChild(reqImgs);

      if (item.stopped) {
        var stopRow = h('div');
        stopRow.appendChild(h('span', 'badge-stop', '🛑 사용자가 중지함'));
        li.appendChild(stopRow);
      } else if (item.reply) {
        var replyBox = h('div', 'desk-item-reply', item.reply);
        var replyImgs = imagesRow(item.reply_images);
        if (replyImgs) replyBox.appendChild(replyImgs);
        li.appendChild(replyBox);
      }
      el.deskList.appendChild(li);
      // 화면에 보이는 지시·답변은 '안 읽음'으로 세지 않는다(채팅방 배지 중복 알림 방지).
      markSeen(item);
      if (state.unread[item.id]) delete state.unread[item.id];
    });
    updateUnreadUi();
  }

  function mergeItems(list, incoming) {
    var map = {};
    list.forEach(function (i) { map[i.id] = i; });
    incoming.forEach(function (i) { map[i.id] = Object.assign({}, map[i.id] || {}, i); });
    var merged = Object.keys(map).map(function (k) { return map[k]; });
    merged.sort(function (a, b) { return String(a.created_at).localeCompare(String(b.created_at)); });
    return merged;
  }

  async function refreshDesk() {
    var data = await api('/api/agent-chat/feed?limit=60');
    var items = (data.items || []).filter(function (i) { return !i.meeting_id && projectMatch(i); });
    state.desk = items.slice().reverse().slice(0, 8);
    renderDesk();
    autoAckDesk();
    if (state.pendingId) {
      var found = items.filter(function (i) { return i.id === state.pendingId; })[0];
      if (found && found.stopped) {
        setDeskStatus('요청을 중지했어요.', null);
        state.pendingId = null;
      } else if (found && found.reply) {
        setDeskStatus('답변이 도착했어요.', null);
        state.pendingId = null;
      } else if (found) {
        setDeskStatus('답변을 기다리는 중이에요. 12초마다 확인해요.', 'wait');
      }
    }
  }

  async function pollDesk() {
    try {
      var data = await api('/api/muse-chat/replies?limit=50');
      var answers = data.items || [];
      var touched = answers.filter(function (a) {
        return state.desk.some(function (d) { return d.id === a.id && d.reply !== a.reply; });
      });
      if (touched.length) {
        state.desk = mergeItems(state.desk, answers).filter(function (i) { return !i.meeting_id; }).reverse().slice(0, 8);
        renderDesk();
      }
      autoAckDesk();
      if (state.pendingId && answers.some(function (a) { return a.id === state.pendingId; })) {
        setDeskStatus('답변이 도착했어요.', null);
        state.pendingId = null;
      }
      if (state.tab === 'dashboard') {
        el.roomSync.textContent = '지시 · ' + fmtTime(new Date().toISOString()) + ' 확인';
      }
    } catch (e) {
      if (e.status === 429) setDeskStatus('요청이 너무 잦아요. 잠시 뒤 다시 확인할게요.', 'error');
    }
  }

  function autoAckDesk() {
    var ids = state.desk.filter(function (i) {
      return i.reply && !i.acked && !state.acked[i.id];
    }).map(function (i) { return i.id; });
    if (!ids.length) return;
    ids.forEach(function (id) { state.acked[id] = true; });
    api('/api/muse-chat/ack', { method: 'POST', body: { ids: ids } }).catch(function () {
      ids.forEach(function (id) { delete state.acked[id]; });
    });
  }

  async function sendDesk() {
    var text = el.deskInput.value.trim();
    var images = takeImages('desk');
    if (state.attachLoading.desk) {
      setDeskStatus('사진을 줄이는 중이에요. 잠시 뒤 다시 보내 주세요.', 'wait');
      return;
    }
    if (!text) {
      if (images.length) setDeskStatus('사진과 함께 보낼 내용을 적어 주세요.', 'error');
      return;
    }
    if (state.busy) return;
    state.busy = true;
    var button = el.deskForm.querySelector('.send-btn');
    button.disabled = true;
    try {
      var mentioned = mentionTarget(text);
      var effTarget = mentioned || state.target;
      var directAi = (effTarget === 'gpt' || effTarget === 'gemini') ? effTarget : '';
      var files = takeFiles('desk');
      var payload = directAi
        ? { message: text, source: directAi, meeting_turns: 1, author_ai: 'jiyun', target_ai: directAi, work_status: 'request' }
        : { message: text, source: sourceForTarget(effTarget), target_ai: effTarget, meeting_turns: 1 };
      payload.client_msg_id = 'ui-desk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      if (state.project !== 'all') payload.project_id = state.project;
      if (images.length) payload.images = images;
      if (files.length) payload.files = files;
      var res = await api('/api/muse-chat/send', {
        method: 'POST',
        body: payload
      });
      el.deskInput.value = '';
      clearAttach('desk');
      clearFiles('desk');
      state.pendingId = directAi ? null : res.item.id;
      state.desk = [res.item].concat(state.desk).slice(0, 8);
      markSeen(res.item);
      renderDesk();
      setDeskStatus(
        directAi
          ? ('요청을 남겼어요 · ' + AI_LABEL[directAi] + '가 피드에서 확인해요.')
          : '지시를 보냈어요. 답변을 기다리는 중이에요. 12초마다 확인해요.',
        directAi ? null : 'wait'
      );
      refreshRoom().catch(function () { /* 무시 */ });
      refreshGemini().catch(function () { /* 무시 */ });
    } catch (e) {
      setDeskStatus(e.message || '보내지 못했어요.', 'error');
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ 에이전트 채팅방 */
  function mineBubble(item) {
    var header = parseHeader(item.message);
    var text = stripInterjectNotes(stripResumeContext(stripRoleHints(header ? header.body : item.message)));
    var wrap = h('div', 'msg-row mine');
    if (item.meeting_id && header && topicDiffers(header.topic, text)) {
      var topic = h('div', 'topic-line');
      topic.appendChild(document.createTextNode('주제 · '));
      topic.appendChild(h('b', null, header.topic));
      wrap.appendChild(topic);
    }
    var bubble = h('div', 'bubble mine');
    appendMentionText(bubble, text);
    var reqImgs = imagesRow(item.images);
    if (reqImgs) bubble.appendChild(reqImgs);
    var reqFiles = filesRow(item.files);
    if (reqFiles) bubble.appendChild(reqFiles);
    wrap.appendChild(bubble);
    return wrap;
  }

  // 주제가 요청문에서 그대로 뽑힌 경우(같은 말 반복)에는 주제 줄을 따로 그리지 않는다.
  function topicDiffers(topic, text) {
    var t = String(topic || '').replace(/\s+/g, ' ').trim();
    var b = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return false;
    return b.indexOf(t) !== 0;
  }

  function theirsBubble(item) {
    var sp = speaker(item.source);
    var wrap = h('div', 'msg-row theirs');
    wrap.appendChild(h('div', 'msg-name', sp.name));
    var bubble = h('div', 'bubble ' + sp.cls);
    appendMentionText(bubble, item.reply || '');
    var replyImgs = imagesRow(item.reply_images);
    if (replyImgs) bubble.appendChild(replyImgs);
    var replyFiles = filesRow(item.reply_files);
    if (replyFiles) bubble.appendChild(replyFiles);
    wrap.appendChild(bubble);
    return wrap;
  }

  function relayBadge(item) {
    var sp = speaker(item.source);
    var max = item.max_turns || (parseHeader(item.message) || {}).max || 0;
    var n = item.turn_index || (parseHeader(item.message) || {}).turn || 0;
    var done = item.status === 'done';
    var last = done && Number(item.turns_left) === 0;
    var text;
    var cls = 'relay-badge';
    if (item.stopped) {
      return h('div', 'relay-badge is-stopped', '🛑 회의 ' + n + '/' + max + ' · 사용자가 중지');
    }
    if (last) {
      text = '🤝 회의 ' + n + '/' + max + ' · 회의 종료';
      cls += ' is-end';
    } else if (done) {
      text = '🤝 회의 ' + n + '/' + max + ' · ' + sp.name + ' 답변 도착';
      cls += ' is-done';
    } else {
      text = '🤝 회의 ' + n + '/' + max + ' · ' + sp.name + '에게 전달 중';
    }
    return h('div', cls, text);
  }

  // 중지된 항목은 답변 대신 '중지됨' 한 줄로 보여 준다.
  function stoppedNote(item) {
    var header = parseHeader(item.message);
    var max = item.max_turns || (header || {}).max || 0;
    var n = item.turn_index || (header || {}).turn || 0;
    var text = item.meeting_id
      ? '🛑 회의 ' + n + '/' + max + ' 중지됨 · 다음 턴은 오지 않아요'
      : '🛑 답변을 기다리다 중지했어요';
    return h('div', 'stopped-note', text);
  }

  /* ------------------------------------------------------------------ 주제 분류 · 스레드(안건) */
  // 자동 분류: 회의·게시판(meeting_id·board) → 자동 회의, 게임 검수 키워드가 있는 1회 질문 → 게임 검수, 나머지 → 일반·기타.
  var GAME_RE = /(백화점|계산대|캐셔|POS|스캔|패치|커밋|빌드|NPC|부티크|진열|타임세일|매장|게임|3D|Phase|검수|DAY\s*1|인벤토리|재고|영수증|바코드|매대|시뮬레이터|쇼핑몰)/i;
  var CAT_LABEL = { all: '전체', game: '게임 검수', meeting: '자동 회의', general: '일반·기타' };
  var STATUS_LABEL = { pending: '대기중', answered: '답변완료', resolved: '해결됨', stopped: '중지됨', posted: '등록됨' };
  var STATUS_PREFIX = { resolved: '✓ ' };

  function fmtWhen(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    if (sameDay) return hh + ':' + mm;
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm;
  }

  // 서버 시각(초 단위 ISO)에서 deltaMs 만큼 옮긴 ISO 문자열. since 경계에서 새 글이 빠지지 않게 2초 여유를 둔다.
  function shiftIso(iso, deltaMs) {
    var d = new Date(iso || new Date().toISOString());
    if (isNaN(d.getTime())) d = new Date();
    return new Date(d.getTime() + deltaMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function interjectionText(item) {
    return (Array.isArray(item.interjections) ? item.interjections : [])
      .map(function (row) { return String((row && row.text) || ''); }).join(' ');
  }

  function itemSearchText(item) {
    return [item.topic || '', item.message || '', item.reply || '', interjectionText(item), item.task_id || '', item.quoted_text || '', item.ref_url || ''].join(' ');
  }

  function channelOf(item) { return String((item && item.channel) || 'all'); }
  function channelMatchesItem(item) {
    if (state.channel === 'all') return true;
    return channelOf(item) === state.channel;
  }

  function safeProject(value) {
    var v = String(value || '').toLowerCase();
    if (v === 'mgd' || v === 'ai-office') return v;
    return 'all';
  }

  function projectMatch(item) {
    var wanted = state.project;
    if (!wanted || wanted === 'all') return true;
    var pid = safeProject(item && item.project_id);
    if (wanted === 'ai-office') return pid === 'ai-office' || pid === 'all';
    return pid === wanted;
  }

  function mentionTarget(text) {
    var m = /@(피클(?:ai)?|pickle|뮤즈|muse|gpt|chatgpt|제미나이|gemini)/i.exec(String(text || ''));
    if (!m) return '';
    var v = m[1].toLowerCase();
    if (v === '피클' || v === '피클ai' || v === 'pickle') return 'pickle';
    if (v === '뮤즈' || v === 'muse') return 'muse';
    if (v === 'gpt' || v === 'chatgpt') return 'gpt';
    return 'gemini';
  }

  function threadKindOf(item) {
    if (item.board) return 'board';
    if (item.meeting_id) return 'meeting';
    if (GAME_RE.test(itemSearchText(item))) return 'game';
    return 'single';
  }

  function threadKeyOf(item) {
    var kind = threadKindOf(item);
    if (kind === 'board') return 'board:' + String(item.board);
    if (kind === 'meeting') return 'meeting:' + String(item.meeting_id);
    if (kind === 'game') return 'folder:game';
    return 'single:' + String(item.id);
  }

  // 스레드 상태: 대기중(답변 대기) → 해결됨 → 중지됨 → 답변완료
  function threadStatusOf(t) {
    if (t.items.some(function (i) { return i.status === 'pending'; })) return 'pending';
    if (t.items.some(function (i) { return i.resolved === true; })) return 'resolved';
    if (t.items.every(function (i) { return i.stopped === true; })) return 'stopped';
    if (t.items.every(function (i) { return i.status === 'done' && !i.reply; })) return 'posted';
    return 'answered';
  }

  function threadTitleOf(t) {
    var first = t.items[0] || {};
    if (t.kind === 'game') return '백화점 3D 게임 검수';
    if (t.kind === 'board') return String(first.board || '협업 게시판');
    if (t.kind === 'meeting') {
      var topic = '';
      for (var i = t.items.length - 1; i >= 0 && !topic; i--) topic = String(t.items[i].topic || '').trim();
      if (!topic) { var hd = parseHeader(first.message); topic = (hd && hd.topic) || ''; }
      return topic || '자동 회의';
    }
    var raw = stripRoleHints(stripResumeContext(String(first.message || '')));
    var line = raw.split('\n').map(function (l) { return l.trim(); }).filter(Boolean)[0] || '질문';
    return summarize(oneLine(line), 44);
  }

  function threadKickerOf(t) {
    if (t.kind === 'board') return '🗂 협업 게시판';
    if (t.kind === 'meeting') return '🤝 자동 회의';
    if (t.kind === 'game') return '🎮 게임 검수';
    return '💬 1회 질문';
  }

  function threadMetaOf(t) {
    var last = t.items[t.items.length - 1] || {};
    var when = fmtWhen(t.lastAt);
    if (t.kind === 'meeting') {
      var max = Number(last.max_turns) || Number((t.items[0] || {}).max_turns) || 0;
      var pendingItem = t.items.filter(function (i) { return i.status === 'pending'; })[0];
      var text;
      if (pendingItem) {
        text = (Number(pendingItem.turn_index) || 0) + '/' + max + '턴 · ' + speaker(pendingItem.source).name + ' 답변 대기';
      } else if (t.status === 'stopped') {
        text = (Number(last.turn_index) || 0) + '/' + max + '턴에서 중지';
      } else {
        text = max + '턴 회의';
      }
      return [text, when].filter(Boolean).join(' · ');
    }
    if (t.kind === 'board' || t.kind === 'game') return [t.items.length + '건', when].filter(Boolean).join(' · ');
    return when;
  }

  function buildThreads(items) {
    var map = {};
    var list = [];
    (items || []).forEach(function (item) {
      var key = threadKeyOf(item);
      var t = map[key];
      if (!t) {
        t = map[key] = { key: key, kind: threadKindOf(item), items: [] };
        list.push(t);
      }
      t.items.push(item);
    });
    list.forEach(function (t) {
      t.items.sort(function (a, b) { return String(a.created_at || '').localeCompare(String(b.created_at || '')); });
      t.title = threadTitleOf(t);
      t.status = threadStatusOf(t);
      t.lastAt = '';
      t.items.forEach(function (i) {
        var at = String(i.replied_at || i.created_at || '');
        if (at > t.lastAt) t.lastAt = at;
      });
      t.cat = t.kind === 'meeting' || t.kind === 'board' ? 'meeting' : (t.kind === 'game' ? 'game' : 'general');
    });
    list.sort(function (a, b) { return String(a.lastAt).localeCompare(String(b.lastAt)); });
    return list;
  }

  function catCounts(threads) {
    var counts = { all: threads.length, game: 0, meeting: 0, general: 0, pending: 0 };
    threads.forEach(function (t) {
      if (counts[t.cat] !== undefined) counts[t.cat] += 1;
      if (t.status === 'pending') counts.pending += 1;
    });
    return counts;
  }

  // 테스트·시험 기록 판별: 실제 업무 대화와 섞이지 않게 기본 숨김(필터에서 보기 가능). 서버 데이터는 지우지 않는다.
  function isTestItem(item) {
    var msg = String((item && item.message) || '').trim();
    var topic = String((item && item.topic) || '');
    var head = msg.split('\n')[0] || '';
    if (/^\[시험(\s|\]|$)/.test(msg)) return true;            // [시험 종료 · 시트 원복됨] 등
    if (/^\[(테스트|E2E|QA|검증용)(\s|\]|-)/i.test(msg)) return true;
    if (/회의실 연결 시험/.test(msg)) return true;                // 관리실 시트 동기화 연결 시험 글
    if (/SYNCTEST|E2E-TEST/i.test(head + ' ' + topic)) return true;
    return false;
  }

  function isTestThread(t) {
    return Boolean(t && t.items && t.items.length) && t.items.every(isTestItem);
  }

  function threadMatches(t, words) {
    var hay = [t.title, threadKickerOf(t)]
      .concat(t.items.map(itemSearchText))
      .concat(t.items.map(function (i) { return speaker(i.source).name; }))
      .join('\n').toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function filteredThreads(threads) {
    var q = state.roomQuery.trim().toLowerCase();
    var words = q ? q.split(/\s+/).filter(Boolean) : [];
    return threads.filter(function (t) {
      if (state.hideTest && isTestThread(t)) return false;
      if (state.roomCat !== 'all' && t.cat !== state.roomCat) return false;
      if (state.roomPendingOnly && t.status !== 'pending') return false;
      if (state.roomMentionOnly && !t.items.some(function (i) { return mentionsOf(i).length > 0; })) return false;
      // V3.0: 채널(전체 회의실 vs AI별 개별 방) · 프로젝트 필터
      if (state.channel !== 'all') {
        var inChannel = t.items.some(function (i) { return channelOf(i) === state.channel; });
        if (!inChannel) return false;
      }
      if (state.project !== 'all') {
        var inProject = t.items.some(function (i) { return projectMatch(i); });
        if (!inProject) return false;
      }
      if (words.length && !threadMatches(t, words)) return false;
      return true;
    });
  }

  // 지금 필터·검색으로 이 항목의 스레드가 보이는지(보낸 직후 확인용).
  function showsThread(item) {
    var key = threadKeyOf(item);
    return filteredThreads(buildThreads(state.feed)).some(function (t) {
      return t.key === key || t.items.some(function (i) { return i.id === item.id; });
    });
  }

  // 해결됨으로 표시한 스레드는 기본으로 접어 둔다. 펼침/접힘을 손으로 바꾼 적이 있으면 그걸 따른다.
  function isThreadOpen(t) {
    var explicit = state.roomOpen[t.key];
    if (explicit !== undefined) return Boolean(explicit);
    return t.status !== 'resolved';
  }

  function statusBadge(status) {
    var label = STATUS_LABEL[status] || status;
    return h('span', 'status-badge is-' + status, (STATUS_PREFIX[status] || '') + label);
  }

  function threadPreview(t) {
    for (var i = t.items.length - 1; i >= 0; i--) {
      var it = t.items[i];
      if (it.reply && !it.stopped) return speaker(it.source).name + ' · ' + summarize(oneLine(it.reply), 90);
    }
    var last = t.items[t.items.length - 1];
    if (!last) return '';
    if (last.stopped) return '🛑 중지됨 · ' + summarize(oneLine(stripRoleHints(stripResumeContext(String(last.message || '')))), 80);
    return summarize(oneLine(stripRoleHints(stripResumeContext(String(last.message || '')))), 80);
  }

  // 항목 하나를 말풍선 묶음으로: 기존 채팅방 말풍선 모양(내 말풍선·상대 말풍선·중계 배지·중지 안내)을 그대로 쓴다.
  // GPT·제미나이 등 다른 AI 가 작성자가 되어 남긴 글(말풍선 왼쪽 · AI 색)
  function authorBubble(item) {
    var key = itemAuthor(item);
    var sp = speaker(key);
    var wrap = h('div', 'msg-row theirs');
    wrap.appendChild(h('div', 'msg-name', sp.name));
    var bubble = h('div', 'bubble ' + sp.cls);
    appendMentionText(bubble, String(item.message || ''));
    var reqImgs = imagesRow(item.images);
    if (reqImgs) bubble.appendChild(reqImgs);
    var reqFiles = filesRow(item.files);
    if (reqFiles) bubble.appendChild(reqFiles);
    wrap.appendChild(bubble);
    return wrap;
  }

  // 항목의 확장 메타: 공지·고정·긴급·답장·인용·업무ID · @멘션 · 메시지 수명주기(발송→수신→작업 시작→완료)
  function itemExtras(item) {
    var row = h('div', 'item-extras');
    if (isTestItem(item)) row.appendChild(h('span', 'extra-badge is-test', '🧪 테스트'));
    if (item.is_announcement) row.appendChild(h('span', 'extra-badge is-announce', '📢 공지'));
    if (item.pinned) row.appendChild(h('span', 'extra-badge is-pinned', '📌 고정'));
    if (item.priority === 'urgent') row.appendChild(h('span', 'extra-badge is-urgent', '🔥 긴급'));
    mentionsOf(item).forEach(function (m) {
      row.appendChild(h('span', 'extra-badge is-mention', MENTION_LABEL[m] || ('@' + m)));
    });
    var life = String(item.receipt_state || '');
    if (RECEIPT_LABEL[life] && (item.target_ai || item.status === 'pending' || life === 'received' || life === 'in_progress')) {
      row.appendChild(receiptBadge(life));
    }
    if (item.recheck_count) row.appendChild(h('span', 'extra-badge is-recheck', '🔁 재확인 ' + item.recheck_count + '회'));
    if (item.task_id) {
      var tid = h('button', 'extra-badge is-task id-chip-btn', '업무ID ' + item.task_id);
      tid.type = 'button';
      tid.dataset.openItem = item.id;
      tid.title = '연결된 채팅 스레드 보기';
      row.appendChild(tid);
    }
    if (item.reply_to) {
      var rp = h('span', 'extra-badge is-reply', '↩ 답장');
      rp.title = '답장 대상: ' + item.reply_to;
      row.appendChild(rp);
    }
    if (item.quoted_text) {
      var q = h('div', 'quote-box', '❝ ' + item.quoted_text);
      row.appendChild(q);
    }
    return row.children.length ? row : null;
  }

  // 항목 액션(답장·인용·고정·공지·이력) — 1회 글(회의 중계 턴 제외)
  function itemActions(item) {
    var row = h('div', 'item-actions');
    function add(cls, act, label, title) {
      var b = h('button', 'item-act ' + cls, label);
      b.type = 'button';
      b.dataset.act = act;
      b.dataset.id = item.id;
      if (title) b.title = title;
      row.appendChild(b);
    }
    add('', 'reply', '↩ 답장', '이 글에 답장하기');
    add('', 'quote', '❝ 인용', '이 글을 인용해서 보내기');
    add(item.pinned ? 'is-on' : '', 'pin', item.pinned ? '📌 고정됨' : '📌 고정', '상단 고정 토글');
    add(item.is_announcement ? 'is-on' : '', 'announce', item.is_announcement ? '📢 공지됨' : '📢 공지', '전체 공지 토글');
    add('', 'audit', '🕘 이력', '변경 이력 보기');
    // 모바일: 답장·인용·고정·공지·이력은 이 ⋮ 더보기(또는 메시지 길게 누르기)에서 연다.
    var more = h('button', 'item-act item-act-more mobile-only', '⋮');
    more.type = 'button';
    more.dataset.msgMore = item.id;
    more.title = '메시지 더보기';
    more.setAttribute('aria-label', '메시지 더보기');
    more.setAttribute('aria-haspopup', 'dialog');
    row.appendChild(more);
    return row;
  }

  // 모바일 메시지 액션 시트(⋮ 또는 길게 누르기): 답장·인용·고정·공지·이력
  function openMsgActSheet(item) {
    if (!item || !el.msgActSheet) return;
    if (state.mobile.sheetOpen) setMobileSheet(false);
    state.mobile.msgAct = item.id;
    state.mobile.msgActOpenedAt = Date.now();
    if (el.msgActPreview) {
      var raw = item.reply && item.status === 'done' ? item.reply : item.message;
      el.msgActPreview.textContent = summarize(oneLine(stripRoleHints(String(raw || ''))), 80);
    }
    if (el.msgActButtons) {
      el.msgActButtons.innerHTML = '';
      var acts = [
        ['reply', '↩ 답장', false],
        ['quote', '❝ 인용', false],
        ['pin', item.pinned ? '📌 고정됨' : '📌 고정', Boolean(item.pinned)],
        ['announce', item.is_announcement ? '📢 공지됨' : '📢 공지', Boolean(item.is_announcement)],
        ['audit', '🕘 이력', false]
      ];
      acts.forEach(function (a) {
        var b = h('button', 'msg-act-btn' + (a[2] ? ' is-on' : ''), a[1]);
        b.type = 'button';
        b.dataset.msgAct = a[0];
        b.dataset.id = item.id;
        el.msgActButtons.appendChild(b);
      });
    }
    el.msgActSheet.hidden = false;
    if (el.msgActBackdrop) el.msgActBackdrop.hidden = false;
  }

  function closeMsgActSheet() {
    state.mobile.msgAct = null;
    if (el.msgActSheet) el.msgActSheet.hidden = true;
    if (el.msgActBackdrop) el.msgActBackdrop.hidden = true;
  }

  function runItemAction(actItem, act) {
    if (!actItem) return;
    if (act === 'reply' || act === 'quote') startReply(actItem, act);
    else if (act === 'pin') toggleItemFlag(actItem.id, 'pinned');
    else if (act === 'announce') toggleItemFlag(actItem.id, 'is_announcement');
    else if (act === 'audit') openAuditModal(actItem);
  }

  function decisionBlock(item) {
    if (!item.decision_summary && !(item.action_items && item.action_items.length)) return null;
    var box = h('div', 'decision-box');
    box.appendChild(h('div', 'decision-title', '🤝 회의 최종 결론'));
    if (item.decision_summary) box.appendChild(h('div', 'decision-summary', item.decision_summary));
    (item.action_items || []).forEach(function (a) {
      var row = h('div', 'decision-item');
      row.appendChild(h('span', 'decision-who', a.assignee_label || AI_LABEL[a.assignee] || a.assignee || '전체'));
      row.appendChild(h('span', 'decision-what', a.item || ''));
      box.appendChild(row);
    });
    if (item.needs_approval && !item.final_approved) box.appendChild(h('div', 'decision-note', '승인함에서 지윤 님 최종 승인을 기다리고 있어요.'));
    return box;
  }

  function itemNodes(item) {
    var nodes = [];
    var isRelay = Boolean(item.meeting_id) && Number(item.turn_index) > 1;
    var author = itemAuthor(item);
    var interjections = Array.isArray(item.interjections) ? item.interjections : [];
    function pushInterjections() {
      interjections.forEach(function (row) {
        var text = String((row && row.text) || '').trim();
        if (!text) return;
        var wrap = h('div', 'msg-row mine');
        var bubble = h('div', 'bubble interject', '💬 중간 개입: ' + text);
        var rowImgs = imagesRow(row && row.images);
        if (rowImgs) bubble.appendChild(rowImgs);
        wrap.appendChild(bubble);
        nodes.push(wrap);
      });
    }
    if (item.stopped && isRelay) {
      nodes.push(relayBadge(item));
    } else if (item.stopped) {
      var smeta = officeMeta(item);
      if (smeta) nodes.push(smeta);
      var sextras = itemExtras(item);
      if (sextras) nodes.push(sextras);
      nodes.push(author === 'jiyun' ? mineBubble(item) : authorBubble(item));
      pushInterjections();
      nodes.push(stoppedNote(item));
    } else if (isRelay) {
      nodes.push(relayBadge(item));
      pushInterjections();
      if (item.reply) nodes.push(theirsBubble(item));
      else if (item.status === 'pending') nodes.push(h('div', 'waiting', '답변을 기다리는 중…'));
    } else {
      var meta = officeMeta(item);
      if (meta) nodes.push(meta);
      var extras = itemExtras(item);
      if (extras) nodes.push(extras);
      var ownBub = author === 'jiyun' ? mineBubble(item) : authorBubble(item);
      ownBub.dataset.itemId = item.id;
      nodes.push(ownBub);
      pushInterjections();
      if (item.reply) {
        var replyBub = theirsBubble(item);
        replyBub.dataset.itemId = item.id;
        nodes.push(replyBub);
      }
      else if (item.status === 'pending') nodes.push(h('div', 'waiting', '답변을 기다리는 중…'));
      if (!item.meeting_id) nodes.push(itemActions(item));
      var dec = decisionBlock(item);
      if (dec) nodes.push(dec);
    }
    return nodes;
  }

  function threadCard(t) {
    var open = isThreadOpen(t);
    var card = h('article', 'thread' + (open ? '' : ' is-collapsed'));
    card.dataset.thread = t.key;
    card.dataset.cat = t.cat;
    card.dataset.status = t.status;

    var head = h('div', 'thread-head');
    var main = h('button', 'thread-main');
    main.type = 'button';
    main.dataset.threadToggle = t.key;
    main.setAttribute('aria-expanded', open ? 'true' : 'false');
    main.title = t.title;
    main.appendChild(h('span', 'thread-caret', open ? '▾' : '▸'));
    var title = h('span', 'thread-title');
    title.appendChild(h('span', 'thread-kicker', threadKickerOf(t)));
    title.appendChild(h('span', 'thread-name', t.title));
    main.appendChild(title);
    head.appendChild(main);

    var sub = h('div', 'thread-sub');
    sub.appendChild(statusBadge(t.status));
    sub.appendChild(h('span', 'thread-meta', threadMetaOf(t)));
    var pinned = state.roomPinned === t.key;
    var pin = h('button', 'pin-btn' + (pinned ? ' is-on' : ''), pinned ? '📌 고정됨' : '📌 고정');
    pin.type = 'button';
    pin.dataset.threadPin = t.key;
    pin.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    pin.title = pinned ? '요약 카드에서 이 안건 고정을 풀어요' : '이 안건을 요약 카드에 고정해요';
    sub.appendChild(pin);
    var resolved = t.status === 'resolved';
    var res = h('button', 'resolve-btn' + (resolved ? ' is-on' : ''), resolved ? '되돌리기' : '해결됨');
    res.type = 'button';
    res.dataset.threadResolve = t.key;
    res.setAttribute('aria-pressed', resolved ? 'true' : 'false');
    res.title = resolved ? '해결됨을 되돌려요' : '해결됨으로 표시하고 접어 둬요';
    if (state.roomResolving[t.key]) res.disabled = true;
    sub.appendChild(res);
    head.appendChild(sub);
    card.appendChild(head);

    if (!open) {
      var prev = threadPreview(t);
      if (prev) card.appendChild(h('div', 'thread-preview', prev));
    } else {
      var body = h('div', 'thread-body');
      t.items.forEach(function (item) {
        itemNodes(item).forEach(function (node) { body.appendChild(node); });
      });
      card.appendChild(body);
    }
    return card;
  }

  function renderRoomCats(counts) {
    if (el.roomCats) {
      Array.prototype.forEach.call(el.roomCats.children, function (btn) {
        var cat = btn.dataset.cat;
        btn.classList.toggle('is-active', state.roomCat === cat);
        btn.setAttribute('aria-selected', state.roomCat === cat ? 'true' : 'false');
        btn.textContent = (CAT_LABEL[cat] || cat) + ' ' + (counts[cat] || 0);
      });
    }
    if (el.roomPendingOnly) {
      el.roomPendingOnly.classList.toggle('is-active', state.roomPendingOnly);
      el.roomPendingOnly.setAttribute('aria-pressed', state.roomPendingOnly ? 'true' : 'false');
      el.roomPendingOnly.textContent = '대기중만 보기 ' + (counts.pending || 0);
    }
    if (el.roomMentionOnly) {
      el.roomMentionOnly.classList.toggle('is-active', state.roomMentionOnly);
      el.roomMentionOnly.setAttribute('aria-pressed', state.roomMentionOnly ? 'true' : 'false');
    }
    if (el.mchatMentionOnly) {
      el.mchatMentionOnly.classList.toggle('is-active', state.roomMentionOnly);
      el.mchatMentionOnly.setAttribute('aria-pressed', state.roomMentionOnly ? 'true' : 'false');
    }
    if (el.mchatPending) el.mchatPending.textContent = '대기중만 보기 ' + (counts.pending || 0);
    if (el.roomHideTest) {
      el.roomHideTest.classList.toggle('is-active', state.hideTest);
      el.roomHideTest.setAttribute('aria-pressed', state.hideTest ? 'true' : 'false');
    }
    if (el.mroomFilterToggle) {
      el.mroomFilterToggle.textContent = (roomFilterActive() || state.mobile.roomFilterOpen) ? '필터 닫기' : '필터';
    }
    syncChatFilterUi();
  }

  /* ------------------------------------------------------------------ 상단 고정 요약: 현재 합의 · 남은 할 일 */
  // 합의: ① 손으로 고정한 안건 → ② 협업 게시판의 '고정된 최종 결과' → ③ [최종 결과] 답변 → ④ 가장 최근 답변
  function currentAgreement(threads) {
    var pinnedThread = state.roomPinned ? threads.filter(function (t) { return t.key === state.roomPinned; })[0] : null;
    if (pinnedThread) {
      var lastReply = '';
      for (var i = pinnedThread.items.length - 1; i >= 0; i--) {
        if (pinnedThread.items[i].reply && !pinnedThread.items[i].stopped) { lastReply = String(pinnedThread.items[i].reply); break; }
      }
      return {
        title: pinnedThread.title, source: '고정', pinned: true, threadKey: pinnedThread.key,
        quote: lastReply ? summarize(oneLine(lastReply), 96) : '아직 답변이 없어요.'
      };
    }
    var pin = null;
    (state.collabBoards || []).forEach(function (b) {
      if (b && b.pinned && (!pin || String(b.pinned.updated_at || '') > String(pin.updated_at || ''))) pin = b.pinned;
    });
    if (pin) {
      return {
        title: String(pin.topic || '최종 결과'),
        source: '최종 결과' + (pin.updated_at ? ' · ' + fmtWhen(pin.updated_at) : ''),
        pinned: false,
        threadKey: 'board:' + String(pin.topic || ''),
        quote: summarize(oneLine(pin.title || pin.body || ''), 96)
      };
    }
    for (var j = threads.length - 1; j >= 0; j--) {
      var t = threads[j];
      for (var k = t.items.length - 1; k >= 0; k--) {
        var it = t.items[k];
        if (it.reply && /^\s*\[최종 결과\]/.test(String(it.reply))) {
          return {
            title: t.title,
            source: '최종 결과 · ' + fmtWhen(it.replied_at || it.created_at),
            pinned: false, threadKey: t.key,
            quote: summarize(oneLine(String(it.reply).replace(/^\s*\[최종 결과\]\s*/, '')), 96)
          };
        }
      }
    }
    for (var m = threads.length - 1; m >= 0; m--) {
      var tt = threads[m];
      if (tt.status !== 'answered' && tt.status !== 'resolved') continue;
      for (var n = tt.items.length - 1; n >= 0; n--) {
        var row = tt.items[n];
        if (row.reply && !row.stopped) {
          return {
            title: tt.title,
            source: '최근 답변 · ' + fmtWhen(row.replied_at || row.created_at),
            pinned: false, threadKey: tt.key,
            quote: summarize(oneLine(row.reply), 96)
          };
        }
      }
    }
    return null;
  }

  function renderRoomSummary(threads) {
    if (!el.summaryBody) return;
    var pending = threads.filter(function (t) { return t.status === 'pending'; });
    var answered = threads.filter(function (t) { return t.status === 'answered'; });
    var resolved = threads.filter(function (t) { return t.status === 'resolved'; });
    var agree = currentAgreement(threads);

    el.summaryToggle.setAttribute('aria-expanded', state.summaryOpen ? 'true' : 'false');
    el.summaryCaret.textContent = state.summaryOpen ? '▾' : '▸';
    // 접혀 있어도 머리글에 지금 합의가 한 줄로 보인다.
    if (el.summaryTitle) {
      el.summaryTitle.textContent = state.summaryOpen
        ? '현재 합의 · 남은 할 일'
        : (agree ? '합의 · ' + agree.title : '현재 합의 · 남은 할 일');
    }
    el.summaryBody.hidden = !state.summaryOpen;
    el.summaryCounts.textContent = '대기 ' + pending.length + ' · 답변완료 ' + answered.length + ' · 해결됨 ' + resolved.length;
    if (!state.summaryOpen) return;
    el.summaryBody.innerHTML = '';

    var rowA = h('div', 'summary-row');
    rowA.appendChild(h('span', 'summary-label', '합의'));
    var textA = h('div', 'summary-text');
    if (agree) {
      var line = h('div', 'summary-agree');
      line.appendChild(h('span', 'summary-agree-title', agree.title));
      line.appendChild(h('span', 'summary-agree-src', '· ' + agree.source));
      textA.appendChild(line);
      if (agree.quote) textA.appendChild(h('div', 'summary-quote', agree.quote));
      if (agree.pinned) {
        var unpin = h('button', 'summary-unpin', '고정 해제');
        unpin.type = 'button';
        unpin.dataset.summaryUnpin = '1';
        textA.appendChild(unpin);
      }
    } else {
      textA.appendChild(h('span', 'summary-none', '아직 확정된 합의가 없어요. 안건을 고정해 두면 여기에 계속 보여요.'));
    }
    rowA.appendChild(textA);
    el.summaryBody.appendChild(rowA);

    // 남은 할 일: 가장 최근에 답을 기다리는 안건 한 줄(+ 나머지 건수)
    var rowB = h('div', 'summary-row');
    rowB.appendChild(h('span', 'summary-label', '남은 할 일'));
    var textB = h('div', 'summary-text');
    if (pending.length) {
      var latest = pending[pending.length - 1];
      var lineB = h('div', 'summary-task-line');
      lineB.title = latest.title + ' · ' + threadMetaOf(latest);
      lineB.appendChild(h('span', 'summary-task-badge', '대기중'));
      lineB.appendChild(h('span', 'summary-task-title', latest.title));
      if (pending.length > 1) lineB.appendChild(h('span', 'summary-more', '외 ' + (pending.length - 1) + '건'));
      textB.appendChild(lineB);
    } else {
      textB.appendChild(h('span', 'summary-none', '지금 답을 기다리는 안건은 없어요.'));
    }
    rowB.appendChild(textB);
    el.summaryBody.appendChild(rowB);
  }

  function emptyRoomText(total) {
    if (state.roomQuery.trim()) return '「' + state.roomQuery.trim() + '」 검색 결과가 없어요.';
    if (state.roomPendingOnly) return '대기 중인 안건이 없어요.\n새로 답을 기다리는 글이 생기면 여기에 바로 보여요.';
    if (!total) return '아직 대화가 없어요.\n아래에서 피클AI나 메타 뮤즈에게 말을 걸어 보세요.';
    if (state.roomCat === 'game') return '게임 검수 글이 없어요.';
    if (state.roomCat === 'meeting') return '자동 회의가 없어요.';
    if (state.roomCat === 'general') return '일반 질문이 없어요.';
    return '조건에 맞는 안건이 없어요.';
  }

  // 스레드 카드의 모양을 결정하는 모든 요소를 하나의 서명으로 묶는다(바뀐 카드만 다시 그리기 위해).
  function threadCardSig(t) {
    return [
      t.key, t.status, isThreadOpen(t) ? 1 : 0, state.roomPinned === t.key ? 1 : 0,
      state.roomResolving[t.key] ? 1 : 0, t.title
    ].concat(t.items.map(function (i) {
      return [i.id, itemSig(i), i.pinned ? 1 : 0, i.is_announcement ? 1 : 0, i.work_status || '',
        i.final_approved ? 1 : 0, i.task_id || '', i.priority || '', i.reply_to || '',
        i.decision_summary || '', (i.action_items || []).length, i.needs_approval ? 1 : 0,
        i.target_ai || '', i.author_ai || '', i.topic || '', i.ref_url || '',
        String(i.message || '').length, String(i.reply || '').length, String(i.quoted_text || '').length,
        (i.images || []).length, (i.files || []).length, (i.reply_images || []).length,
        (i.reply_files || []).length, (i.interjections || []).length
      ].join('~');
    })).join('|');
  }

  // 키 기반 증분 갱신: 서명이 같은 카드는 기존 DOM 노드를 그대로 두고, 바뀐 카드만 새로 만든다.
  // → 폴링으로 새 글이 와도 화면 전체가 다시 그려지지 않아 깜박임이 없고, 스크롤 위치도 유지된다.
  function syncTranscriptNodes(desired) {
    if (!el.transcript) return;
    var pool = {};
    Array.prototype.forEach.call(el.transcript.children, function (ch) {
      if (ch.dataset && ch.dataset.roomKey) pool[ch.dataset.roomKey] = ch;
    });
    desired.forEach(function (d, idx) {
      var node = pool[d.key];
      if (!node || node.dataset.sig !== d.sig) {
        node = d.build();
        node.dataset.roomKey = d.key;
        node.dataset.sig = d.sig;
      }
      var at = el.transcript.children[idx] || null;
      if (at === node) return;
      if (node.parentNode === el.transcript) el.transcript.insertBefore(node, at);
      else if (at) el.transcript.insertBefore(node, at);
      else el.transcript.appendChild(node);
    });
    while (el.transcript.children.length > desired.length) {
      el.transcript.removeChild(el.transcript.lastChild);
    }
  }

  function renderRoom() {
    var allThreads = buildThreads(state.feed);
    var threads = state.hideTest ? allThreads.filter(function (t) { return !isTestThread(t); }) : allThreads;
    var counts = catCounts(threads);
    renderRoomCats(counts);
    renderRoomSummary(threads);
    renderDashboard();
    var shown = filteredThreads(threads);
    var stick = nearBottom();
    var prevTop = el.transcript ? el.transcript.scrollTop : 0;
    var hidden = 0;
    if (state.tidy && shown.length > TIDY_KEEP) {
      hidden = shown.length - TIDY_KEEP;
      shown = shown.slice(-TIDY_KEEP);
    }
    updateStopBar();
    updateUnreadUi();
    var desired = [];
    // 상단 고정(📌) · 전체 공지(📢) 띠
    var pinnedItems = (state.feed || []).filter(function (i) {
      return (i.pinned === true || i.is_announcement === true) && projectMatch(i) && channelMatchesItem(i);
    }).slice(-3);
    if (pinnedItems.length) {
      var stripSig = pinnedItems.map(function (it) {
        return it.id + ':' + itemSig(it) + ':' + (it.is_announcement ? 1 : 0) + ':' + String(it.message || '').length;
      }).join('|');
      desired.push({
        key: 'pinned-strip', sig: stripSig, build: function () {
          var strip = h('div', 'pinned-strip');
          pinnedItems.forEach(function (it) {
            var row = h('button', 'pinned-strip-row');
            row.type = 'button';
            row.dataset.openItem = it.id;
            row.appendChild(h('span', 'extra-badge ' + (it.is_announcement ? 'is-announce' : 'is-pinned'), it.is_announcement ? '📢 공지' : '📌 고정'));
            row.appendChild(h('span', 'pinned-strip-text', summarize(oneLine(stripRoleHints(String(it.message || ''))), 70)));
            strip.appendChild(row);
          });
          return strip;
        }
      });
    }
    if (!shown.length) {
      var emptyText = emptyRoomText(threads.length);
      desired.push({ key: 'empty', sig: emptyText, build: function () { return h('p', 'empty', emptyText); } });
    } else {
      if (hidden > 0) {
        var tidyText = '이전 대화 ' + hidden + '개 접힘 · 되돌리기로 복구';
        desired.push({ key: 'tidy-divider', sig: tidyText, build: function () { return h('div', 'tidy-divider', tidyText); } });
      }
      shown.forEach(function (t) {
        desired.push({ key: 't:' + t.key, sig: threadCardSig(t), build: function () { return threadCard(t); } });
      });
    }
    syncTranscriptNodes(desired);
    if (stick) scrollRoomToEnd();
    else setTranscriptScroll(prevTop);
    syncInterjectUi();
  }

  // 접기/해결됨처럼 화면을 다시 그려도 읽던 위치를 유지한다.
  function renderRoomKeepScroll() {
    var top = el.transcript ? el.transcript.scrollTop : 0;
    var stick = nearBottom();
    renderRoom();
    if (!stick && el.transcript) setTranscriptScroll(top);
  }

  /* ------------------------------------------------------------------ 해결됨 · 고정 · 이동 */
  function applyResolved(items) {
    var map = {};
    (items || []).forEach(function (it) { if (it && it.id) map[it.id] = it; });
    [state.feed, state.desk].forEach(function (list) {
      (list || []).forEach(function (it, idx) {
        if (map[it.id]) list[idx] = Object.assign({}, it, map[it.id]);
      });
    });
  }

  async function toggleThreadResolve(key) {
    if (state.roomResolving[key]) return;
    var threads = buildThreads(state.feed);
    var t = threads.filter(function (x) { return x.key === key; })[0];
    if (!t) return;
    var currentlyResolved = t.items.some(function (i) { return i.resolved === true; });
    var next = !currentlyResolved;
    var payload = { resolved: next };
    if (t.kind === 'meeting') payload.meeting_id = String(t.items[0].meeting_id || '');
    else if (t.kind === 'board') payload.board = String(t.items[0].board || '');
    else payload.ids = t.items.map(function (i) { return i.id; });

    state.roomResolving[key] = true;
    renderRoomKeepScroll();
    try {
      var res = await api('/api/muse-chat/resolve', { method: 'POST', body: payload });
      applyResolved(res.items || []);
      if (next) state.roomOpen[key] = false; else delete state.roomOpen[key];
      el.roomSync.textContent = next
        ? '✓ 해결됨으로 표시했어요. 접어서 요약만 남겼어요.'
        : '해결됨을 되돌렸어요. 다시 펼쳐 뒀어요.';
    } catch (e) {
      el.roomSync.textContent = e.message || '해결됨 표시를 바꾸지 못했어요.';
    } finally {
      delete state.roomResolving[key];
      renderRoomKeepScroll();   // 버튼의 '처리 중' 상태를 풀어 다시 그린다
    }
  }

  async function toggleDeskResolve(id) {
    var item = (state.desk || []).filter(function (i) { return i.id === id; })[0]
      || (state.feed || []).filter(function (i) { return i.id === id; })[0];
    if (!item) return;
    var next = !(item.resolved === true);
    try {
      var res = await api('/api/muse-chat/resolve', { method: 'POST', body: { id: id, resolved: next } });
      applyResolved(res.items || []);
      renderDesk();
      renderRoom();
      setDeskStatus(next ? '✓ 해결됨으로 표시했어요.' : '해결됨을 되돌렸어요.', null);
    } catch (e) {
      setDeskStatus(e.message || '해결됨 표시를 바꾸지 못했어요.', 'error');
    }
  }

  function toggleThreadPin(key) {
    var was = state.roomPinned;
    state.roomPinned = was === key ? '' : key;
    try {
      if (state.roomPinned) localStorage.setItem(PIN_KEY, state.roomPinned);
      else localStorage.removeItem(PIN_KEY);
    } catch (e) { /* 무시 */ }
    renderRoomKeepScroll();
    if (was === key) el.roomSync.textContent = '요약 고정을 풀었어요.';
    else el.roomSync.textContent = '📌 요약 카드에 이 안건을 고정했어요.';
  }

  /* ------------------------------------------------------------------ 안 읽은 글 · 증분 폴링 */
  function itemSig(item) {
    return [item.status, item.replied_at || '', item.stopped ? 1 : 0, item.resolved ? 1 : 0,
      String(item.reply || '').length, (item.interjections || []).length].join('|');
  }

  function markSeen(item) {
    if (item && item.id) state.seen[item.id] = itemSig(item);
  }

  // 처음 보거나 바뀐 항목 id 목록을 돌려주고 seen 서명을 갱신한다.
  function noteIncoming(items) {
    var changed = [];
    (items || []).forEach(function (it) {
      if (!it || !it.id) return;
      var sig = itemSig(it);
      if (state.seen[it.id] !== sig) changed.push(it.id);
      state.seen[it.id] = sig;
    });
    return changed;
  }

  function unreadCount() { return Object.keys(state.unread || {}).length; }

  function pruneUnread() {
    if (!unreadCount()) return;
    var live = {};
    (state.feed || []).forEach(function (it) { live[it.id] = true; });
    var kept = {};
    Object.keys(state.unread).forEach(function (id) { if (live[id]) kept[id] = true; });
    state.unread = kept;
  }

  function feedItemById(id) {
    return (state.feed || []).filter(function (i) { return i.id === id; })[0] || null;
  }

  function markUnread(ids) {
    if (!ids || !ids.length) return;
    var targets = ids;
    if (isMobileViewport()) {
      if (state.tab === 'room' && state.mobile.room) {
        // 대화창을 보고 있으면: 다른 방 글은 배지로, 지금 방 글은 위로 스크롤해 읽는 중일 때만 배지로 센다.
        var bottom = nearBottom();
        var room = state.mobile.room;
        targets = ids.filter(function (id) {
          var it = feedItemById(id);
          if (!it) return true;
          if (channelOf(it) !== room) return true;
          return !bottom;
        });
      }
      // 모바일 채팅방 목록을 보고 있으면 모든 방 새 글을 배지로 센다.
    } else if (state.tab === 'room' && nearBottom()) {
      return;   // 보고 있으면 바로 반영
    }
    if (!targets.length) return;
    targets.forEach(function (id) { state.unread[id] = true; });
    updateUnreadUi();
    if (isMobileViewport() && state.tab === 'room' && !state.mobile.room) renderChatList();
  }

  function clearUnread() {
    if (unreadCount()) state.unread = {};
    updateUnreadUi();
  }

  function clearUnreadChannel(ch) {
    if (!unreadCount()) return;
    Object.keys(state.unread).forEach(function (id) {
      var it = feedItemById(id);
      if (it && channelOf(it) === ch) delete state.unread[id];
    });
    updateUnreadUi();
  }

  function updateUnreadUi() {
    var n = unreadCount();
    if (el.tabRoomBadge) {
      el.tabRoomBadge.hidden = n === 0;
      el.tabRoomBadge.textContent = String(n);
      var roomTab = (el.tabs || []).filter(function (b) { return b.dataset.tab === 'room'; })[0];
      if (roomTab) roomTab.setAttribute('aria-label', n ? '에이전트 채팅방 · 새 글 ' + n + '개' : '에이전트 채팅방');
    }
    if (el.mtabChatBadge) {
      el.mtabChatBadge.hidden = n === 0;
      el.mtabChatBadge.textContent = String(n);
    }
    if (el.roomUnread) {
      var listShowing = isMobileViewport() && state.tab === 'room' && !state.mobile.room;
      el.roomUnread.hidden = n === 0 || state.tab !== 'room' || listShowing;
      el.roomUnread.textContent = '새 글 ' + n + '개 · 보기';
    }
  }

  /* --------------------------------------------------- 모바일 채팅방 목록 */
  var MOBILE_ROOMS = [
    { ch: 'all', name: '전체 회의실' },
    { ch: 'pickle', name: '피클' },
    { ch: 'muse', name: '뮤즈' },
    { ch: 'gpt', name: 'GPT' },
    { ch: 'gemini', name: '제미나이' }
  ];

  function robotIconSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<rect x="4" y="7" width="16" height="12" rx="4"></rect><path d="M12 4v3"></path>'
      + '<circle cx="9" cy="13" r="1.2" fill="currentColor" stroke="none"></circle>'
      + '<circle cx="15" cy="13" r="1.2" fill="currentColor" stroke="none"></circle>'
      + '<path d="M9.5 16.5h5"></path></svg>';
  }

  function roomFilterActive() {
    return state.roomCat !== 'all' || state.roomPendingOnly || state.roomMentionOnly;
  }

  // 채팅방(ch)에 들어가는 항목 중 가장 최근 글
  function roomLastItem(ch) {
    var best = null;
    var bestAt = '';
    (state.feed || []).forEach(function (i) {
      if (channelOf(i) !== ch) return;
      if (state.hideTest && isTestItem(i)) return;
      var at = String(i.updated_at || i.replied_at || i.created_at || '');
      if (!best || at >= bestAt) { best = i; bestAt = at; }
    });
    return best;
  }

  function roomUnreadCount(ch) {
    var n = 0;
    Object.keys(state.unread || {}).forEach(function (id) {
      var it = feedItemById(id);
      if (it && channelOf(it) === ch) n += 1;
    });
    return n;
  }

  function roomPreviewText(ch, last) {
    if (!last) {
      if (ch === 'all') return '전체 AI 협업 및 공지';
      var sync = (state.syncAis || {})[ch];
      if (sync && sync.progress_status) return String(sync.progress_status) + (sync.needs_user_call ? ' · 수동 호출 필요' : '');
      return '아직 대화가 없어요';
    }
    var raw;
    if (last.reply && !last.stopped) {
      raw = speaker(last.source).name + ' · ' + summarize(oneLine(stripRoleHints(String(last.reply))), 54);
    } else {
      var author = itemAuthor(last);
      var body = String(last.message || '');
      var hd = parseHeader(body);
      if (hd && hd.body) body = hd.body;
      body = stripResumeContext(stripRoleHints(body));
      raw = (author === 'jiyun' ? '나' : (AI_LABEL[author] || author)) + ' · ' + summarize(oneLine(body), 54);
    }
    if (last.status === 'pending' && !last.stopped) raw = '⏳ ' + raw;
    return raw;
  }

  // 채팅방 목록 필터(주제·대기중만)가 켜져 있으면 그 조건에 맞는 스레드가 있는 방만 보여 준다.
  function roomThreadsFor(ch, applyFilters) {
    var threads = buildThreads(state.feed);
    return threads.filter(function (t) {
      if (!t.items.some(function (i) { return channelOf(i) === ch; })) return false;
      if (state.hideTest && isTestThread(t)) return false;
      if (!applyFilters) return true;
      if (state.roomCat !== 'all' && t.cat !== state.roomCat) return false;
      if (state.roomPendingOnly && t.status !== 'pending') return false;
      if (state.roomMentionOnly && !t.items.some(function (i) { return mentionsOf(i).length > 0; })) return false;
      return true;
    });
  }

  function roomMatchingPreview(ch) {
    var threads = roomThreadsFor(ch, true);
    if (!threads.length) return null;
    var t = threads[threads.length - 1];
    var last = t.items[t.items.length - 1];
    return { last: last, at: t.lastAt || String(last.updated_at || last.replied_at || last.created_at || ''), preview: threadPreview(t) };
  }

  function syncChatFilterUi() {
    if (el.mchatCats) {
      Array.prototype.forEach.call(el.mchatCats.children, function (btn) {
        var on = (btn.dataset.cat || 'all') === state.roomCat;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    if (el.mchatPending) {
      el.mchatPending.classList.toggle('is-active', state.roomPendingOnly);
      el.mchatPending.setAttribute('aria-pressed', state.roomPendingOnly ? 'true' : 'false');
    }
    if (el.mchatMentionOnly) {
      el.mchatMentionOnly.classList.toggle('is-active', state.roomMentionOnly);
      el.mchatMentionOnly.setAttribute('aria-pressed', state.roomMentionOnly ? 'true' : 'false');
      el.mchatMentionOnly.textContent = '📣 멘션만';
    }
    if (el.mchatHideTest) {
      el.mchatHideTest.classList.toggle('is-active', state.hideTest);
      el.mchatHideTest.setAttribute('aria-pressed', state.hideTest ? 'true' : 'false');
    }
    var parts = [CAT_LABEL[state.roomCat] || '전체'];
    if (state.roomPendingOnly) parts.push('대기중만');
    if (state.roomMentionOnly) parts.push('멘션만');
    if (state.hideTest) parts.push('테스트 숨김');
    if (state.mobile.chatQuery && state.mobile.chatQuery.trim()) parts.push('"' + state.mobile.chatQuery.trim() + '"');
    if (el.mchatFilterSummary) el.mchatFilterSummary.textContent = parts.join(' · ');
    if (el.mchatFilterToggle) {
      el.mchatFilterToggle.setAttribute('aria-expanded', state.mobile.filterOpen ? 'true' : 'false');
      el.mchatFilterToggle.textContent = state.mobile.filterOpen ? '필터 닫기' : '필터';
    }
    if (el.mchatFilter) el.mchatFilter.hidden = !state.mobile.filterOpen;
  }

  function renderChatList() {
    if (!el.mchatRooms) return;
    var q = String(state.mobile.chatQuery || '').trim().toLowerCase();
    var words = q ? q.split(/\s+/).filter(Boolean) : [];
    var filtering = roomFilterActive();
    el.mchatRooms.innerHTML = '';
    var shown = 0;
    MOBILE_ROOMS.forEach(function (r) {
      var last = roomLastItem(r.ch);
      var at = String(last ? (last.updated_at || last.replied_at || last.created_at || '') : '');
      var preview = roomPreviewText(r.ch, last);
      if (filtering) {
        var m = roomMatchingPreview(r.ch);
        if (!m) return;   // 필터에 맞는 스레드가 없는 방은 목록에서 숨긴다
        preview = m.preview || preview;
        at = m.at || at;
      }
      if (words.length) {
        var hay = r.name + ' ' + preview + ' ' + (state.feed || []).filter(function (i) { return channelOf(i) === r.ch && !(state.hideTest && isTestItem(i)); }).map(itemSearchText).join(' ');
        hay = hay.toLowerCase();
        if (!words.every(function (w) { return hay.indexOf(w) !== -1; })) return;
      }
      shown += 1;
      var li = h('li', 'mroom');
      li.dataset.room = r.ch;
      li.setAttribute('role', 'button');
      li.tabIndex = 0;
      li.setAttribute('aria-label', r.name + ' 채팅방 열기');
      var av = h('span', 'mroom-avatar is-' + r.ch);
      av.innerHTML = robotIconSvg();
      li.appendChild(av);
      var main = h('div', 'mroom-main');
      var top = h('div', 'mroom-top');
      top.appendChild(h('span', 'mroom-name', r.name));
      top.appendChild(h('span', 'mroom-time', at ? fmtWhen(at) : ''));
      main.appendChild(top);
      var bottom = h('div', 'mroom-bottom');
      bottom.appendChild(h('span', 'mroom-preview', preview));
      var unread = roomUnreadCount(r.ch);
      if (unread > 0) bottom.appendChild(h('span', 'mroom-badge', unread > 99 ? '99+' : String(unread)));
      main.appendChild(bottom);
      li.appendChild(main);
      li.appendChild(h('span', 'mroom-chevron', '›'));
      el.mchatRooms.appendChild(li);
    });
    if (el.mchatEmpty) {
      el.mchatEmpty.hidden = shown > 0;
      el.mchatEmpty.textContent = words.length
        ? '「' + state.mobile.chatQuery.trim() + '」 검색 결과가 없어요.'
        : (filtering ? '선택한 필터에 맞는 채팅방이 없어요.' : '채팅방이 없어요.');
    }
    syncChatFilterUi();
    if (el.mchatSync) {
      el.mchatSync.textContent = state.roomSyncedAt ? ('동기화 ' + fmtTime(state.roomSyncedAt)) : '';
    }
  }

  function renderChatHeader() {
    if (!el.mchatTitle) return;
    var ch = state.mobile.room || state.channel || 'all';
    var labels = { all: '전체 회의실', pickle: '피클', muse: '뮤즈', gpt: 'GPT', gemini: '제미나이' };
    el.mchatTitle.textContent = labels[ch] || '전체 회의실';
    var items = (state.feed || []).filter(function (i) { return channelOf(i) === ch && !(state.hideTest && isTestItem(i)); });
    var pending = items.filter(function (i) { return i.status === 'pending'; }).length;
    var lastAt = '';
    items.forEach(function (i) {
      var at = String(i.updated_at || i.replied_at || i.created_at || '');
      if (at > lastAt) lastAt = at;
    });
    var bits = [pending > 0 ? ('답변 대기 ' + pending + '건') : '대기 없음'];
    if (lastAt) bits.push('마지막 ' + fmtWhen(lastAt));
    el.mchatStatus.textContent = bits.join(' · ');
  }

  function nearBottom() {
    if (!el.transcript) return true;
    var gap = el.transcript.scrollHeight - el.transcript.scrollTop - el.transcript.clientHeight;
    return gap < 90;
  }

  // 스크롤 이동은 애니메이션 없이 즉시(폴링·키보드 변화 때 화면이 흔들리지 않게).
  function setTranscriptScroll(top) {
    if (!el.transcript) return;
    var prev = el.transcript.style.scrollBehavior;
    el.transcript.style.scrollBehavior = 'auto';
    el.transcript.scrollTop = top;
    el.transcript.style.scrollBehavior = prev;
  }

  function scrollRoomToEnd() {
    if (!el.transcript) return;
    setTranscriptScroll(el.transcript.scrollHeight);
  }

  /* --------------------------------------------------- 직전 회의 이어서 */
  var RESUME_HEAD = '[직전 회의 이어서]';
  var RESUME_BODY_HEAD = '[새 요청]';
  var RESUME_DEFAULT = '직전 회의 결론을 이어서 실행 단계와 세부 방안을 더 깊이 논의해 주세요.';

  // 피드에서 가장 최근에 끝난 회의의 주제와 마지막 답변을 찾는다. 끝난 회의가 없으면 가장 최근 답변이 있는 회의 턴을 쓴다.
  function lastMeetingContext() {
    var items = state.feed || [];
    var fallback = null;
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      if (!it || !it.meeting_id || it.stopped) continue;
      if (it.status !== 'done' || !it.reply) continue;
      var header = parseHeader(it.message);
      var ctx = {
        meetingId: it.meeting_id,
        topic: String(it.topic || (header && header.topic) || '').trim() || '직전 회의',
        reply: String(it.reply),
        at: it.replied_at || it.created_at || ''
      };
      if (Number(it.turns_left) === 0) return ctx;
      if (!fallback) fallback = ctx;
    }
    return fallback;
  }

  function oneLine(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  // 답변이 길어서 문장 경계에서 잘라 한 줄로 요약한다.
  function summarize(text, limit) {
    var t = oneLine(text);
    var max = limit || 240;
    if (t.length <= max) return t;
    var cut = t.slice(0, max);
    var end = Math.max(
      cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '),
      cut.lastIndexOf('다. '), cut.lastIndexOf('요. ')
    );
    if (end >= Math.floor(max * 0.4)) cut = cut.slice(0, end + 1);
    return cut.replace(/[\s.,;:!?]+$/, '') + '…';
  }

  function buildResumeMessage(ctx, request) {
    var head = [
      RESUME_HEAD,
      '주제: ' + ctx.topic,
      '직전 결론: ' + summarize(ctx.reply, 240),
      '',
      RESUME_BODY_HEAD
    ].join('\n') + '\n';
    var body = String(request || '');
    // 서버 message 상한(4000자)을 넘지 않게 새 요청 쪽을 줄인다.
    var room = 4000 - head.length;
    if (body.length > room) body = body.slice(0, Math.max(0, room - 1)).replace(/\s+$/, '') + '…';
    return head + body;
  }

  // 말풍선에는 새 요청만 보이게 맥락 블록을 걷어낸다.
  function stripResumeContext(text) {
    var t = String(text || '');
    if (t.indexOf(RESUME_HEAD) !== 0) return t;
    var at = t.indexOf(RESUME_BODY_HEAD);
    if (at === -1) return t;
    return t.slice(at + RESUME_BODY_HEAD.length).trim();
  }

  // 회의 헤더 주제가 '[직전 회의 이어서]'로 오염되지 않게 새 요청에서 짧게 뽑아 보낸다.
  function shortTopic(text) {
    var first = String(text || '').split('\n')
      .map(function (line) { return line.trim(); })
      .filter(Boolean)[0] || '직전 회의 이어서';
    first = oneLine(first);
    return first.length <= 40 ? first : first.slice(0, 39).replace(/[\s.,;:]+$/, '') + '…';
  }

  function setResume(on) {
    if (on) {
      var ctx = lastMeetingContext();
      state.resumeCtx = ctx || null;
      state.resume = Boolean(ctx);
    } else {
      state.resume = false;
      state.resumeCtx = null;
    }
    syncResumeUi();
  }

  function syncResumeUi() {
    if (!el.resumeChip) return;
    var active = Boolean(state.resume && state.resumeCtx);
    var ctx = active ? state.resumeCtx : lastMeetingContext();
    var available = Boolean(ctx);
    el.resumeChip.classList.toggle('is-active', active);
    el.resumeChip.classList.toggle('is-off', !active && !available);
    el.resumeChip.setAttribute('aria-pressed', active ? 'true' : 'false');
    // 직전 회의가 없어도 누를 수는 있게 둔다(누르면 왜 못 쓰는지 한 줄로 안내).
    el.resumeChip.setAttribute('aria-disabled', 'false');
    el.resumeChip.title = active
      ? '직전 회의 맥락이 함께 전송돼요. 보내면 자동으로 꺼져요.'
      : (available ? '직전 회의 결론을 이어서 물어봐요' : '회의를 한 번 하면 이어서 물어볼 수 있어요');
    if (el.resumePreview) {
      el.resumePreview.classList.toggle('is-active', active);
      if (active) el.resumePreview.textContent = '주제 · ' + ctx.topic + ' · ' + summarize(ctx.reply, 34);
      else if (available) el.resumePreview.textContent = '직전 회의 · ' + ctx.topic;
      else el.resumePreview.textContent = '이어갈 회의 없음';
    }
    if (el.roomInput) {
      el.roomInput.placeholder = active ? '비워 두면 직전 결론을 이어요' : '채팅방에 말 걸기';
    }
    syncInterjectUi();
  }

  function toggleResume() {
    if (state.resume) {
      setResume(false);
      el.roomSync.textContent = '직전 회의 이어서를 껐어요';
      return;
    }
    var ctx = lastMeetingContext();
    if (!ctx) {
      syncResumeUi();
      el.roomSync.textContent = '이어갈 직전 회의가 아직 없어요';
      return;
    }
    setResume(true);
    el.roomSync.textContent = '🔄 ' + ctx.topic + ' 이어서 · 보내면 자동 해제';
  }

  /* ------------------------------------------------------------------ 회의 중 끼어들기 */
  // 진행 중(대기 중)인 회의 턴만 대상이다. 1회 질문 항목은 끼어들 수 없다.
  function pendingMeetingTurns() {
    return (state.feed || []).filter(function (i) {
      return i.status === 'pending' && Boolean(i.meeting_id);
    });
  }

  function activeMeetingTurn() {
    var rows = pendingMeetingTurns();
    return rows.length ? rows[rows.length - 1] : null;
  }

  // 끼어들기 토글: 회의가 도는 동안 기본 ON. 전송하면 /send 대신 /interject로 간다.
  function interjectOn() {
    return Boolean(activeMeetingTurn()) && !state.interjectOff && !state.resume;
  }

  function syncInterjectUi() {
    if (!el.interjectRow) return;
    var turn = activeMeetingTurn();
    var available = Boolean(turn);
    var on = available && !state.interjectOff && !state.resume;
    el.interjectRow.hidden = !available;
    if (!available) return;

    el.interjectChip.classList.toggle('is-active', on);
    el.interjectChip.classList.toggle('is-off', !on);
    el.interjectChip.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.interjectChip.title = on
      ? '보낸 말이 회의 다음 답변에 바로 반영돼요. 새 질문은 탭해서 끄고 보내요.'
      : '지금은 새 질문으로 보내요. 이 칩을 탭하면 회의에 끼어들어요.';

    var n = Number(turn.turn_index) || 0;
    var max = Number(turn.max_turns) || 0;
    var where = n ? '회의 ' + n + '/' + max + ' 턴' : '진행 중인 회의';
    if (el.interjectPreview) {
      el.interjectPreview.classList.toggle('is-active', on);
      if (on) el.interjectPreview.textContent = where + ' · 다음 답변에 반영';
      else if (state.resume) el.interjectPreview.textContent = '직전 회의 이어서 켜짐 · 새 질문으로 보내요';
      else el.interjectPreview.textContent = '새 질문으로 보내요';
    }
    if (on && el.roomInput) el.roomInput.placeholder = isMobileViewport() ? '회의에 한마디' : '회의에 한마디 (다음 답변에 반영)';
    else if (el.roomInput) el.roomInput.placeholder = state.resume ? '비워 두면 직전 결론을 이어요' : '채팅방에 말 걸기';
  }

  function toggleInterject() {
    if (!activeMeetingTurn()) {
      syncInterjectUi();
      el.roomSync.textContent = '진행 중인 회의가 없어요';
      return;
    }
    var turningOn = state.interjectOff;
    state.interjectOff = !turningOn;
    if (turningOn && state.resume) setResume(false);  // 두 토글은 동시에 켜지지 않는다
    syncInterjectUi();
    el.roomSync.textContent = state.interjectOff
      ? '💬 끼어들기 꺼짐 · 새 질문으로 보내요'
      : '💬 끼어들기 켜짐 · 보낸 말이 회의 다음 답변에 반영돼요';
  }

  async function sendInterjection(turn, text, images) {
    try {
      var payload = { text: text, meeting_id: turn.meeting_id };
      if (images && images.length) payload.images = images;
      var res = await api('/api/muse-chat/interject', {
        method: 'POST',
        body: payload
      });
      el.roomInput.value = '';
      el.roomInput.style.height = 'auto';
      clearAttach('room');
      await refreshRoom();
      var n = Number((res.item || {}).turn_index) || Number(turn.turn_index) || 0;
      var max = Number((res.item || {}).max_turns) || Number(turn.max_turns) || 0;
      el.roomSync.textContent = '💬 회의 ' + n + '/' + max + ' 턴에 끼어들었어요 · 다음 답변에 반영돼요';
    } catch (e) {
      // 회의가 이미 끝났으면(404) 칩을 다시 계산해 사라지게 한다.
      if (e.status === 404) {
        try { await refreshRoom(); } catch (ignored) { /* 무시 */ }
      }
      el.roomSync.textContent = e.message || '끼어들지 못했어요';
    }
  }

  /* ------------------------------------------------------------------ 회의 중지 */
  function pendingItems() {
    return (state.feed || []).filter(function (i) { return i.status === 'pending'; });
  }

  // 진행 중인 항목이 한 회의뿐이면 그 회의만, 섞이면 대기 중인 모든 항목을 멈춘다.
  function stopPayload() {
    var meetingIds = {};
    var hasSingle = false;
    pendingItems().forEach(function (i) {
      if (i.meeting_id) meetingIds[i.meeting_id] = true;
      else hasSingle = true;
    });
    var ids = Object.keys(meetingIds);
    if (!hasSingle && ids.length === 1) return { meeting_id: ids[0] };
    return {};
  }

  // 조기 종료·긴급 중지는 진행 중인 회의(대기 중 meeting_id 항목)에서만 보여 준다.
  // 1회 질문만 대기 중일 때는 표시하지 않는다.
  function updateStopBar() {
    if (!el.stopBar) return;
    var show = pendingItems().some(function (i) { return Boolean(i.meeting_id); });
    el.stopBar.hidden = !show;
  }

  async function stopMeeting() {
    if (state.stopping || !pendingItems().length) {
      updateStopBar();
      return;
    }
    state.stopping = true;
    el.stopMeeting.disabled = true;
    el.stopMeeting.textContent = '중지하는 중…';
    try {
      var res = await api('/api/muse-chat/stop', { method: 'POST', body: stopPayload() });
      await refreshRoom();
      el.roomSync.textContent = res && res.stopped
        ? '🛑 ' + res.stopped + '개 항목을 중지했어요. 다음 턴은 오지 않아요.'
        : '멈출 항목이 이미 없어요.';
      refreshDesk().catch(function () { /* 무시 */ });
    } catch (e) {
      el.roomSync.textContent = e.message || '중지하지 못했어요.';
    } finally {
      state.stopping = false;
      el.stopMeeting.disabled = false;
      el.stopMeeting.textContent = '🛑 조기 종료';
      updateStopBar();
    }
  }

  async function loadBoards() {
    try {
      var b = await api('/api/collab/boards');
      state.collabBoards = b.boards || [];
    } catch (e) { /* 보드 조회 실패는 요약 카드만 비어 보이게 둔다 */ }
  }

  async function refreshRoom() {
    try {
      var data = await api('/api/agent-chat/feed?limit=100');
      var items = data.items || [];
      state.feed = items;
      state.feedSince = shiftIso(data.server_time || new Date().toISOString(), -2000);
      state.roomSyncedAt = data.server_time || new Date().toISOString();
      noteIncoming(items);            // 처음 받은 피드는 '안 읽음'으로 세지 않는다
      pruneUnread();
      await loadBoards();
      renderRoom();
      syncResumeUi();
      syncInterjectUi();
      el.roomSync.textContent = '마지막 동기화 ' + fmtTime(data.server_time || new Date().toISOString());
      if (isMobileViewport()) {
        renderChatList();
        if (state.tab === 'room' && state.mobile.room) renderChatHeader();
      }
      autoAckDesk();
    } catch (e) {
      el.roomSync.textContent = e.message || '동기화 실패';
    }
  }

  // 12초마다: since 이후 새로 생기거나 바뀐 항목만 받아 합친다(큰 첨부 사진을 매번 다시 받지 않게).
  async function pollRoom() {
    if (!state.feedSince) { refreshRoom(); return; }
    try {
      var data = await api('/api/agent-chat/feed?limit=100&since=' + encodeURIComponent(state.feedSince));
      if (data.server_time) state.feedSince = shiftIso(data.server_time, -2000);
      var incoming = data.items || [];
      if (!incoming.length) return;
      var byId = {};
      state.feed.forEach(function (it) { byId[it.id] = it; });
      incoming.forEach(function (it) { byId[it.id] = Object.assign({}, byId[it.id] || {}, it); });
      var merged = Object.keys(byId).map(function (k) { return byId[k]; });
      merged.sort(function (a, b) { return String(a.created_at || '').localeCompare(String(b.created_at || '')); });
      state.feed = merged.slice(-100);
      var changedIds = noteIncoming(incoming);
      pruneUnread();
      if (!changedIds.length) return;
      markUnread(changedIds);
      await loadBoards();
      state.roomSyncedAt = data.server_time || new Date().toISOString();
      if (isMobileViewport()) {
        if (state.tab === 'room' && !state.mobile.room) renderChatList();
        else if (state.tab === 'room' && state.mobile.room) { renderRoomKeepScroll(); renderChatHeader(); }
        else renderChatList();
      } else if (state.tab === 'room') {
        renderRoomKeepScroll();
      }
      syncResumeUi();
      syncInterjectUi();
      el.roomSync.textContent = '새 글 ' + changedIds.length + '개 반영 · ' + fmtTime(data.server_time || new Date().toISOString());
      autoAckDesk();
    } catch (e) {
      if (e && e.status === 401) return;
      /* 다음 폴링에서 다시 시도 */
    }
  }

  async function sendRoom() {
    var typed = el.roomInput.value.trim();
    var images = takeImages('room');
    var files = takeFiles('room');
    if (state.attachLoading.room) {
      el.roomSync.textContent = '사진을 줄이는 중이에요. 잠시 뒤 다시 보내 주세요';
      return;
    }
    var resume = state.resume && state.resumeCtx ? state.resumeCtx : null;
    // 진행 중인 회의에 끼어들기가 켜져 있으면 새 질문 대신 그 회의의 다음 답변에 말을 붙인다.
    var interjectTurn = interjectOn() ? activeMeetingTurn() : null;
    if (interjectTurn) {
      if (!typed) {
        el.roomSync.textContent = images.length
          ? '끼어들 내용을 한 줄 적어 주세요 (사진만으로는 끼어들 수 없어요)'
          : '끼어들 내용을 먼저 입력해 주세요';
        return;
      }
      if (typed.length > 1000) {
        el.roomSync.textContent = '끼어들기는 1000자까지 보낼 수 있어요 (' + typed.length + '자)';
        return;
      }
      if (state.busy) return;
      state.busy = true;
      var interjectButton = el.roomForm.querySelector('.send-btn');
      interjectButton.disabled = true;
      try {
        await sendInterjection(interjectTurn, typed, images);
      } finally {
        state.busy = false;
        interjectButton.disabled = false;
      }
      return;
    }
    // 토글을 켠 채 입력창을 비워 두면 기본 요청으로 보낸다.
    var request = typed || (resume ? RESUME_DEFAULT : '');
    if (!request) {
      if (images.length) el.roomSync.textContent = '사진과 함께 보낼 내용을 적어 주세요';
      return;
    }
    if (state.busy) return;
    state.busy = true;
    var button = el.roomForm.querySelector('.send-btn');
    button.disabled = true;
    try {
      var payload = { message: resume ? buildResumeMessage(resume, request) : request };
      var mentioned = mentionTarget(typed);
      var effTarget = mentioned || (state.channel !== 'all' ? state.channel : state.target);
      payload.client_msg_id = 'ui-room-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      if (images.length) payload.images = images;
      if (files.length) payload.files = files;
      if (state.channel !== 'all') payload.channel = state.channel;
      if (state.project !== 'all') payload.project_id = state.project;
      if (state.replyCtx) {
        payload.reply_to = state.replyCtx.id;
        payload.quoted_text = state.replyCtx.excerpt;
      }
      if (resume) payload.topic = shortTopic(request);
      if (state.mode === 'meeting') {
        payload.meeting_turns = state.turns;
        if (state.meetingPurpose) payload.purpose = state.meetingPurpose;
        if (state.meetingParticipants && state.meetingParticipants.length) payload.participants = state.meetingParticipants.slice();
        if (state.meetingApproval) payload.pause_for_approval = true;
      } else if (!resume && (effTarget === 'gpt' || effTarget === 'gemini')) {
        // GPT·제미나이 대상 1회 질문: 작성자 지윤 님, 상태 '업무 요청' 으로 기록한다.
        payload.meeting_turns = 1;
        payload.source = effTarget;
        payload.author_ai = 'jiyun';
        payload.target_ai = effTarget;
        payload.work_status = 'request';
      } else {
        payload.meeting_turns = 1;
        payload.source = sourceForTarget(effTarget);
        // 담당 AI 를 명시적으로 지정한다(서버가 본문 @멘션도 함께 파싱한다).
        payload.target_ai = effTarget;
      }
      var res = await api('/api/muse-chat/send', { method: 'POST', body: payload });
      el.roomInput.value = '';
      el.roomInput.style.height = 'auto';
      clearAttach('room');
      clearFiles('room');
      if (state.replyCtx) { state.replyCtx = null; syncReplyBar(); }
      if (el.meetingPurpose) { el.meetingPurpose.value = ''; state.meetingPurpose = ''; }
      state.sentLocal[res.item.id] = true;
      state.feed = state.feed.concat([res.item]);
      markSeen(res.item);
      // 다음 질문에 옛 맥락이 붙지 않도록 보낸 뒤에는 토글을 자동으로 끈다.
      if (resume) setResume(false);
      // 지금 필터/검색 때문에 방금 보낸 글이 가려지면 전체로 되돌려 보여 준다.
      if (!showsThread(res.item)) {
        state.roomCat = 'all';
        state.roomQuery = '';
        state.roomPendingOnly = false;
        if (el.roomSearch) el.roomSearch.value = '';
        savePref();
      }
      closeMobileSheet();
      renderRoom();
      scrollRoomToEnd();
      if (isMobileViewport()) { renderChatHeader(); renderChatList(); }
      el.roomSync.textContent = resume
        ? '🔄 직전 회의 이어서 보냄 · 토글 자동 해제'
        : (state.mode === 'meeting'
          ? '🤝 자동 회의 ' + state.turns + '턴을 시작했어요'
          : (effTarget === 'gpt' || effTarget === 'gemini'
            ? '💬 ' + AI_LABEL[effTarget] + '에게 업무 요청을 남겼어요'
            : '💬 질문을 보냈어요'));
      if (effTarget === 'gemini') refreshGemini().catch(function () { /* 무시 */ });
      refreshDashboard().catch(function () { /* 무시 */ });
    } catch (e) {
      el.roomSync.textContent = e.message || '보내지 못했어요';
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ 원탭 단축 버튼 */
  function setRoomInputText(text) {
    if (!el.roomInput) return;
    el.roomInput.value = text;
    el.roomInput.style.height = 'auto';
    el.roomInput.style.height = Math.min(el.roomInput.scrollHeight, 120) + 'px';
  }

  function applyQuick(kind) {
    closeMobileSheet();
    if (kind === 'meeting20') {
      state.mode = 'meeting';
      state.turns = 20;
      setModeUi();
      savePref();
      if (el.roomInput) el.roomInput.focus();
      el.roomSync.textContent = '🤝 20턴 자동 회의를 열었어요 · 안건을 적고 보내면 시작해요';
      return;
    }
    // 게임 검수·상황 정리는 1회 질문으로 새로 묻는다(진행 중 회의에 끼어들기가 켜져 있으면 끈다).
    state.mode = 'single';
    if (activeMeetingTurn()) state.interjectOff = true;
    if (kind === 'review') {
      state.target = 'pickle';
      setActive(el.targetChips, 'target', state.target);
      setActive(el.roomTargetChips, 'target', state.target);
      setRoomInputText('백화점 3D 최신 빌드 검수해 줘. 새로고침해서 DAY 1부터 확인하고, 안 되는 부분은 재현 위치와 함께 정리해 줘.');
      el.roomSync.textContent = '🎮 게임 검수 요청을 채웠어요 · 보내기를 누르면 피클AI에게 가요';
    } else if (kind === 'recap') {
      setRoomInputText('지금까지 진행 상황을 간단히 정리해 줘. 끝난 것과 남은 일을 나눠서.');
      el.roomSync.textContent = '📋 진행 상황 정리를 채웠어요 · 보내기를 누르면 질문이 가요';
    }
    setModeUi();
    savePref();
    if (el.roomInput) el.roomInput.focus();
  }

  /* ------------------------------------------------------------------ 협업 게시판 */
  // 주제별 보드: 상단 필터 칩 → 고정된 최종 결과 → 작업 타임라인 → 새 작업 폼
  function collabAuthorClass(key) {
    if (key === 'pickle') return 'pickle';
    if (key === 'jiyun') return 'jiyun';
    if (key === 'gpt') return 'gpt';
    if (key === 'gemini') return 'gemini';
    return 'muse';
  }

  function tagClass(tag) {
    if (tag === '최종 결과') return 'final';
    if (tag === '교차검증') return 'check';
    if (tag === '재확인') return 'recheck';
    return 'probe';
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm;
  }

  // KST 고정 표기(브라우저 시간대와 상관없이 한국 시간으로 보여 준다).
  function fmtKstDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var k = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    var hh = String(k.getUTCHours()).padStart(2, '0');
    var mm = String(k.getUTCMinutes()).padStart(2, '0');
    return (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + ' ' + hh + ':' + mm + ' KST';
  }

  // 서버가 저장한 mentions 가 없으면(예전 항목) 본문에서 @멘션을 읽어 온다.
  function mentionsOf(item) {
    if (!item) return [];
    if (Array.isArray(item.mentions)) return item.mentions.filter(Boolean);
    var out = [];
    var s = String(item.message || '');
    MENTION_RE.lastIndex = 0;
    var m;
    while ((m = MENTION_RE.exec(s))) {
      var v = m[1].toLowerCase().replace(/\s+/g, '');
      var key = (v === '피클' || v === '피클ai' || v === 'pickle' || v === 'pickleai') ? 'pickle'
        : (v === '뮤즈' || v === 'muse') ? 'muse'
        : (v === 'gpt' || v === 'chatgpt') ? 'gpt' : 'gemini';
      if (out.indexOf(key) === -1) out.push(key);
    }
    return out;
  }

  // 본문 속 @멘션을 굵은 강조 토큰으로 그린다(텍스트 내용은 그대로 유지한다).
  function appendMentionText(parent, text) {
    var s = String(text == null ? '' : text);
    var re = /@(피클(?:\s?ai)?|pickle(?:ai)?|뮤즈|muse|gpt|chatgpt|제미나이|gemini)(?![A-Za-z0-9])/gi;
    var last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parent.appendChild(document.createTextNode(s.slice(last, m.index)));
      parent.appendChild(h('span', 'mention-tag', m[0]));
      last = m.index + m[0].length;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
  }

  function receiptBadge(state) {
    var key = String(state || '');
    if (!RECEIPT_LABEL[key]) return null;
    return h('span', 'life-badge lc-' + key, RECEIPT_LABEL[key]);
  }

  // **굵게** 와 `코드` 만 살리는 인라인 서식(HTML 문자열을 쓰지 않는다).
  // @멘션도 같은 자리에서 강조한다.
  function appendInline(parent, text) {
    var parts = String(text == null ? '' : text).split(/(\*\*[^*]+\*\*|`[^`]+`|@(?:피클(?:\s?ai)?|pickle(?:ai)?|뮤즈|muse|gpt|chatgpt|제미나이|gemini)(?![A-Za-z0-9]))/gi);
    parts.forEach(function (part) {
      if (!part) return;
      if (part.slice(0, 2) === '**' && part.slice(-2) === '**' && part.length > 4) {
        parent.appendChild(h('strong', null, part.slice(2, -2)));
      } else if (part.charAt(0) === '`' && part.slice(-1) === '`' && part.length > 2) {
        parent.appendChild(h('code', null, part.slice(1, -1)));
      } else if (part.charAt(0) === '@') {
        parent.appendChild(h('span', 'mention-tag', part));
      } else {
        parent.appendChild(document.createTextNode(part));
      }
    });
  }

  // 줄바꿈·목록(-, •, 1.)을 그대로 살려 그린다.
  // 목록은 <ul> 대신 한 줄짜리 flex 행으로 그려 폭·들여쓰기가 흔들리지 않게 한다.
  function richInto(container, text) {
    var lines = String(text == null ? '' : text).replace(/\r/g, '').split('\n');
    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, '');
      var trimmed = line.trim();
      if (!trimmed) return;
      var bullet = /^[-•*·]\s*(.*)$/.exec(trimmed);
      var numbered = /^(\d{1,2})[.)]\s+(.*)$/.exec(trimmed);
      if (bullet && bullet[1]) {
        var rowB = h('div', 'md-row');
        rowB.appendChild(h('span', 'md-bullet', '•'));
        var bodyB = h('span', 'md-body');
        appendInline(bodyB, bullet[1]);
        rowB.appendChild(bodyB);
        container.appendChild(rowB);
        return;
      }
      if (numbered) {
        var rowN = h('div', 'md-row');
        rowN.appendChild(h('span', 'md-bullet', numbered[1] + '.'));
        var bodyN = h('span', 'md-body');
        appendInline(bodyN, numbered[2]);
        rowN.appendChild(bodyN);
        container.appendChild(rowN);
        return;
      }
      var p = h('p', 'md-p');
      appendInline(p, line);
      container.appendChild(p);
    });
  }

  function setCollabStatus(text, kind) {
    if (!el.collabStatus) return;
    if (!text) { el.collabStatus.hidden = true; el.collabStatus.textContent = ''; return; }
    el.collabStatus.hidden = false;
    el.collabStatus.className = 'status' + (kind ? ' is-' + kind : '');
    el.collabStatus.textContent = text;
  }

  function renderCollabChips() {
    if (!el.collabTopics) return;
    el.collabTopics.innerHTML = '';
    var all = h('button', 'chip' + (state.collabTopic ? '' : ' is-active'), '전체');
    all.type = 'button';
    all.dataset.topic = '';
    all.setAttribute('role', 'tab');
    el.collabTopics.appendChild(all);

    state.collabBoards.forEach(function (board) {
      var btn = h('button', 'chip' + (state.collabTopic === board.topic ? ' is-active' : ''), board.topic);
      btn.type = 'button';
      btn.dataset.topic = board.topic;
      btn.setAttribute('role', 'tab');
      btn.title = board.topic + ' · 글 ' + (board.count || 0) + '개' + (board.pending ? ' · 진행 중 ' + board.pending : '');
      if (board.pending) btn.appendChild(h('span', 'chip-live'));
      el.collabTopics.appendChild(btn);
    });

    if (el.collabTopicList) {
      el.collabTopicList.innerHTML = '';
      state.collabBoards.forEach(function (board) {
        var option = document.createElement('option');
        option.value = board.topic;
        el.collabTopicList.appendChild(option);
      });
    }
  }

  // 전체 탭에서는 가장 최근에 갱신된 고정 결과를 보여 준다.
  function currentPinned() {
    if (state.collabPinned) return state.collabPinned;
    if (state.collabTopic) return null;
    var best = null;
    state.collabBoards.forEach(function (board) {
      if (!board.pinned) return;
      if (!best || String(board.pinned.updated_at || '') > String(best.updated_at || '')) best = board.pinned;
    });
    return best;
  }

  function renderCollabPinned() {
    if (!el.collabPinbox) return;
    el.collabPinbox.innerHTML = '';
    var pin = currentPinned();
    if (!pin) { el.collabPinbox.hidden = true; return; }
    el.collabPinbox.hidden = false;

    var card = h('div', 'pinned-card');
    var head = h('div', 'pinned-head');
    head.appendChild(h('span', 'pinned-ico', '📌'));
    head.appendChild(h('span', 'pinned-label', '고정된 최종 결과'));
    if (pin.topic) head.appendChild(h('span', 'pinned-topic', pin.topic));
    if (pin.updated_at) head.appendChild(h('span', 'pinned-when', fmtDateTime(pin.updated_at) + ' 업데이트'));
    card.appendChild(head);

    var inner = h('div', 'pinned-inner');
    var who = h('div', 'pinned-who');
    who.appendChild(h('span', 'author-badge ' + collabAuthorClass(pin.author_key), pin.author || '뮤즈'));
    if (pin.collab_no) who.appendChild(h('span', 'pinned-no', '#' + pin.collab_no));
    inner.appendChild(who);

    var bodyText = String(pin.body || pin.title || '');
    var longPin = bodyText.length > 220 || bodyText.indexOf('\n') !== -1;
    var wrap = h('div', 'pinned-bodywrap' + (state.collabPinOpen ? ' is-open' : (longPin ? ' is-clamped' : '')));
    var body = h('div', 'pinned-body');
    richInto(body, bodyText);
    wrap.appendChild(body);
    inner.appendChild(wrap);
    var pinImgs = imagesRow(pin.images);
    if (pinImgs) inner.appendChild(pinImgs);

    // 길면 접어 두고 펼칠 수 있게 한다(모바일에서 타임라인을 가리지 않게).
    if (longPin) {
      var more = h('button', 'pinned-more', state.collabPinOpen ? '접기' : '전체 보기');
      more.type = 'button';
      inner.appendChild(more);
    }
    card.appendChild(inner);
    el.collabPinbox.appendChild(card);
  }

  function collabCard(row) {
    var open = Boolean(state.collabOpen[row.id]);
    var li = h('li', 'feed-card');
    li.dataset.id = row.id;

    var top = h('div', 'feed-top');
    top.appendChild(h('span', 'author-badge ' + collabAuthorClass(row.author_key), row.author || '뮤즈'));
    var meta = [];
    var when = fmtDateTime(row.replied_at || row.created_at);
    if (when) meta.push(when);
    if (row.collab_no) meta.push('#' + row.collab_no);
    if (!state.collabTopic && row.topic) meta.push(row.topic);
    top.appendChild(h('span', 'feed-meta', meta.join(' · ')));
    li.appendChild(top);

    var tags = h('div', 'feed-tags');
    if (row.tag) tags.appendChild(h('span', 'tag tag-' + tagClass(row.tag), row.tag));
    if (row.work_status) {
      var wb = workBadge(row.work_status);
      if (wb) tags.appendChild(wb);
    }
    if (row.target_ai && AI_LABEL[row.target_ai]) tags.appendChild(h('span', 'target-chip', '→ ' + AI_LABEL[row.target_ai]));
    if (row.final_approved) tags.appendChild(h('span', 'work-badge ws-approved', '✓ 최종 승인'));
    if (row.priority === 'urgent') tags.appendChild(h('span', 'extra-badge is-urgent', '🔥 긴급'));
    if (row.is_announcement) tags.appendChild(h('span', 'extra-badge is-announce', '📢 공지'));
    if (row.pinned) tags.appendChild(h('span', 'extra-badge is-pinned', '📌 고정'));
    if (row.task_id) {
      var tidBtn = h('button', 'id-chip id-chip-btn', '업무ID ' + row.task_id);
      tidBtn.type = 'button';
      tidBtn.dataset.openTask = row.task_id;
      tidBtn.dataset.openItem = row.id;
      tidBtn.title = '연결된 채팅 스레드 보기';
      tags.appendChild(tidBtn);
    }
    if (row.execution_mode === 'manual_call' || row.needs_user_call) tags.appendChild(h('span', 'target-chip is-manual', '✋ 수동 호출'));
    (row.refs || []).forEach(function (no) {
      tags.appendChild(h('span', 'ref', '#' + no + ' 응답'));
    });
    if (row.kind === 'waiting') tags.appendChild(h('span', 'tag tag-wait', '답변 대기 중'));
    if (row.kind === 'stopped') tags.appendChild(h('span', 'tag tag-stop', '중지됨'));
    var clink = refLink(row.ref_url);
    if (clink) tags.appendChild(clink);
    if (tags.children.length) li.appendChild(tags);

    if (row.request) li.appendChild(h('div', 'feed-request', '요청 · ' + row.request));
    // 완료된 요청 카드에서는 요청 사진을 요청 줄 아래에다.
    if (row.request) {
      var reqImgs = imagesRow(row.images);
      if (reqImgs) li.appendChild(reqImgs);
    }

    var bodyText = String(row.body || '');
    var canOpen = bodyText.length > 100 || bodyText.indexOf('\n') !== -1;
    var wrap = h('div', 'feed-bodywrap' + (open ? ' is-open' : (canOpen ? ' is-clamped' : '')));
    var body = h('div', 'feed-text');
    richInto(body, bodyText);
    wrap.appendChild(body);
    li.appendChild(wrap);

    if (!row.request) {
      var waitImgs = imagesRow(row.images);
      if (waitImgs) li.appendChild(waitImgs);
    }
    var replyImgs = imagesRow(row.reply_images);
    if (replyImgs) li.appendChild(replyImgs);

    if (canOpen) {
      var more = h('button', 'feed-more', open ? '접기' : '전체 보기');
      more.type = 'button';
      more.dataset.more = row.id;
      li.appendChild(more);
    }
    return li;
  }

  function renderCollabFeed() {
    if (!el.collabFeed) return;
    var rows = (state.collabItems || []).filter(function (r) { return projectMatch(r); });
    el.collabFeed.innerHTML = '';
    el.collabEmpty.hidden = rows.length > 0;
    if (!rows.length) {
      el.collabEmpty.textContent = state.collabTopic
        ? '「' + state.collabTopic + '」 주제에 아직 글이 없어요.\n아래에서 작업을 올리면 피클과 뮤즈가 번갈아 답해요.'
        : '아직 협업 게시판에 글이 없어요.\n아래에서 주제와 작업 내용을 올리면 피클과 뮤즈가 번갈아 답하고,\n[최종 결과]가 나오면 위에 고정돼요.';
    }
    // 최신 글이 위로 온다(서버는 번호 오름차순).
    rows.slice().reverse().forEach(function (row) {
      el.collabFeed.appendChild(collabCard(row));
    });
  }

  async function refreshCollab() {
    if (!el.collabFeed) return;
    try {
      var path = '/api/collab/feed?limit=60';
      if (state.collabTopic) path += '&topic=' + encodeURIComponent(state.collabTopic);
      var data = await api(path);
      state.collabBoards = data.boards || [];
      state.collabTopic = data.topic || '';
      state.collabPinned = data.pinned || null;
      state.collabItems = data.items || [];
      renderCollabChips();
      renderCollabPinned();
      renderCollabFeed();
      el.collabSync.textContent = '마지막 동기화 ' + fmtTime(data.server_time || new Date().toISOString());
    } catch (e) {
      el.collabSync.textContent = e.message || '동기화 실패';
    }
  }

  async function sendCollab() {
    var typedTopic = String(el.collabTopicInput.value || '').trim();
    var topic = typedTopic || state.collabTopic;
    var text = String(el.collabInput.value || '').trim();
    var images = takeImages('collab');
    if (state.attachLoading.collab) {
      setCollabStatus('사진을 줄이는 중이에요. 잠시 뒤 다시 올려 주세요.', 'wait');
      return;
    }
    if (!topic) {
      setCollabStatus('주제를 먼저 정해 주세요. 예) 부산 맛집', 'error');
      el.collabTopicInput.focus();
      return;
    }
    if (topic.length > 40) {
      setCollabStatus('주제는 40자까지 넣을 수 있어요 (' + topic.length + '자)', 'error');
      return;
    }
    if (!text) {
      setCollabStatus(images.length ? '사진과 함께 정리할 내용을 적어 주세요.' : '무엇을 같이 정리할지 적어 주세요.', 'error');
      el.collabInput.focus();
      return;
    }
    if (state.collabBusy) return;
    state.collabBusy = true;
    var button = el.collabForm.querySelector('.send-btn');
    button.disabled = true;
    try {
      var cffiles = takeFiles('collab');
      var payload = { topic: topic, message: text, meeting_turns: state.collabTurns };
      if (images.length) payload.images = images;
      if (cffiles.length) payload.files = cffiles;
      if (state.project !== 'all') payload.project_id = state.project;
      var res = await api('/api/collab/start', {
        method: 'POST',
        body: payload
      });
      state.collabTopic = (res.board && res.board.topic) || topic;
      el.collabTopicInput.value = state.collabTopic;
      el.collabInput.value = '';
      el.collabInput.style.height = 'auto';
      clearAttach('collab');
      clearFiles('collab');
      var no = (res.item && res.item.collab_no) || 1;
      setCollabStatus('#' + no + '로 올렸어요. ' + state.collabTurns + '턴 회의가 돌면 답변이 차례로 쌓여요.', null);
      await refreshCollab();
      refreshRoom().catch(function () { /* 무시 */ });
    } catch (e) {
      setCollabStatus(e.message || '올리지 못했어요.', 'error');
    } finally {
      state.collabBusy = false;
      button.disabled = false;
    }
  }

  function selectCollabTopic(topic) {
    state.collabTopic = topic || '';
    state.collabPinned = null;
    state.collabOpen = {};
    state.collabPinOpen = false;
    if (el.collabTopicInput) el.collabTopicInput.value = state.collabTopic;
    setCollabStatus('', null);
    renderCollabChips();
    refreshCollab();
  }
  function setCollabForm(open) {
    state.collabFormOpen = Boolean(open);
    if (!el.collabForm) return;
    el.collabForm.classList.toggle('is-closed', !state.collabFormOpen);
    if (state.collabFormOpen && el.collabTopicInput && !el.collabTopicInput.value) {
      el.collabTopicInput.value = state.collabTopic || '';
      setTimeout(function () { if (el.collabTopicInput) el.collabTopicInput.focus(); }, 80);
    }
  }

  async function emergencyStop() {
    if (state.stopping) return;
    state.stopping = true;
    try {
      var res = await api('/api/muse-chat/emergency-stop', { method: 'POST', body: {} });
      await refreshRoom();
      el.roomSync.textContent = res && res.stopped
        ? '🧯 긴급 중지: ' + res.stopped + '개 항목을 즉시 멈췄어요.'
        : '멈출 대기 항목이 없어요.';
      refreshDesk().catch(function () { /* 무시 */ });
      refreshDashboard().catch(function () { /* 무시 */ });
    } catch (e) {
      el.roomSync.textContent = e.message || '긴급 중지하지 못했어요';
    } finally {
      state.stopping = false;
      updateStopBar();
    }
  }

  /* ------------------------------------------------------------------ 4인 체제: 검수·의견 등록 */
  function reviewSummary() {
    var r = state.review;
    return (AI_LABEL[r.author] || r.author) + ' → ' + (AI_LABEL[r.target] || r.target) + ' · ' + (WORK_LABEL[r.work] || r.work);
  }

  function syncReviewUi() {
    if (!el.reviewPanel) return;
    var r = state.review;
    el.reviewPanel.classList.toggle('is-closed', !r.open);
    if (el.reviewToggle) el.reviewToggle.setAttribute('aria-expanded', r.open ? 'true' : 'false');
    if (el.reviewTogglePreview) el.reviewTogglePreview.textContent = reviewSummary();
    if (el.reviewForm) el.reviewForm.hidden = !r.open;
    setActive(el.reviewAuthor, 'author', r.author);
    setActive(el.reviewWork, 'status', r.work);
    setActive(el.reviewTarget, 'target', r.target);
    if (el.reviewProject) setActive(el.reviewProject, 'project', r.project || 'all');
  }

  function setReviewMsg(text, kind) {
    if (!el.reviewMsg) return;
    if (!text) { el.reviewMsg.hidden = true; el.reviewMsg.textContent = ''; return; }
    el.reviewMsg.hidden = false;
    el.reviewMsg.className = 'status' + (kind ? ' is-' + kind : '');
    el.reviewMsg.textContent = text;
  }

  async function sendReview() {
    var r = state.review;
    var text = String(el.reviewInput.value || '').trim();
    var ref = String(el.reviewRef.value || '').trim();
    if (!text) {
      setReviewMsg('등록할 내용을 적어 주세요.', 'error');
      el.reviewInput.focus();
      return;
    }
    if (ref && !SAFE_URL_RE.test(ref)) {
      setReviewMsg('참고 링크는 http:// 또는 https:// 로 시작하는 주소여야 해요.', 'error');
      el.reviewRef.focus();
      return;
    }
    if (r.busy) return;
    r.busy = true;
    var button = el.reviewForm.querySelector('.send-btn');
    button.disabled = true;
    try {
      var rfiles = takeFiles('review');
      var rimages = takeImages('review');
      var payload = {
        message: text,
        meeting_turns: 1,
        source: r.target === 'pickle' ? 'pickle' : (r.target === 'muse' ? 'web' : r.author),
        author_ai: r.author,
        target_ai: r.target,
        work_status: r.work
      };
      if (r.project && r.project !== 'all') payload.project_id = r.project;
      if (state.channel !== 'all') payload.channel = state.channel;
      if (ref) payload.ref_url = ref;
      if (rimages.length) payload.images = rimages;
      if (rfiles.length) payload.files = rfiles;
      var res = await api('/api/muse-chat/send', { method: 'POST', body: payload });
      var item = res.item || {};
      el.reviewInput.value = '';
      el.reviewInput.style.height = 'auto';
      el.reviewRef.value = '';
      clearAttach('review');
      clearFiles('review');
      state.feed = state.feed.concat([item]);
      markSeen(item);
      var label = AI_LABEL[r.author] + ' ' + (WORK_LABEL[r.work] || r.work);
      if (item.status === 'pending') {
        setReviewMsg(label + '을 ' + AI_LABEL[r.target] + ' 대기함에 넣었어요. 답이 오면 카드에 쌓여요.', null);
      } else {
        setReviewMsg(label + '을 기록했어요 · ' + (AI_LABEL[r.target] || r.target) + '가 피드에서 확인해요.', null);
      }
      if (!showsThread(item)) {
        state.roomCat = 'all';
        state.roomQuery = '';
        state.roomPendingOnly = false;
        if (el.roomSearch) el.roomSearch.value = '';
        savePref();
      }
      renderRoom();
      scrollRoomToEnd();
      refreshDesk().catch(function () { /* 무시 */ });
      refreshGemini().catch(function () { /* 무시 */ });
    } catch (e) {
      setReviewMsg(e.message || '등록하지 못했어요.', 'error');
    } finally {
      r.busy = false;
      button.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ 제미나이 업무 탭 */
  function execLabel(ai, mode) {
    if (ai === 'gemini') return mode === 'auto' ? '자동 실행' : '수동 호출 (Sheets/Drive)';
    if (ai === 'gpt') return mode === 'auto' ? '전용키/브라우저' : '수동 호출';
    return mode === 'auto' ? '자동 실행' : '수동 호출';
  }

  function updateGeminiBadges() {
    var n = Number(state.geminiNeeds || 0);
    if (el.tabGeminiBadge) {
      el.tabGeminiBadge.hidden = n <= 0;
      el.tabGeminiBadge.textContent = String(n);
    }
    if (el.geminiAlert) {
      el.geminiAlert.hidden = n <= 0;
      if (el.geminiAlertCount) el.geminiAlertCount.textContent = String(n);
    }
    if (el.geminiBanner) el.geminiBanner.hidden = n <= 0;
    if (el.geminiBannerSub) el.geminiBannerSub.textContent = n + '건';
  }

  async function copyTextSafe(text) {
    var ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e2) { ok = false; }
    }
    return ok;
  }

  function aiCallPromptText(ai, row) {
    if (ai === 'gemini') return geminiSummaryText();
    var lines = [
      '[MGD 통합 개발 관리실 · GPT 호출]',
      '현재 상태: ' + ((row && row.progress_status) || '대기'),
    ];
    if (row && row.call_reason) lines.push('호출 사유: ' + row.call_reason);
    lines.push('관리실 Google Sheets: https://docs.google.com/spreadsheets/d/1TxKYdLLfowtbUwJJwJugqjm2PffCX7Syu4tb9Glo0gk/edit');
    lines.push('비서실 V3.0: https://jiyun0719.github.io/ai-office-we/');
    lines.push('확인 후 관리실 시트(GPT 피드백 / AI 회의실) 또는 비서실에 검수 의견을 남겨 주세요.');
    return lines.join('\n');
  }

  function makeCallCopyBtn(ai, row) {
    var btn = h('button', 'ghost-btn', '📋 호출 메시지 복사');
    btn.type = 'button';
    btn.style.marginTop = '6px';
    btn.style.fontSize = '12px';
    btn.addEventListener('click', async function () {
      var ok = await copyTextSafe(aiCallPromptText(ai, row));
      btn.textContent = ok ? '✓ 복사됐어요' : '복사 실패';
      setTimeout(function () { btn.textContent = '📋 호출 메시지 복사'; }, 2200);
    });
    return btn;
  }

  function renderSyncList() {
    if (!el.syncList) return;
    el.syncList.innerHTML = '';
    var ais = state.syncAis || {};
    ['pickle', 'muse', 'gpt', 'gemini'].forEach(function (ai) {
      var row = ais[ai] || { ai: ai, execution_mode: ai === 'gemini' ? 'manual_call' : 'auto', progress_status: '대기', last_synced_at: null, needs_user_call: false };
      var mode = row.execution_mode === 'manual_call' ? 'manual_call' : 'auto';
      var li = h('li', 'sync-row');
      var top = h('div', 'sync-top');
      top.appendChild(authorBadge(ai));
      top.appendChild(h('span', 'exec-badge ' + (mode === 'auto' ? 'is-auto' : 'is-manual'), execLabel(ai, mode)));
      var when = h('span', 'sync-when', row.last_synced_at ? ('마지막 동기화 ' + fmtDateTime(row.last_synced_at)) : '마지막 동기화 아직 없음');
      top.appendChild(when);
      li.appendChild(top);
      var prog = h('div', 'sync-progress', row.progress_status || '대기');
      li.appendChild(prog);
      var syncMeta = h('div', 'sync-meta');
      var uCount = Number(row.unread_count != null ? row.unread_count : 0);
      var uBtn = h('button', 'ai-unread-badge ai-unread-btn' + (uCount > 0 ? ' is-hot' : ''), '미확인 ' + uCount + '건');
      uBtn.type = 'button';
      uBtn.dataset.unreadAi = ai;
      uBtn.setAttribute('aria-haspopup', 'dialog');
      uBtn.setAttribute('aria-label', (AI_LABEL[ai] || ai) + ' 미확인 ' + uCount + '건 목록 보기');
      uBtn.title = '눌러서 미확인 항목 목록 보기';
      syncMeta.appendChild(uBtn);
      syncMeta.appendChild(h('span', 'sync-checked', row.last_checked_at ? ('마지막 확인 ' + fmtKstDateTime(row.last_checked_at)) : '마지막 확인 아직 없음'));
      li.appendChild(syncMeta);
      if (row.needs_user_call) {
        li.appendChild(h('div', 'sync-call', '⚠️ 수동 호출 필요' + (row.call_reason ? ' · ' + row.call_reason : '')));
      }
      if (ai === 'gpt' || ai === 'gemini') {
        li.appendChild(makeCallCopyBtn(ai, row));
      }
      el.syncList.appendChild(li);
    });
  }

  /* ---------------------------- AI별 미확인 상세 목록 (2026-12-22)
     '미확인 N' 배지(버튼)를 누르면 그 AI 가 아직 확인·처리하지 않은 메시지·업무를 모달로 보여 준다.
     개수는 릴레이 /api/sync-status ais[ai].unread_count 와 unread_items 가 같은 규칙으로 뽑혀 100% 일치한다. */
  function unreadSummaryLine(row) {
    return [
      '답변 대기 ' + Number(row.pending_count || 0) + '건',
      '처리 전 기록 글 ' + Number(row.open_count || 0) + '건',
      '수신 전 ' + Number(row.unacked_count || 0) + '건',
      '수신 확인·작업 시작 ' + Number(row.in_progress_count || 0) + '건'
    ].join(' · ');
  }

  function unreadItemNode(it, ai) {
    var btn = h('button', 'unread-item');
    btn.type = 'button';
    btn.dataset.unreadItem = String(it.id || '');
    var top = h('div', 'unread-item-top');
    top.appendChild(authorBadge(it.author_ai || 'jiyun'));
    top.appendChild(h('span', 'unread-arrow', '→'));
    top.appendChild(authorBadge(it.target_ai || ai));
    if (it.kind === 'pending') {
      var rb = receiptBadge(it.receipt_state || 'sent');
      if (rb) top.appendChild(rb);
    } else {
      var wb = workBadge(it.work_status);
      top.appendChild(wb || h('span', 'life-badge', '처리 전'));
    }
    btn.appendChild(top);
    var meta = h('div', 'unread-item-meta');
    meta.appendChild(h('span', 'unread-when', fmtKstDateTime(it.created_at) || '시각 없음'));
    if (it.task_id) meta.appendChild(h('span', 'id-chip', String(it.task_id)));
    if (it.meeting_id) meta.appendChild(h('span', 'id-chip', String(it.meeting_id)));
    btn.appendChild(meta);
    btn.appendChild(h('div', 'unread-preview', it.preview || '(본문 미리보기 없음)'));
    btn.addEventListener('click', function () { jumpToUnreadItem(it); });
    return btn;
  }

  function renderUnreadModal() {
    var ai = state.unreadModalAi;
    if (!ai || !el.driveModal) return;
    var row = (state.syncAis || {})[ai] || {};
    var label = AI_LABEL[ai] || ai;
    var total = Number(row.unread_count != null ? row.unread_count : 0);
    var items = Array.isArray(row.unread_items) ? row.unread_items.slice() : [];
    var head = [authorBadge(ai), h('span', 'drive-modal-title unread-modal-title', '미확인 ' + total + '건')];
    if (!total) head.push(h('span', 'life-badge lc-done', '✓ 모두 확인'));
    var body = [h('div', 'unread-summary', unreadSummaryLine(row))];
    if (!total) {
      body.push(h('p', 'unread-empty', label + '가 아직 확인·처리하지 않은 메시지나 업무가 없어요.'));
    } else if (!items.length) {
      body.push(h('p', 'unread-empty', '미확인 목록을 불러오지 못했어요. 아래 새로고침을 눌러 주세요.'));
    } else {
      var list = h('ul', 'unread-list');
      items.forEach(function (it) { list.appendChild(unreadItemNode(it, ai)); });
      body.push(list);
      if (row.unread_truncated || total > items.length) {
        body.push(h('p', 'unread-more-note', '최신 ' + items.length + '건만 표시 · 전체 ' + total + '건'));
      }
      body.push(h('p', 'unread-hint', '항목을 누르면 회의실의 해당 대화로 이동해요.'));
    }
    var refreshBtn = h('button', 'ghost-btn unread-refresh', state.unreadBusy ? '불러오는 중…' : '🔄 새로고침');
    refreshBtn.type = 'button';
    refreshBtn.disabled = Boolean(state.unreadBusy);
    refreshBtn.addEventListener('click', function () {
      if (state.unreadBusy) return;
      state.unreadBusy = true;
      renderUnreadModal();
      Promise.resolve(refreshGemini()).finally(function () {
        state.unreadBusy = false;
        if (state.unreadModalAi) renderUnreadModal();
      });
    });
    var closeBtn = h('button', 'ghost-btn unread-close', '닫기');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);
    openGenericModal(head, body, [refreshBtn, closeBtn]);
    el.driveModal.setAttribute('aria-label', label + ' 미확인 목록');
    state.unreadModalAi = ai;
  }

  function openUnreadModal(ai) {
    if (['pickle', 'muse', 'gpt', 'gemini'].indexOf(ai) === -1) return;
    state.unreadModalAi = ai;
    renderUnreadModal();
  }

  // 항목을 누르면: 피드에 있으면 그 스레드를 열고, 최근 100건 밖이면 해당 방으로 이동한다.
  function jumpToUnreadItem(it) {
    if (!it || !it.id) return;
    var id = String(it.id);
    var feed = state.feed || [];
    var found = feed.some(function (f) { return String(f.id) === id; });
    if (!found && (it.meeting_id || it.board)) {
      var sib = feed.filter(function (f) {
        return (it.meeting_id && f.meeting_id === it.meeting_id) || (it.board && f.board === it.board);
      })[0];
      if (sib) { id = String(sib.id); found = true; }
    }
    closeModal();
    if (found) { openThreadFor(id); return; }
    var ch = ['all', 'pickle', 'muse', 'gpt', 'gemini'].indexOf(String(it.channel || 'all')) !== -1 ? String(it.channel || 'all') : 'all';
    if (isMobileViewport()) {
      openMobileRoom(ch);
    } else {
      state.roomCat = 'all';
      state.roomQuery = '';
      state.roomPendingOnly = false;
      state.roomMentionOnly = false;
      if (el.roomSearch) el.roomSearch.value = '';
      setChannel(ch);
      switchTab('room', true);
      renderRoom();
    }
    if (el.roomSync) {
      el.roomSync.textContent = '미확인 항목 ' + (it.task_id || it.id) + ' · 회의실 최근 100건 밖의 글이라 ' + (CHANNEL_LABEL[ch] || ch) + '으로 이동했어요';
    }
  }

  function geminiCard(t) {
    var li = h('li', 'gemini-card' + (t.final_approved ? ' is-approved' : (t.needs_user_call ? ' is-call' : '')));
    li.dataset.id = t.id;
    var top = h('div', 'gemini-card-top');
    top.appendChild(authorBadge(t.author_ai || 'jiyun'));
    var wb = workBadge(t.work_status);
    if (wb) top.appendChild(wb);
    top.appendChild(h('span', 'target-chip', '→ 제미나이'));
    if (t.needs_user_call) top.appendChild(h('span', 'call-badge', '✋ 수동 호출 필요'));
    if (t.final_approved) top.appendChild(h('span', 'work-badge ws-approved', '✓ 최종 승인'));
    top.appendChild(h('span', 'feed-meta', fmtDateTime(t.updated_at || t.created_at)));
    li.appendChild(top);

    var ids = h('div', 'gemini-ids');
    ids.appendChild(h('span', 'id-chip', '업무ID ' + (t.task_id || t.id)));
    if (t.meeting_id) ids.appendChild(h('span', 'id-chip', '회의 ' + t.meeting_id));
    if (t.sync_key) ids.appendChild(h('span', 'id-chip', 'sync ' + t.sync_key));
    li.appendChild(ids);

    if (t.topic) li.appendChild(h('div', 'feed-request', '주제 · ' + t.topic));
    var body = h('div', 'gemini-msg');
    richInto(body, String(t.message || ''));
    li.appendChild(body);

    if (t.reply) {
      var rbox = h('div', 'gemini-reply');
      rbox.appendChild(h('span', 'gemini-reply-label', '제미나이 결과'));
      richInto(rbox, String(t.reply));
      li.appendChild(rbox);
    }
    if (t.approval_note) {
      li.appendChild(h('div', 'gemini-approval', (t.final_approved ? '✓ 최종 승인' : '↩ 반려') + ' · ' + t.approval_note));
    }

    var foot = h('div', 'gemini-foot');
    var link = refLink(t.ref_url);
    if (link) foot.appendChild(link);
    var approveBtn = h('button', 'approve-btn' + (t.final_approved ? ' is-on' : ''), t.final_approved ? '✓ 최종 승인됨' : '✓ 최종 승인');
    approveBtn.type = 'button';
    approveBtn.dataset.approve = t.id;
    approveBtn.title = '지윤 님 최종 승인 (Google 로그인 전용)';
    approveBtn.disabled = Boolean(state.geminiBusy[t.id]) || Boolean(t.final_approved);
    foot.appendChild(approveBtn);
    var rejectBtn = h('button', 'reject-btn', '↩ 반려');
    rejectBtn.type = 'button';
    rejectBtn.dataset.reject = t.id;
    rejectBtn.title = '지윤 님 반려 → 수정 요청으로 돌려보내요';
    rejectBtn.disabled = Boolean(state.geminiBusy[t.id]);
    foot.appendChild(rejectBtn);
    li.appendChild(foot);
    return li;
  }

  function renderGeminiTasks() {
    if (!el.geminiTasks) return;
    var rows = state.geminiTasks || [];
    el.geminiTasks.innerHTML = '';
    if (el.geminiEmpty) el.geminiEmpty.hidden = rows.length > 0;
    rows.slice().reverse().forEach(function (t) {
      el.geminiTasks.appendChild(geminiCard(t));
    });
    updateGeminiBadges();
  }

  async function refreshGemini() {
    try {
      var sync = await api('/api/sync-status');
      state.syncAis = sync.ais || {};
      state.unansweredAlerts = Array.isArray(sync.unanswered_alerts) ? sync.unanswered_alerts : [];
      state.unansweredThreshold = Number(sync.unanswered_threshold_minutes != null ? sync.unanswered_threshold_minutes : 10);
      var tasks = await api('/api/gemini/tasks?limit=60');
      state.geminiTasks = tasks.tasks || [];
      state.geminiNeeds = Number(sync.needs_user_call_count != null ? sync.needs_user_call_count : (tasks.needs_user_call_count || 0));
      renderSyncList();
      renderGeminiTasks();
      updateGeminiBadges();
      collectDriveItems();
      renderDriveGallery();
      renderDashboard();
      if (state.unreadModalAi) renderUnreadModal();
      if (el.geminiSync) el.geminiSync.textContent = '마지막 동기화 ' + fmtTime(sync.server_time || new Date().toISOString());
    } catch (e) {
      if (el.geminiSync) el.geminiSync.textContent = e.message || '동기화 실패';
    }
  }

  async function approveGeminiTask(id, approved) {
    if (state.geminiBusy[id]) return;
    state.geminiBusy[id] = true;
    renderGeminiTasks();
    try {
      await api('/api/muse-chat/approve', { method: 'POST', body: { id: id, approved: approved } });
      delete state.geminiBusy[id];
      await refreshGemini();
      refreshRoom().catch(function () { /* 무시 */ });
      refreshDesk().catch(function () { /* 무시 */ });
    } catch (e) {
      delete state.geminiBusy[id];
      if (el.geminiSync) el.geminiSync.textContent = e.message || '승인 처리에 실패했어요';
      renderGeminiTasks();
    }
  }

  function geminiSummaryText() {
    var rows = (state.geminiTasks || []).filter(function (t) { return t.needs_user_call && !t.resolved; });
    if (!rows.length) return '지금은 호출이 필요한 제미나이 업무가 없어요.';
    var lines = ['[제미나이 호출 요약] 아래 업무를 제미나이에서 처리해 주세요. (AI 비서실 릴레이)'];
    rows.forEach(function (t, idx) {
      lines.push('');
      lines.push((idx + 1) + ') 업무ID ' + (t.task_id || t.id) + ' · 상태: ' + (t.work_status_label || WORK_LABEL[t.work_status] || '-') + ' · 작성: ' + (t.author_label || AI_LABEL[t.author_ai] || '-'));
      lines.push('   요청: ' + summarize(oneLine(t.message || t.summary || ''), 240));
      if (t.ref_url) lines.push('   결과물 링크: ' + t.ref_url);
    });
    lines.push('');
    lines.push('처리가 끝나면 결과를 Google Sheets에 적어 주세요. 피클이 비서실로 동기화하고 지윤 님이 최종 승인합니다.');
    return lines.join('\n');
  }

  async function copyGeminiSummary() {
    var text = geminiSummaryText();
    var ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e2) { ok = false; }
    }
    if (el.geminiCopy) {
      el.geminiCopy.textContent = ok ? '✓ 복사했어요' : '복사 실패 · 다시 시도';
      setTimeout(function () { if (el.geminiCopy) el.geminiCopy.textContent = '📋 호출 요약 복사'; }, 2200);
    }
  }

  /* ------------------------------------------------------------------ V3.0 총괄 디렉터: 채널·프로젝트·답장·대시보드·Drive */
  var CHANNEL_LABEL = { all: '전체 회의실', pickle: '피클 방', muse: '뮤즈 방', gpt: 'GPT 방', gemini: '제미나이 방' };
  var PROJECT_LABEL = { all: '전체', mgd: 'MGD 백화점 3D', 'ai-office': 'AI 비서실' };

  function syncChannelUi() {
    setActive(el.channelChips, 'channel', state.channel);
    updateRoomHint();
  }

  function setChannel(ch) {
    state.channel = ['all', 'pickle', 'muse', 'gpt', 'gemini'].indexOf(ch) !== -1 ? ch : 'all';
    if (state.channel !== 'all' && state.channel !== 'muse') state.target = state.channel;
    if (state.channel === 'muse') state.target = 'muse';
    setActive(el.targetChips, 'target', state.target);
    setActive(el.roomTargetChips, 'target', state.target);
    syncChannelUi();
    savePref();
    if (state.tab === 'room') { renderRoom(); scrollRoomToEnd(); }
  }

  function syncProjectUi() {
    setActive(el.projectChips, 'project', state.project);
  }

  function setProject(pid) {
    state.project = (pid === 'mgd' || pid === 'ai-office') ? pid : 'all';
    syncProjectUi();
    savePref();
    refreshDesk().catch(function () { /* 무시 */ });
    renderRoom();
    renderCollabFeed();
    renderDashboard();
    refreshCollab().catch(function () { /* 무시 */ });
  }

  function syncReplyBar() {
    if (!el.roomReplyBar) return;
    var ctx = state.replyCtx;
    if (!ctx) { el.roomReplyBar.hidden = true; el.roomReplyText.textContent = ''; return; }
    el.roomReplyBar.hidden = false;
    el.roomReplyText.textContent = (ctx.mode === 'quote' ? '❝ 인용: ' : '↩ 답장: ') + ctx.excerpt;
  }

  function startReply(item, mode) {
    var raw = item.reply && item.status === 'done' ? item.reply : item.message;
    var excerpt = summarize(oneLine(stripRoleHints(String(raw || ''))), 90);
    state.replyCtx = { id: item.id, excerpt: excerpt, mode: mode };
    if (mode === 'quote') {
      if (el.roomInput) el.roomInput.value = '❝ ' + excerpt + '\n' + (el.roomInput.value || '');
    }
    syncReplyBar();
    switchTab('room');
    if (el.roomInput) el.roomInput.focus();
  }

  function openThreadFor(itemId) {
    var item = (state.feed || []).filter(function (i) { return i.id === itemId || (i.task_id && i.task_id === itemId); })[0];
    if (!item) return;
    state.channel = 'all';
    state.roomCat = 'all';
    state.roomQuery = '';
    state.roomPendingOnly = false;
    state.roomMentionOnly = false;
    if (el.roomSearch) el.roomSearch.value = '';
    if (isMobileViewport()) state.mobile.room = 'all';   // 모바일: 전체 회의실 대화창으로 열기
    syncChannelUi();
    var key = threadKeyOf(item);
    state.roomOpen[key] = true;
    switchTab('room', true);
    renderRoom();
    var card = null;
    Array.prototype.forEach.call(document.querySelectorAll('#transcript .thread'), function (node) {
      if (!card && node.dataset.thread === key) card = node;
    });
    if (card) {
      card.scrollIntoView({ block: 'center' });
      card.classList.add('is-flash');
      setTimeout(function () { card.classList.remove('is-flash'); }, 2200);
    }
  }

  async function toggleItemFlag(itemId, field) {
    var item = (state.feed || []).filter(function (i) { return i.id === itemId; })[0];
    if (!item) return;
    var body = { id: itemId };
    body[field] = !item[field];
    try {
      var res = await api('/api/muse-chat/status', { method: 'POST', body: body });
      if (res && res.item) {
        state.feed = state.feed.map(function (i) { return i.id === itemId ? Object.assign({}, i, res.item) : i; });
      }
      renderRoom();
      refreshDesk().catch(function () { /* 무시 */ });
      refreshDashboard().catch(function () { /* 무시 */ });
      el.roomSync.textContent = field === 'pinned'
        ? (body.pinned ? '📌 상단에 고정했어요' : '📌 고정을 풀었어요')
        : (body.is_announcement ? '📢 전체 공지로 올렸어요' : '📢 공지를 해제했어요');
    } catch (e) {
      el.roomSync.textContent = e.message || '바꾸지 못했어요';
    }
  }

  /* ---------------------------- 승인함 판별 (2026-12-21 · MGD-007 오표시 수정)
     - 지윤 님 대상(target_ai === 'jiyun')이라는 이유만으로 승인함에 넣지 않는다.
       클로드 담당 업무처럼 지윤 님에게 배정·메모된 글(담당 상태 보류/대기, 결과 버전 미제출, GPT 검수 미요청)은 승인 대상이 아니다.
     - 실제 승인 대상: 명시적 승인 요청(needs_approval) · 재제출(resubmit) · 시트의 최종 요청/착수 요청(승인함 미결) · 지윤 님 대상 글 중 승인 요청 문구가 있는 경우.
     - 착수 승인(start)과 최종 승인(final)을 구분하고, 최종 승인은 GPT 검수 통과/조건부 통과일 때만 버튼을 붙인다. */
  var MGD_TASK_HEAD = '[MGD 업무 동기화';

  function isMgdTaskItem(item) {
    return Boolean(item) && String(item.message || '').indexOf(MGD_TASK_HEAD) === 0;
  }

  // AI 회의실 동기화 기록(ROOM-xxx). AI 간 회의·보고 글이므로 본문에 '승인 대기'가 있어도
  // 지윤 님 승인함에는 올리지 않는다(기록·히스토리는 그대로 유지).
  var ROOM_SYNC_HEAD = '[AI 회의실 동기화';
  function isRoomSyncItem(item) {
    return Boolean(item) && String(item.message || '').trim().indexOf(ROOM_SYNC_HEAD) === 0;
  }

  function addMgdMetaPart(out, part) {
    var m = /^([^:]+):\s*(.*)$/.exec(String(part || '').trim());
    if (!m) return;
    var key = m[1].trim();
    if (key) out[key] = m[2].trim();
  }

  function parseApprovalDecisions(text) {
    // "APR-001-S1 착수 승인(2026-12-20) [참고] · APR-001-F1 최종 승인(...)" → [{id, kind, decision}]
    return String(text || '').split(/\s+·\s+/).map(function (chunk) {
      var m = /^(\S+)\s+(착수|최종)\s*(승인|반려|보류|대기)/.exec(String(chunk || '').trim());
      if (!m) return null;
      return { id: m[1], kind: m[2] === '착수' ? 'start' : 'final', decision: m[3] };
    }).filter(Boolean);
  }

  function parseMgdTaskMeta(item) {
    if (!isMgdTaskItem(item)) return null;
    var out = { approvals: [] };
    // 첫 구조화 블록(헤더~승인함 줄)만 읽는다. 아래 'GPT 검수 근거' 본문 문장은 읽지 않는다.
    String(item.message || '').split('\n').slice(0, 9).forEach(function (line) {
      var t = String(line || '').trim();
      if (!t) return;
      if (/^(업무ID|담당 상태|착수 허용|최종 요청|최종 승인):/.test(t)) {
        t.split('·').forEach(function (part) { addMgdMetaPart(out, part); });
      } else if (/^승인함:/.test(t)) {
        out.approvals = parseApprovalDecisions(t.slice(t.indexOf(':') + 1));
      }
    });
    return out;
  }

  function mgdReviewVerdict(item, meta) {
    if (item && (item.gpt_review || item.review_verdict)) return String(item.gpt_review || item.review_verdict).trim();
    return meta ? String(meta['GPT 검수'] || '').trim() : '';
  }

  function mgdReviewConditions(item) {
    // 'GPT 검수 근거:' 줄에서 남은 필수 검수 조건 요약을 추출한다.
    var lines = String((item && item.message) || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var m = /^GPT 검수 근거:\s*(.*)$/.exec(String(lines[i] || '').trim());
      if (m) return m[1].trim();
    }
    return '';
  }

  function summarizeConditions(text, maxLen) {
    var t = oneLine(String(text || '')).trim();
    if (!t) return '';
    // 남은 조건 문장(필요·미완·미검증·미확인·조건·보존·검증·확인·승인·금지 등)만 골라 보여 준다.
    var parts = t.split(/[.;]\s+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var picked = parts.filter(function (s) {
      return /필요|미완|미검증|미확인|미검|조건|보존|검증|확인|승인|금지|필수|요구|한정/.test(s);
    });
    var out = picked.length ? picked.join(' ') : t;
    if (out.length > maxLen) out = out.slice(0, maxLen - 1).trim() + '…';
    return out;
  }

  function approvalAckSig(st) {
    // 조건(버전·검수 근거)이 바뀌면 이전 체크를 자동으로 무효화한다.
    return String((st && st.version) || '') + '|' + String((st && st.conditions) || '');
  }

  function mgdReviewStatus(item, meta) {
    // 'pass' | 'conditional' | 'blocked' — 서버 check_approval_gate 와 같은 기준.
    var verdict = mgdReviewVerdict(item, meta);
    var version = String((meta && meta['결과 버전']) || (item && (item.result_version || item.result_ver)) || '').trim();
    var sheetState = String((meta && meta['담당 상태']) || '').trim();
    if (!version || version === '미제출') return 'blocked';
    if (/보류|대기/.test(sheetState)) return 'blocked';
    if (!verdict) return 'blocked';
    if (/미요청|미완료|수정\s*요청|수정\s*대기|반려|보류|대기|증빙\s*요청/.test(verdict)) return 'blocked';
    if (/조건부\s*통과/.test(verdict)) return 'conditional';
    if (/검수\s*통과/.test(verdict) || verdict === '최종 승인') return 'pass';
    return 'blocked';
  }

  function mgdReviewPassed(item, meta) {
    return mgdReviewStatus(item, meta) !== 'blocked';
  }

  function mgdApprovalState(item, meta) {
    meta = meta || { approvals: [] };
    var approvals = meta.approvals || [];
    function decided(kind, id) {
      return approvals.some(function (a) {
        return a.kind === kind && a.decision === '승인' && (!id || a.id === id);
      });
    }
    var finalReq = String(meta['최종 요청'] || '').trim();
    var startReq = String(meta['착수 요청'] || '').trim();
    var verdict = mgdReviewVerdict(item, meta);
    var version = String(meta['결과 버전'] || '').trim();
    var reviewStatus = mgdReviewStatus(item, meta);
    var reviewOk = reviewStatus !== 'blocked';
    var conditional = reviewStatus === 'conditional';
    var conditions = conditional ? mgdReviewConditions(item) : '';
    var pendingFinal = false;
    var pendingStart = false;
    if (finalReq) pendingFinal = !decided('final', finalReq);
    else if (item.needs_approval === true || item.work_status === 'resubmit') pendingFinal = true;
    if (!pendingFinal && startReq) pendingStart = !decided('start', startReq);
    if (pendingFinal) {
      return { pending: true, kind: 'final', reviewOk: reviewOk, conditional: conditional, conditions: conditions, verdict: verdict, version: version };
    }
    if (pendingStart) {
      return { pending: true, kind: 'start', reviewOk: true, conditional: false, conditions: '', verdict: verdict, version: version };
    }
    return { pending: false, kind: '', reviewOk: reviewOk, conditional: conditional, conditions: conditions, verdict: verdict, version: version };
  }

  function webApprovalRequestKind(item) {
    if (isRoomSyncItem(item)) return '';
    var explicit = String(item.approval_kind || item.approval_type || item.request_kind || '').trim().toLowerCase();
    if (explicit === 'start' || explicit === '착수' || explicit === '착수 승인') return 'start';
    if (explicit === 'final' || explicit === '최종' || explicit === '최종 승인') return 'final';
    var text = String(item.message || '');
    if (!/승인\s*(요청|부탁|해\s*주세요|해줘|대기|필요)|승인을\s*요청/.test(text)) return '';
    if (/착수\s*승인|\[착수\]|승인\s*종류\s*[:：]?\s*착수/.test(text)) return 'start';
    if (/최종\s*승인|\[최종\]|승인\s*종류\s*[:：]?\s*최종/.test(text)) return 'final';
    return 'final';
  }

  function webApprovalState(item) {
    if (item.needs_approval === true) return { pending: true, kind: 'final', reviewOk: true, verdict: '', version: '' };
    if (item.work_status === 'resubmit') return { pending: true, kind: 'final', reviewOk: true, verdict: '', version: '' };
    // AI 회의실 동기화(ROOM-xxx) 기록은 일반 AI 회의·보고 글이다. 실제 승인 플래그(needs_approval·재제출)가 있을 때만 승인함에 넣는다.
    if (isRoomSyncItem(item)) return { pending: false, kind: '', reviewOk: true, verdict: '', version: '' };
    // 지윤 님 대상 글이라도 실제 '승인 요청'인 경우에만 승인함에 넣는다.
    if (item.target_ai === 'jiyun') {
      var kind = webApprovalRequestKind(item);
      if (kind) return { pending: true, kind: kind, reviewOk: true, verdict: '', version: '' };
    }
    return { pending: false, kind: '', reviewOk: true, verdict: '', version: '' };
  }

  function approvalState(item) {
    if (!item || item.final_approved === true || item.resolved === true) return { pending: false, kind: '', reviewOk: false };
    if (isMgdTaskItem(item)) return mgdApprovalState(item, parseMgdTaskMeta(item));
    return webApprovalState(item);
  }

  function approvalPending() {
    return (state.feed || []).filter(function (i) { return approvalState(i).pending; }).filter(projectMatch);
  }

  async function refreshDashboard() {
    try {
      var usage = await api('/api/usage');
      state.usage = usage;
      var audits = await api('/api/audit-logs?limit=8');
      state.audits = audits.logs || [];
      if (el.usageSync) el.usageSync.textContent = '실측 · ' + fmtTime(usage.server_time || new Date().toISOString());
      renderDashboard();
    } catch (e) {
      if (el.usageNote) el.usageNote.textContent = e.message || '사용량을 불러오지 못했어요';
    }
  }

  function renderUsage() {
    if (!el.usageGrid) return;
    el.usageGrid.innerHTML = '';
    var u = state.usage;
    if (!u) {
      el.usageGrid.appendChild(h('div', 'usage-empty', '사용량을 불러오는 중…'));
      return;
    }
    var cells = [
      ['오늘 처리', u.items_today + '건'],
      ['전체 보관', u.items_total + '건'],
      ['오늘 답변', u.replies_today + '건'],
      ['오늘 회의 턴', u.meeting_turns_today + '턴'],
      ['협업 글', u.collab_items + '건'],
      ['제미나이 업무', u.gemini_tasks + '건'],
      ['오늘 동기화', u.sync_count_today + '회'],
      ['유료 API 과금', '₩' + Number(u.paid_api_cost_krw || 0).toLocaleString('ko-KR')]
    ];
    cells.forEach(function (c) {
      var cell = h('div', 'usage-cell');
      cell.appendChild(h('span', 'usage-label', c[0]));
      cell.appendChild(h('b', 'usage-value', c[1]));
      el.usageGrid.appendChild(cell);
    });
    if (el.usageNote) {
      el.usageNote.textContent = (u.credits_note || '') + '\n외부 구독(GPT · 제미나이 · 피클): 외부 구독 — 웹에서 확인 · API 과금 0원';
    }
  }

  function manualItemsFor(ai) {
    return (state.feed || []).filter(function (i) {
      if (i.status !== 'pending' || !projectMatch(i)) return false;
      var isManual = i.execution_mode === 'manual_call' || String(i.source) === 'gpt' || String(i.source) === 'gemini';
      return isManual && (String(i.source) === ai || aiKeyOf(i.target_ai) === ai);
    }).length;
  }

  function aiStateBadge(ai, row) {
    // GPT·제미나이는 절대 '자동 작업 중'으로 표시하지 않는다(수동 호출 대기 / 수동 확인 필요 / 전용키 대기)
    var text, cls;
    if (ai === 'gpt' || ai === 'gemini') {
      var manual = manualItemsFor(ai);
      if (row.needs_user_call || manual > 0) { text = '수동 호출 대기' + (manual > 0 ? ' ' + manual : ''); cls = 'is-wait-manual'; }
      else if (ai === 'gpt' && row.key_configured) { text = '전용키 대기'; cls = 'is-key'; }
      else { text = '수동 확인 필요'; cls = 'is-manual'; }
    } else {
      var src = ai === 'pickle' ? ['pickle'] : ['web', 'agent-room'];
      var waiting = (state.feed || []).filter(function (i) { return i.status === 'pending' && src.indexOf(String(i.source)) >= 0; }).length;
      text = waiting > 0 ? ('자동 작업 · 처리 대기 ' + waiting) : '자동 작업';
      cls = 'is-auto';
    }
    return h('span', 'ai-state ' + cls, text);
  }

  function approvalItemNode(item) {
    var st = approvalState(item);
    var kind = st.kind === 'start' ? 'start' : 'final';
    var blocked = kind === 'final' && st.reviewOk === false;
    var li = h('li', 'approval-item');
    li.dataset.id = item.id;
    li.dataset.approvalKind = kind;
    var top = h('div', 'approval-top');
    top.appendChild(authorBadge(itemAuthor(item)));
    var wb = workBadge(item.work_status);
    if (wb) top.appendChild(wb);
    if (item.task_id) top.appendChild(h('span', 'id-chip', item.task_id));
    if (blocked) {
      var blockedBadge = h('span', 'approval-kind is-blocked', '검수 미완료 · 최종 승인 불가');
      blockedBadge.title = 'GPT 검수: ' + (st.verdict || '미요청') + (st.version ? ' · 결과 버전: ' + st.version : '');
      top.appendChild(blockedBadge);
    } else {
      top.appendChild(h('span', 'approval-kind ' + (kind === 'start' ? 'is-start' : 'is-final'), kind === 'start' ? '🚀 착수 승인' : '✓ 최종 승인'));
    }
    li.appendChild(top);
    if (isMgdTaskItem(item)) {
      // 시트 동기화 업무는 첫 구조화 블록의 실제 상태만 보여 준다(업무명 · 담당 · 상태 · 결과 버전 · GPT 검수).
      var meta = parseMgdTaskMeta(item) || {};
      var lines = String(item.message || '').split('\n');
      var taskLine = lines.filter(function (l) { return /^업무:/.test(String(l).trim()); })[0];
      li.appendChild(h('div', 'approval-text', summarize(oneLine(taskLine ? taskLine.replace(/^업무:\s*/, '') : String(item.message || '')), 80)));
      var metaBits = [];
      if (meta['담당']) metaBits.push('담당 ' + meta['담당']);
      if (meta['담당 상태']) metaBits.push('담당 상태 ' + meta['담당 상태']);
      if (meta['결과 버전']) metaBits.push('결과 ' + meta['결과 버전']);
      if (meta['GPT 검수']) metaBits.push('GPT 검수 ' + meta['GPT 검수']);
      var apStage = reviewStageOf(item) || String(meta['자동 검수'] || '').trim();
      if (apStage) metaBits.push('자동 검수 ' + apStage);
      var apWorkStage = workStageOf(item);
      if (apWorkStage) metaBits.push('업무 상태 ' + apWorkStage);
      if (metaBits.length) li.appendChild(h('div', 'approval-meta', metaBits.join(' · ')));
    } else {
      li.appendChild(h('div', 'approval-text', summarize(oneLine(String(item.reply || item.message || '')), 80)));
    }
    // 조건부 통과 최종 승인: 남은 필수 검수 조건을 보여 주고, 체크 전에는 최종 승인 버튼을 비활성화한다.
    var conditional = kind === 'final' && !blocked && st.conditional === true;
    var ackMap = state.approvalAck || (state.approvalAck = {});
    var ackSig = approvalAckSig(st);
    var acked = Boolean(ackMap[item.id]) && ackMap[item.id] === ackSig;
    if (conditional) {
      var condBox = h('div', 'approval-conditions');
      condBox.appendChild(h('div', 'approval-cond-label', '남은 필수 검수 조건 · 조건부 통과'));
      var condText = summarizeConditions(st.conditions, 260);
      var condBody = h('div', 'approval-cond-text', condText || 'GPT 검수 근거에 남은 조건이 적혀 있지 않아요. 시트의 GPT 검수 근거를 확인해 주세요.');
      if (st.conditions) condBody.title = st.conditions;
      condBox.appendChild(condBody);
      li.appendChild(condBox);
      var checkLabel = h('label', 'approval-cond-check');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.condAck = item.id;
      cb.dataset.condSig = ackSig;
      cb.checked = acked;
      checkLabel.appendChild(cb);
      checkLabel.appendChild(h('span', '', '남은 필수 검수 조건을 확인·충족했습니다'));
      li.appendChild(checkLabel);
      li.appendChild(h('div', 'approval-cond-hint' + (acked ? ' is-ready' : ''), acked
        ? '조건 충족 확인됨 · 이제 최종 승인할 수 있어요.'
        : '체크하기 전에는 최종 승인 버튼이 비활성화됩니다.'));
    }
    var foot = h('div', 'approval-foot');
    var link = refLink(item.ref_url);
    if (link) foot.appendChild(link);
    if (!blocked) {
      var b1 = h('button', 'approve-btn', kind === 'start' ? '🚀 착수 승인' : '✓ 최종 승인');
      b1.type = 'button'; b1.dataset.actApprove = item.id; b1.dataset.approved = '1'; b1.dataset.approvalKind = kind;
      if (conditional) { b1.dataset.condRequired = '1'; b1.dataset.condSig = ackSig; }
      b1.disabled = Boolean(state.geminiBusy[item.id]) || (conditional && !acked);
      var b2 = h('button', 'reject-btn', '↩ 반려');
      b2.type = 'button'; b2.dataset.actApprove = item.id; b2.dataset.approved = '0'; b2.dataset.approvalKind = kind;
      b2.disabled = Boolean(state.geminiBusy[item.id]);
      foot.appendChild(b1); foot.appendChild(b2);
    }
    li.appendChild(foot);
    return li;
  }

  function unansweredThresholdLabel() {
    var n = Number(state.unansweredThreshold);
    return (isNaN(n) ? 10 : n) + '분';
  }

  // 미응답 메시지 재확인 목록: 기준 시간을 넘긴 대기 항목과 재확인 횟수를 보여 준다.
  function renderUnanswered() {
    if (!el.unansweredList) return;
    var alerts = Array.isArray(state.unansweredAlerts) ? state.unansweredAlerts : [];
    el.unansweredList.innerHTML = '';
    if (el.unansweredCount) el.unansweredCount.textContent = String(alerts.length);
    if (el.unansweredEmpty) {
      el.unansweredEmpty.hidden = alerts.length > 0;
      el.unansweredEmpty.textContent = unansweredThresholdLabel() + ' 넘게 답을 기다리는 메시지가 없어요.';
    }
    alerts.forEach(function (a) {
      var li = h('li', 'unanswered-item');
      li.dataset.id = a.id || '';
      var top = h('div', 'unanswered-top');
      if (a.target_ai) top.appendChild(authorBadge(a.target_ai));
      else top.appendChild(h('span', 'author-badge', a.target_label || '대상 미정'));
      top.appendChild(h('span', 'unanswered-age', Math.max(1, Math.round(Number(a.age_minutes || 0))) + '분 경과'));
      var rb = receiptBadge(a.receipt_state);
      if (rb) top.appendChild(rb);
      if (a.recheck_count) top.appendChild(h('span', 'unanswered-recheck-count', '🔁 재확인 ' + a.recheck_count + '회'));
      li.appendChild(top);
      li.appendChild(h('div', 'unanswered-msg', a.message_preview || ''));
      var btn = h('button', 'ghost-btn unanswered-btn', '🔁 이 항목 재확인');
      btn.type = 'button';
      btn.dataset.recheckId = a.id || '';
      btn.disabled = Boolean(state.unansweredBusy);
      li.appendChild(btn);
      el.unansweredList.appendChild(li);
    });
    if (el.unansweredRecheck) el.unansweredRecheck.disabled = Boolean(state.unansweredBusy);
  }

  async function recheckUnanswered(id) {
    if (state.unansweredBusy) return;
    state.unansweredBusy = true;
    renderUnanswered();
    try {
      await api('/api/muse-chat/recheck', { method: 'POST', body: id ? { id: id } : {} });
      await refreshGemini();
    } catch (e) {
      if (el.unansweredEmpty) { el.unansweredEmpty.hidden = false; el.unansweredEmpty.textContent = e.message || '재확인에 실패했어요.'; }
    } finally {
      state.unansweredBusy = false;
      renderUnanswered();
    }
  }

  function renderDashboard() {
    if (!el.dashAiCards) return;
    var feed = (state.feed || []).filter(projectMatch);
    var unacked = feed.filter(function (i) { return i.status === 'done' && i.acked === false && i.reply; }).length;
    var reviewing = feed.filter(function (i) { return (i.work_status === 'review' || i.work_status === 'revision') && i.final_approved !== true && i.resolved !== true; }).length;
    var approvals = approvalPending();
    var unanswered = (state.unansweredAlerts || []).length;
    if (el.alertUnacked) el.alertUnacked.textContent = String(unacked);
    if (el.alertReview) el.alertReview.textContent = String(reviewing);
    if (el.alertApproval) el.alertApproval.textContent = String(approvals.length);
    if (el.alertCall) el.alertCall.textContent = String((state.geminiNeeds || 0) + manualItemsFor('gpt'));
    if (el.alertUnanswered) el.alertUnanswered.textContent = String(unanswered);
    if (el.mAlertUnacked) el.mAlertUnacked.textContent = String(unacked);
    if (el.mAlertReview) el.mAlertReview.textContent = String(reviewing);
    if (el.mAlertApproval) el.mAlertApproval.textContent = String(approvals.length);
    if (el.mAlertCall) el.mAlertCall.textContent = String((state.geminiNeeds || 0) + manualItemsFor('gpt'));
    if (el.mAlertUnanswered) el.mAlertUnanswered.textContent = String(unanswered);

    // AI 4종 상태 카드 (미확인 메시지 수 · 마지막 확인 시각 KST · 수명주기 현황)
    el.dashAiCards.innerHTML = '';
    var ais = state.syncAis || {};
    ['pickle', 'muse', 'gpt', 'gemini'].forEach(function (ai) {
      var row = ais[ai] || { execution_mode: ai === 'gemini' || ai === 'gpt' ? 'manual_call' : 'auto', progress_status: '대기', last_synced_at: null, needs_user_call: false, key_configured: false };
      var li = h('li', 'ai-card ai-card-' + ai);
      li.dataset.openAi = ai;
      if (isMobileViewport()) li.title = (AI_LABEL[ai] || ai) + ' 방 열기';
      var top = h('div', 'ai-card-top');
      top.appendChild(authorBadge(ai));
      top.appendChild(aiStateBadge(ai, row));
      var unreadN = Number(row.unread_count != null ? row.unread_count : 0);
      var unackedN = Number(row.unacked_count != null ? row.unacked_count : 0);
      var inprogN = Number(row.in_progress_count != null ? row.in_progress_count : 0);
      var unreadBadge = h('button', 'ai-unread-badge ai-card-unread ai-unread-btn' + (unreadN > 0 ? ' is-hot' : ''), '미확인 ' + unreadN);
      unreadBadge.type = 'button';
      unreadBadge.dataset.unreadAi = ai;
      unreadBadge.setAttribute('aria-haspopup', 'dialog');
      unreadBadge.setAttribute('aria-label', (AI_LABEL[ai] || ai) + ' 미확인 ' + unreadN + '건 목록 보기');
      unreadBadge.title = '눌러서 미확인 항목 목록 보기 · 답변 대기 ' + Number(row.pending_count || 0) + '건 · 수신 전 ' + unackedN + '건 · 작업 시작 ' + inprogN + '건';
      top.appendChild(unreadBadge);
      li.appendChild(top);
      li.appendChild(h('div', 'ai-card-progress', row.progress_status || '대기'));
      if (ai === 'gpt') {
        var stageSummary = reviewStageSummaryText();
        if (stageSummary) li.appendChild(h('div', 'ai-card-review', 'GPT 검수: ' + stageSummary));
      }
      var when = row.last_synced_at ? ('마지막 동기화 ' + fmtDateTime(row.last_synced_at)) : '마지막 동기화 아직 없음';
      li.appendChild(h('div', 'ai-card-when', when));
      li.appendChild(h('div', 'ai-card-checked ai-card-lastchecked', row.last_checked_at ? ('마지막 확인 ' + fmtKstDateTime(row.last_checked_at)) : '마지막 확인 아직 없음'));
      if (row.needs_user_call) li.appendChild(h('div', 'ai-card-call', '⚠️ ' + (row.call_reason || '지윤 님 호출이 필요해요')));
      if (ai === 'gpt' || ai === 'gemini') li.appendChild(makeCallCopyBtn(ai, row));
      el.dashAiCards.appendChild(li);
    });

    // 미응답 메시지 재확인 목록
    renderUnanswered();

    // GPT 자동 검수 5단계 + 수동 검수 분기 현황
    if (el.reviewStageList) {
      var reviewStages = reviewStagesFromState();
      el.reviewStageList.innerHTML = '';
      var reviewTotal = 0;
      REVIEW_STAGE_ORDER.concat([REVIEW_MANUAL_STAGE]).forEach(function (stage) {
        var ids = reviewStages[stage] || [];
        reviewTotal += ids.length;
        var li = h('li', 'review-stage-row rs-' + reviewStageClass(stage));
        li.dataset.stage = stage;
        var head = h('div', 'review-stage-head');
        head.appendChild(h('span', 'review-stage-name', stage));
        head.appendChild(h('span', 'review-stage-n', String(ids.length)));
        li.appendChild(head);
        var chips = h('div', 'review-stage-ids');
        ids.forEach(function (tid) { chips.appendChild(h('span', 'id-chip', tid)); });
        li.appendChild(chips);
        el.reviewStageList.appendChild(li);
      });
      if (el.reviewStageCount) el.reviewStageCount.textContent = String(reviewTotal);
      if (el.reviewStageEmpty) el.reviewStageEmpty.hidden = reviewTotal > 0;
    }

    // 8단계 업무 상태 현황
    if (el.workStageList) {
      var workStages = workStagesFromState();
      el.workStageList.innerHTML = '';
      var workTotal = 0;
      WORK_STAGE_ORDER.forEach(function (stage) {
        var ids = workStages[stage] || [];
        workTotal += ids.length;
        var li = h('li', 'work-stage-item wst-' + (WORK_STAGE_CLASS[stage] || 'wait'));
        li.dataset.stage = stage;
        var name = h('span', 'work-stage-name', stage);
        var n = h('span', 'work-stage-n', String(ids.length));
        li.appendChild(name); li.appendChild(n);
        if (ids.length) li.title = ids.join(', ');
        el.workStageList.appendChild(li);
      });
      if (el.workStageCount) el.workStageCount.textContent = String(workTotal);
    }

    // 핵심 요약 보고 5항목
    if (el.reportSummaryList) {
      var summaryRows = reportSummaryFromState();
      el.reportSummaryList.innerHTML = '';
      if (el.reportSummaryEmpty) el.reportSummaryEmpty.hidden = Boolean(summaryRows);
      (summaryRows || []).forEach(function (row) {
        el.reportSummaryList.appendChild(h('dt', 'report-summary-key', row.k));
        el.reportSummaryList.appendChild(h('dd', 'report-summary-val', row.v));
      });
    }

    // 승인함
    if (el.approvalList) {
      el.approvalList.innerHTML = '';
      if (el.approvalEmpty) el.approvalEmpty.hidden = approvals.length > 0;
      if (el.approvalCount) el.approvalCount.textContent = String(approvals.length);
      approvals.slice(-6).reverse().forEach(function (item) {
        el.approvalList.appendChild(approvalItemNode(item));
      });
    }

    // 모바일 전용 승인함 탭(전체 목록)과 하단 탭 배지
    if (el.mApprovalList) {
      el.mApprovalList.innerHTML = '';
      if (el.mApprovalEmpty) el.mApprovalEmpty.hidden = approvals.length > 0;
      if (el.mApprovalCount) el.mApprovalCount.textContent = String(approvals.length);
      approvals.slice().reverse().forEach(function (item) {
        el.mApprovalList.appendChild(approvalItemNode(item));
      });
    }
    if (el.mtabApprovalBadge) {
      el.mtabApprovalBadge.hidden = approvals.length === 0;
      el.mtabApprovalBadge.textContent = String(approvals.length);
    }
    if (el.moreGeminiBadge) {
      var gn = Number(state.geminiNeeds || 0);
      el.moreGeminiBadge.hidden = gn <= 0;
      el.moreGeminiBadge.textContent = String(gn);
    }

    // 통합 업무 현황판 (업무ID 가 붙은 항목)
    if (el.taskBoard) {
      el.taskBoard.innerHTML = '';
      var tasks = feed.filter(function (i) { return (i.task_id && (i.work_status || i.target_ai || i.author_ai)) || i.work_status; });
      if (el.taskBoardEmpty) el.taskBoardEmpty.hidden = tasks.length > 0;
      if (el.boardCount) el.boardCount.textContent = String(tasks.length);
      tasks.slice(-12).reverse().forEach(function (item) {
        var tr = document.createElement('tr');
        var tdId = document.createElement('td');
        var idBtn = h('button', 'id-chip id-chip-btn', item.task_id || item.id);
        idBtn.type = 'button'; idBtn.dataset.openItem = item.id; idBtn.title = '연결된 채팅 스레드 보기';
        tdId.appendChild(idBtn);
        tr.appendChild(tdId);
        var tdSt = document.createElement('td');
        var wb = workBadge(item.work_status);
        tdSt.appendChild(wb || h('span', 'work-badge', '상태 없음'));
        var boardStage = reviewStageOf(item);
        if (boardStage) tdSt.appendChild(reviewStageBadge(boardStage));
        var boardWorkStage = workStageOf(item);
        if (boardWorkStage && boardWorkStage !== boardStage) tdSt.appendChild(workStageBadge(boardWorkStage));
        if (item.priority === 'urgent') tdSt.appendChild(h('span', 'extra-badge is-urgent', '긴급'));
        tr.appendChild(tdSt);
        var tdWho = document.createElement('td');
        var aKey = itemAuthor(item);
        var tKey = aiKeyOf(item.target_ai) || aiKeyOf(item.source) || '';
        tdWho.textContent = (AI_SHORT[aKey] || aKey) + (tKey ? ' → ' + (AI_SHORT[tKey] || tKey) : '');
        tr.appendChild(tdWho);
        var tdSum = document.createElement('td');
        tdSum.className = 'task-sum';
        var sumBtn = h('button', 'task-sum-btn', summarize(oneLine(String(item.reply || item.message || '')), 48));
        sumBtn.type = 'button'; sumBtn.dataset.openItem = item.id;
        tdSum.appendChild(sumBtn);
        tr.appendChild(tdSum);
        el.taskBoard.appendChild(tr);
      });
    }

    // 최근 변경 이력
    if (el.auditList) {
      el.auditList.innerHTML = '';
      if (el.auditEmpty) el.auditEmpty.hidden = (state.audits || []).length > 0;
      if (el.auditCount) el.auditCount.textContent = String((state.audits || []).length);
      (state.audits || []).forEach(function (log) {
        var li = h('li', 'audit-row');
        li.appendChild(h('span', 'audit-when', fmtDateTime(log.at) || ''));
        li.appendChild(h('span', 'audit-actor', log.actor === 'jiyun07199@gmail.com' ? '지윤 님' : String(log.actor || '').replace('ai:', '') || '-'));
        li.appendChild(h('span', 'audit-action', String(log.action || '')));
        li.appendChild(h('span', 'audit-note', (log.task_id ? '[' + log.task_id + '] ' : '') + (log.note || (log.to_status ? (log.from_status || '-') + ' → ' + log.to_status : ''))));
        el.auditList.appendChild(li);
      });
    }
    renderUsage();
  }

  function approvalActionFromButton(btn) {
    if (!btn || btn.disabled) return;
    var id = btn.dataset.actApprove;
    var approved = btn.dataset.approved === '1';
    var kind = btn.dataset.approvalKind || '';
    var needsCond = btn.dataset.condRequired === '1';
    var ackMap = state.approvalAck || {};
    var acked = Boolean(ackMap[id]) && ackMap[id] === (btn.dataset.condSig || '');
    if (approved && needsCond && !acked) return;
    approveItem(id, approved, kind, approved && needsCond ? true : undefined);
  }

  function approvalAckFromInput(input) {
    var id = input.dataset.condAck;
    if (!id) return;
    if (!state.approvalAck) state.approvalAck = {};
    if (input.checked) state.approvalAck[id] = input.dataset.condSig || true; else delete state.approvalAck[id];
    renderDashboard();
  }

  function setApprovalMessage(msg) {
    [el.approvalMsg, el.mApprovalMsg].forEach(function (node) {
      if (!node) return;
      node.textContent = msg || '';
      node.hidden = !msg;
    });
  }

  async function approveItem(id, approved, approvalKind, conditionsMet) {
    if (state.geminiBusy[id]) return;
    state.geminiBusy[id] = true;
    setApprovalMessage('');
    renderGeminiTasks();
    renderDashboard();
    try {
      var body = { id: id, approved: approved };
      if (approvalKind) body.approval_kind = approvalKind;
      if (approved && conditionsMet) body.conditions_met = true;
      await api('/api/muse-chat/approve', { method: 'POST', body: body });
      delete state.geminiBusy[id];
      if (state.approvalAck) delete state.approvalAck[id];
      await refreshGemini();
      refreshRoom().catch(function () { /* 무시 */ });
      refreshDesk().catch(function () { /* 무시 */ });
      refreshDashboard().catch(function () { /* 무시 */ });
    } catch (e) {
      delete state.geminiBusy[id];
      var msg = e.message || '승인 처리에 실패했어요';
      setApprovalMessage(msg);
      if (el.geminiSync) el.geminiSync.textContent = msg;
      renderGeminiTasks();
      renderDashboard();
    }
  }

  /* ---------------------------- Drive 결과물 · 보고서 보관함 ---------------------------- */
  function collectDriveItems() {
    var map = {};
    function add(row) {
      var link = safeUrl(row.ref_url);
      var imgs = [].concat(row.images || [], row.reply_images || []).filter(function (im) { return im && validImageSrc(im.data_url); });
      var files = [].concat(row.files || [], row.reply_files || []).filter(function (f) { return f && f.name; });
      if (!link && !imgs.length && !files.length) return;
      var id = String(row.id || row.task_id || '');
      if (!id || map[id]) return;
      map[id] = {
        id: id, task_id: row.task_id || null,
        title: summarize(oneLine(stripRoleHints(String(row.reply || row.message || ''))), 64),
        ref_url: link, images: imgs, files: files,
        author_ai: aiKeyOf(row.author_ai) || 'jiyun', work_status: row.work_status || null,
        updated_at: row.updated_at || row.replied_at || row.created_at || null,
        topic: row.topic || row.board || null
      };
    }
    (state.geminiTasks || []).forEach(add);
    (state.feed || []).forEach(add);
    state.driveItems = Object.keys(map).map(function (k) { return map[k]; });
  }

  function renderDriveGallery() {
    if (!el.driveGrid) return;
    el.driveGrid.innerHTML = '';
    var rows = state.driveItems || [];
    if (el.driveEmpty) el.driveEmpty.hidden = rows.length > 0;
    if (el.driveCount) el.driveCount.textContent = String(rows.length);
    rows.slice().reverse().slice(0, 12).forEach(function (d) {
      var btn = h('button', 'drive-card');
      btn.type = 'button';
      btn.dataset.driveId = d.id;
      var thumb = h('div', 'drive-thumb');
      if (d.images.length) {
        var im = document.createElement('img');
        im.src = d.images[0].data_url;
        im.alt = d.images[0].name || '미리보기';
        im.loading = 'lazy';
        thumb.appendChild(im);
      } else {
        thumb.appendChild(h('span', 'drive-thumb-ico', d.ref_url ? refLinkLabel(d.ref_url).split(' ')[0] : '📎'));
      }
      btn.appendChild(thumb);
      btn.appendChild(h('span', 'drive-title', d.title));
      var meta = [];
      if (d.task_id) meta.push(d.task_id);
      meta.push(WORK_LABEL[d.work_status] || '자료');
      if (d.updated_at) meta.push(fmtDateTime(d.updated_at));
      btn.appendChild(h('span', 'drive-meta', meta.join(' · ')));
      el.driveGrid.appendChild(btn);
    });
  }

  function openGenericModal(headNodes, bodyNodes, footNodes) {
    if (!el.driveModal) return;
    state.unreadModalAi = null;
    el.driveModal.setAttribute('aria-label', 'Drive 자료 미리보기');
    [el.driveModalHead, el.driveModalBody, el.driveModalFoot].forEach(function (box) { box.innerHTML = ''; });
    (headNodes || []).forEach(function (n) { el.driveModalHead.appendChild(n); });
    (bodyNodes || []).forEach(function (n) { el.driveModalBody.appendChild(n); });
    (footNodes || []).forEach(function (n) { el.driveModalFoot.appendChild(n); });
    el.driveModal.hidden = false;
    document.body.classList.add('modal-open');
  }

  function closeModal() {
    if (!el.driveModal || el.driveModal.hidden) return;
    el.driveModal.hidden = true;
    state.unreadModalAi = null;
    document.body.classList.remove('modal-open');
  }

  function openDriveModal(id) {
    var d = (state.driveItems || []).filter(function (x) { return x.id === id; })[0];
    if (!d) return;
    state.driveOpenId = id;
    var head = [];
    head.push(authorBadge(d.author_ai));
    var wb = workBadge(d.work_status);
    if (wb) head.push(wb);
    head.push(h('span', 'drive-modal-title', d.title));
    var body = [];
    d.images.forEach(function (im) {
      var btn = h('button', 'img-thumb drive-preview-img');
      btn.type = 'button';
      var img = document.createElement('img');
      img.src = im.data_url; img.alt = im.name || '미리보기';
      btn.appendChild(img);
      btn.addEventListener('click', function () { openLightbox(im.data_url, im.name || '사진'); });
      body.push(btn);
    });
    var frow = filesRow(d.files);
    if (frow) body.push(frow);
    var metaBits = [];
    if (d.task_id) metaBits.push('업무ID ' + d.task_id);
    if (d.topic) metaBits.push(d.topic);
    if (d.updated_at) metaBits.push(fmtDateTime(d.updated_at));
    if (metaBits.length) body.push(h('div', 'drive-modal-meta', metaBits.join(' · ')));
    if (d.ref_url) body.push(h('div', 'drive-modal-url', d.ref_url));
    var foot = [];
    if (d.ref_url) {
      var a = h('a', 'ref-link drive-open', '🔗 Drive/Sheets 열기');
      a.href = d.ref_url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      foot.push(a);
    }
    var closeBtn = h('button', 'ghost-btn', '닫기');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);
    foot.push(closeBtn);
    openGenericModal(head, body, foot);
  }

  async function openAuditModal(item) {
    var body = [h('div', 'drive-modal-meta', '이력을 불러오는 중…')];
    openGenericModal([h('span', 'drive-modal-title', '🕘 변경 이력' + (item.task_id ? ' · ' + item.task_id : '')), h('span', 'drive-modal-meta', 'ID ' + item.id)], body, []);
    try {
      var res = await api('/api/audit-logs?item_id=' + encodeURIComponent(item.id) + '&limit=50');
      var logs = res.logs || [];
      var list = h('ul', 'audit-list');
      if (!logs.length) list.appendChild(h('li', 'audit-row', '아직 기록된 이력이 없어요.'));
      logs.forEach(function (log) {
        var li = h('li', 'audit-row');
        li.appendChild(h('span', 'audit-when', fmtDateTime(log.at) || ''));
        li.appendChild(h('span', 'audit-action', String(log.action || '')));
        li.appendChild(h('span', 'audit-note', (log.actor === 'jiyun07199@gmail.com' ? '지윤 님' : String(log.actor || '').replace('ai:', '')) + (log.note ? ' · ' + log.note : '') + (log.to_status ? ' (' + (log.from_status || '-') + ' → ' + log.to_status + ')' : '')));
        list.appendChild(li);
      });
      var closeBtn = h('button', 'ghost-btn', '닫기');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', closeModal);
      openGenericModal([h('span', 'drive-modal-title', '🕘 변경 이력' + (item.task_id ? ' · ' + item.task_id : '')), h('span', 'drive-modal-meta', 'ID ' + item.id)], [list], [closeBtn]);
    } catch (e) {
      openGenericModal([h('span', 'drive-modal-title', '🕘 변경 이력')], [h('div', 'drive-modal-meta', e.message || '이력을 불러오지 못했어요')], []);
    }
  }

  /* ------------------------------------------------------------------ 이벤트 */
  function bind() {
    el.tabs.forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
    });

    [el.targetChips, el.roomTargetChips].forEach(function (container) {
      if (!container) return;
      container.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-target]');
        if (!btn) return;
        state.target = btn.dataset.target;
        setActive(el.targetChips, 'target', state.target);
        setActive(el.roomTargetChips, 'target', state.target);
        updateRoomHint();
        savePref();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('.mode'), function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.dataset.mode;
        setModeUi();
        savePref();
      });
    });

    if (el.turnPills) {
      el.turnPills.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-turns]');
        if (!btn) return;
        state.turns = Number(btn.dataset.turns);
        setModeUi();
        savePref();
      });
    }

    /* 협업 게시판 */
    if (el.collabTopics) {
      el.collabTopics.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-topic]');
        if (!btn) return;
        selectCollabTopic(btn.dataset.topic || '');
      });
    }
    if (el.collabTurns) {
      el.collabTurns.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-turns]');
        if (!btn) return;
        state.collabTurns = Number(btn.dataset.turns);
        setActive(el.collabTurns, 'turns', String(state.collabTurns));
        if (el.collabHint) {
          el.collabHint.textContent = '🤝 자동 회의 · ' + state.collabTurns + '턴 (뮤즈 ↔ 피클) · 답변은 [최종 결과]로 고정';
        }
        savePref();
      });
    }
    if (el.collabFeed) {
      el.collabFeed.addEventListener('click', function (ev) {
        var openItem = ev.target.closest('[data-open-item]');
        if (openItem) { openThreadFor(openItem.dataset.openItem); return; }
        var btn = ev.target.closest('[data-more]');
        if (!btn) return;
        var id = btn.dataset.more;
        state.collabOpen[id] = !state.collabOpen[id];
        renderCollabFeed();
      });
    }
    if (el.collabPinbox) {
      el.collabPinbox.addEventListener('click', function (ev) {
        if (!ev.target.closest('.pinned-more')) return;
        state.collabPinOpen = !state.collabPinOpen;
        renderCollabPinned();
      });
    }
    if (el.collabFormToggle) {
      el.collabFormToggle.addEventListener('click', function () { setCollabForm(true); });
    }
    if (el.collabFormClose) {
      el.collabFormClose.addEventListener('click', function () { setCollabForm(false); });
    }
    if (el.collabForm) {
      el.collabForm.addEventListener('submit', function (ev) { ev.preventDefault(); sendCollab(); });
    }
    if (el.collabRefresh) {
      el.collabRefresh.addEventListener('click', function () {
        refreshCollab().catch(function () { /* 동기화 줄에서 안내 */ });
      });
    }

    el.deskForm.addEventListener('submit', function (ev) { ev.preventDefault(); sendDesk(); });
    el.roomForm.addEventListener('submit', function (ev) { ev.preventDefault(); sendRoom(); });

    /* V3.0 총괄 디렉터: 프로젝트·채널·멘션·회의 옵션·답장·긴급 중지·대시보드·Drive */
    if (el.projectChips) {
      el.projectChips.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-project]');
        if (btn) setProject(btn.dataset.project);
      });
    }
    if (el.channelChips) {
      el.channelChips.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-channel]');
        if (btn) setChannel(btn.dataset.channel);
      });
    }
    if (el.mentionRow) {
      el.mentionRow.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-mention]');
        if (!btn) return;
        var who = btn.dataset.mention;
        state.target = who;
        setActive(el.targetChips, 'target', who);
        setActive(el.roomTargetChips, 'target', who);
        updateRoomHint();
        savePref();
        if (el.roomInput) {
          var tag = '@' + who;
          tag = who === 'pickle' ? '@피클 ' : who === 'muse' ? '@뮤즈 ' : who === 'gpt' ? '@GPT ' : '@제미나이 ';
          el.roomInput.value = (el.roomInput.value || '') + tag;
          el.roomInput.focus();
        }
      });
    }
    if (el.stopAll) el.stopAll.addEventListener('click', function () { emergencyStop(); });
    if (el.roomReplyCancel) el.roomReplyCancel.addEventListener('click', function () { state.replyCtx = null; syncReplyBar(); });
    if (el.meetingPurpose) {
      el.meetingPurpose.addEventListener('input', function () { state.meetingPurpose = String(el.meetingPurpose.value || '').trim(); });
    }
    if (el.meetingParticipants) {
      el.meetingParticipants.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-participant]');
        if (!btn) return;
        var who = btn.dataset.participant;
        var idx = state.meetingParticipants.indexOf(who);
        if (idx >= 0) state.meetingParticipants.splice(idx, 1); else state.meetingParticipants.push(who);
        btn.classList.toggle('is-active', idx < 0);
        btn.setAttribute('aria-pressed', idx < 0 ? 'true' : 'false');
      });
    }
    if (el.meetingApprovalToggle) {
      el.meetingApprovalToggle.addEventListener('change', function () { state.meetingApproval = Boolean(el.meetingApprovalToggle.checked); });
    }
    if (el.reviewProject) {
      el.reviewProject.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-project]');
        if (!btn) return;
        state.review.project = btn.dataset.project;
        syncReviewUi();
      });
    }
    if (el.dashAlerts) {
      // PC 대시보드 알림 알약: 기존 동작 그대로(미확인·검수 → 회의실, 승인 대기 → 승인함 블록, 수동 호출 → 제미나이, 미응답 → 미응답 블록)
      el.dashAlerts.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-jump]');
        if (!btn) return;
        var to = btn.dataset.jump;
        if (to === 'room') switchTab('room');
        else if (to === 'gemini') switchTab('gemini');
        else {
          switchTab('dashboard');
          var block = document.querySelector(to === 'unanswered' ? '.unanswered-block' : '.approvals-block');
          if (block) block.scrollIntoView({ block: 'center' });
        }
      });
    }
    if (el.unansweredList) {
      el.unansweredList.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-recheck-id]');
        if (btn) recheckUnanswered(btn.dataset.recheckId || null);
      });
    }
    if (el.unansweredRecheck) {
      el.unansweredRecheck.addEventListener('click', function () { recheckUnanswered(null); });
    }
    if (el.mSumm) {
      // 모바일 요약 카드 → 해당 상세 화면(승인함 · 업무·검수 · 수동 호출 AI 방 · 전체 회의실 · 미응답)
      el.mSumm.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-mjump]');
        if (!btn) return;
        var to = btn.dataset.mjump;
        if (to === 'room') openMobileRoom('all');
        else if (to === 'work') switchMobileTab('work');
        else if (to === 'approval') switchMobileTab('approval');
        else if (to === 'unanswered') {
          switchTab('dashboard');
          var ublock = document.querySelector('.unanswered-block');
          if (ublock) ublock.scrollIntoView({ block: 'center' });
        }
        else if (to === 'call') {
          if (manualItemsFor('gpt') > 0) openMobileRoom('gpt');
          else if ((state.geminiNeeds || 0) > 0) openMobileRoom('gemini');
          else openMobileGemini();
        }
      });
    }
    if (el.dashAiCards) {
      el.dashAiCards.addEventListener('click', function (ev) {
        var unreadBtn = ev.target.closest('[data-unread-ai]');
        if (unreadBtn) { openUnreadModal(unreadBtn.dataset.unreadAi); return; }   // 미확인 배지 → 상세 목록(PC·모바일 공통)
        if (!isMobileViewport()) return;
        if (ev.target.closest('button')) return;   // 호출 메시지 복사 버튼은 카드 이동 대신 복사만
        var card = ev.target.closest('[data-open-ai]');
        if (card) openMobileRoom(card.dataset.openAi);
      });
    }
    if (el.syncList) {
      el.syncList.addEventListener('click', function (ev) {
        var unreadBtn = ev.target.closest('[data-unread-ai]');
        if (unreadBtn) openUnreadModal(unreadBtn.dataset.unreadAi);
      });
    }
    if (el.mApprovalList) {
      el.mApprovalList.addEventListener('click', function (ev) {
        approvalActionFromButton(ev.target.closest('[data-act-approve]'));
      });
      el.mApprovalList.addEventListener('change', function (ev) {
        var inp = ev.target.closest('[data-cond-ack]');
        if (inp) approvalAckFromInput(inp);
      });
    }
    if (el.mApprovalRefresh) {
      el.mApprovalRefresh.addEventListener('click', function () {
        refreshDashboard();
        refreshGemini();
        refreshRoom().catch(function () { /* 무시 */ });
      });
    }

    /* 모바일: 하단 5탭 · 채팅방 목록 · 검색/필터 · + 액션 시트 · 더보기 */
    (el.mtabBtns || []).forEach(function (btn) {
      btn.addEventListener('click', function () { switchMobileTab(btn.dataset.mtab); });
    });
    if (el.mchatRooms) {
      el.mchatRooms.addEventListener('click', function (ev) {
        var row = ev.target.closest('[data-room]');
        if (row) openMobileRoom(row.dataset.room);
      });
      el.mchatRooms.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        var row = ev.target.closest('[data-room]');
        if (!row) return;
        ev.preventDefault();
        openMobileRoom(row.dataset.room);
      });
    }
    if (el.mchatSearch) {
      el.mchatSearch.addEventListener('input', function () {
        state.mobile.chatQuery = el.mchatSearch.value || '';
        renderChatList();
      });
    }
    if (el.mchatFilterToggle) {
      el.mchatFilterToggle.addEventListener('click', function () {
        state.mobile.filterOpen = !state.mobile.filterOpen;
        syncChatFilterUi();
      });
    }
    if (el.mchatCats) {
      el.mchatCats.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-cat]');
        if (!btn) return;
        state.roomCat = btn.dataset.cat || 'all';
        savePref();
        syncChatFilterUi();
        renderChatList();
        renderRoom();
      });
    }
    if (el.mchatPending) {
      el.mchatPending.addEventListener('click', function () {
        state.roomPendingOnly = !state.roomPendingOnly;
        savePref();
        syncChatFilterUi();
        renderChatList();
        renderRoom();
      });
    }
    if (el.mchatMentionOnly) {
      el.mchatMentionOnly.addEventListener('click', function () {
        state.roomMentionOnly = !state.roomMentionOnly;
        savePref();
        syncChatFilterUi();
        renderChatList();
        renderRoom();
      });
    }
    if (el.mchatRefresh) {
      el.mchatRefresh.addEventListener('click', function () {
        refreshRoom();
        refreshGemini();
      });
    }
    if (el.mchatBack) el.mchatBack.addEventListener('click', closeMobileRoom);
    if (el.mroomFilterToggle) {
      el.mroomFilterToggle.addEventListener('click', function () {
        state.mobile.roomFilterOpen = !state.mobile.roomFilterOpen;
        if (el.roomFilter) el.roomFilter.classList.toggle('is-open', state.mobile.roomFilterOpen);
        el.mroomFilterToggle.setAttribute('aria-expanded', state.mobile.roomFilterOpen ? 'true' : 'false');
        el.mroomFilterToggle.textContent = (roomFilterActive() || state.mobile.roomFilterOpen) ? '필터 닫기' : '필터';
      });
    }
    if (el.roomPlus) {
      el.roomPlus.addEventListener('click', function () {
        setMobileSheet(!state.mobile.sheetOpen);
      });
    }
    if (el.sheetClose) el.sheetClose.addEventListener('click', closeMobileSheet);
    if (el.sheetBackdrop) el.sheetBackdrop.addEventListener('click', closeMobileSheet);
    if (el.sheetReview) {
      el.sheetReview.addEventListener('click', function () {
        closeMobileSheet();
        state.review.open = true;
        syncReviewUi();
        var panel = document.getElementById('review-panel');
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest' });
        if (el.reviewInput) setTimeout(function () { el.reviewInput.focus(); }, 100);
      });
    }
    if (el.sheetCallCopy) el.sheetCallCopy.addEventListener('click', function () { copyCallMessage(); });
    if (el.msgActClose) el.msgActClose.addEventListener('click', closeMsgActSheet);
    if (el.msgActBackdrop) el.msgActBackdrop.addEventListener('click', function () {
      // 길게 누르기를 뗀 손이 새로 열린 배경을 바로 누르는 경우를 무시한다.
      if (Date.now() - (state.mobile.msgActOpenedAt || 0) < 500) return;
      closeMsgActSheet();
    });
    if (el.msgActButtons) {
      el.msgActButtons.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-msg-act]');
        if (!btn) return;
        var it = feedItemById(btn.dataset.id);
        var act = btn.dataset.msgAct;
        closeMsgActSheet();
        runItemAction(it, act);
      });
    }
    function toggleHideTest() {
      state.hideTest = !state.hideTest;
      savePref();
      renderRoom();
      syncChatFilterUi();
      renderChatList();
      el.roomSync.textContent = state.hideTest ? '🧪 테스트 글을 숨기고 실제 업무 대화만 보여요.' : '🧪 테스트 글까지 함께 보여요.';
    }
    if (el.roomHideTest) el.roomHideTest.addEventListener('click', toggleHideTest);
    if (el.mchatHideTest) el.mchatHideTest.addEventListener('click', toggleHideTest);
    if (el.moreMenu) {
      el.moreMenu.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-more-nav]');
        if (!btn) return;
        var nav = btn.dataset.moreNav;
        if (nav === 'gemini') { openMobileGemini(); return; }
        state.mobile.room = null;
        switchTab('dashboard');
        setTimeout(function () {
          var target = null;
          if (nav === 'home-usage') target = document.querySelector('.usage-block');
          else if (nav === 'home-project') target = document.querySelector('.dash-top');
          else if (nav === 'home-board') target = document.querySelector('.board-block');
          else if (nav === 'home-audit') target = document.querySelector('.audit-block');
          else if (nav === 'home-desk') target = document.querySelector('.desk-block');
          if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start' });
        }, 60);
      });
    }
    if (el.mgeminiBack) el.mgeminiBack.addEventListener('click', function () { switchTab('more'); renderMorePanel(); });
    if (el.dashRefresh) {
      el.dashRefresh.addEventListener('click', function () {
        refreshDashboard();
        refreshRoom().catch(function () { /* 무시 */ });
        refreshGemini();
      });
    }
    if (el.approvalList) {
      el.approvalList.addEventListener('click', function (ev) {
        approvalActionFromButton(ev.target.closest('[data-act-approve]'));
      });
      el.approvalList.addEventListener('change', function (ev) {
        var inp = ev.target.closest('[data-cond-ack]');
        if (inp) approvalAckFromInput(inp);
      });
    }
    if (el.taskBoard) {
      el.taskBoard.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-open-item]');
        if (btn) openThreadFor(btn.dataset.openItem);
      });
    }
    if (el.collabToReview) {
      el.collabToReview.addEventListener('click', function () {
        if (isMobileViewport()) state.mobile.room = state.channel || 'all';
        state.review.open = true;
        syncReviewUi();
        switchTab('room');
        if (isMobileViewport()) setTimeout(scrollRoomToEnd, 60);
        if (el.reviewInput) setTimeout(function () { el.reviewInput.focus(); }, 80);
      });
    }
    if (el.driveGrid) {
      el.driveGrid.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-drive-id]');
        if (btn) openDriveModal(btn.dataset.driveId);
      });
    }
    if (el.driveModal) {
      el.driveModal.addEventListener('click', function (ev) {
        if (ev.target === el.driveModal || ev.target.closest('#drive-modal-close')) closeModal();
      });
    }
    if (el.driveModalClose) el.driveModalClose.addEventListener('click', function (ev) { ev.stopPropagation(); closeModal(); });

    /* 4인 체제: 검수·의견 등록 폼 */
    if (el.reviewToggle) {
      el.reviewToggle.addEventListener('click', function () {
        state.review.open = !state.review.open;
        syncReviewUi();
        if (state.review.open && el.reviewInput) setTimeout(function () { el.reviewInput.focus(); }, 60);
      });
    }
    if (el.reviewAuthor) {
      el.reviewAuthor.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-author]');
        if (!btn) return;
        state.review.author = btn.dataset.author;
        syncReviewUi();
      });
    }
    if (el.reviewWork) {
      el.reviewWork.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-status]');
        if (!btn) return;
        state.review.work = btn.dataset.status;
        syncReviewUi();
      });
    }
    if (el.reviewTarget) {
      el.reviewTarget.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-target]');
        if (!btn) return;
        state.review.target = btn.dataset.target;
        syncReviewUi();
      });
    }
    if (el.reviewForm) {
      el.reviewForm.addEventListener('submit', function (ev) { ev.preventDefault(); sendReview(); });
    }

    /* 제미나이 업무 탭 */
    if (el.geminiAlert) {
      el.geminiAlert.addEventListener('click', function () { switchTab('gemini'); });
    }
    if (el.geminiCopy) el.geminiCopy.addEventListener('click', function () { copyGeminiSummary(); });
    if (el.syncRefresh) el.syncRefresh.addEventListener('click', function () { refreshGemini(); });
    if (el.geminiTasks) {
      el.geminiTasks.addEventListener('click', function (ev) {
        var approve = ev.target.closest('[data-approve]');
        if (approve) { approveItem(approve.dataset.approve, true); return; }
        var reject = ev.target.closest('[data-reject]');
        if (reject) { approveItem(reject.dataset.reject, false); return; }
      });
    }
    if (el.resumeChip) el.resumeChip.addEventListener('click', toggleResume);
    if (el.interjectChip) el.interjectChip.addEventListener('click', toggleInterject);
    if (el.stopMeeting) el.stopMeeting.addEventListener('click', stopMeeting);
    el.deskRefresh.addEventListener('click', function () { refreshDesk().catch(function () {}); });

    /* 비서실 지시: 카드마다 해결됨 토글 */
    if (el.deskList) {
      el.deskList.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-desk-resolve]');
        if (!btn) return;
        toggleDeskResolve(btn.dataset.deskResolve);
      });
    }

    /* 채팅방: 주제 필터 · 검색 · 대기중만 보기 · 요약 카드 */
    if (el.roomCats) {
      el.roomCats.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-cat]');
        if (!btn) return;
        state.roomCat = btn.dataset.cat || 'all';
        savePref();
        renderRoom();
        syncChatFilterUi();
        renderChatList();
        if (!isMobileViewport()) scrollRoomToEnd();
      });
    }
    if (el.roomSearch) {
      el.roomSearch.addEventListener('input', function () {
        state.roomQuery = el.roomSearch.value || '';
        renderRoom();
        if (el.transcript) el.transcript.scrollTop = 0;
      });
    }
    if (el.roomPendingOnly) {
      el.roomPendingOnly.addEventListener('click', function () {
        state.roomPendingOnly = !state.roomPendingOnly;
        savePref();
        renderRoom();
        syncChatFilterUi();
        renderChatList();
        if (!isMobileViewport()) scrollRoomToEnd();
      });
    }
    if (el.roomMentionOnly) {
      el.roomMentionOnly.addEventListener('click', function () {
        state.roomMentionOnly = !state.roomMentionOnly;
        savePref();
        renderRoom();
        syncChatFilterUi();
        renderChatList();
        if (!isMobileViewport()) scrollRoomToEnd();
      });
    }
    if (el.summaryToggle) {
      el.summaryToggle.addEventListener('click', function () {
        state.summaryOpen = !state.summaryOpen;
        try { localStorage.setItem(SUMMARY_KEY, state.summaryOpen ? '1' : '0'); } catch (e) { /* 무시 */ }
        renderRoom();
      });
    }
    if (el.summaryBody) {
      el.summaryBody.addEventListener('click', function (ev) {
        var unpin = ev.target.closest('[data-summary-unpin]');
        if (unpin && state.roomPinned) toggleThreadPin(state.roomPinned);
      });
    }
    if (el.transcript) {
      el.transcript.addEventListener('click', function (ev) {
        var moreBtn = ev.target.closest('[data-msg-more]');
        if (moreBtn) {
          openMsgActSheet(feedItemById(moreBtn.dataset.msgMore));
          return;
        }
        var actBtn = ev.target.closest('[data-act]');
        if (actBtn) {
          var actItem = (state.feed || []).filter(function (i) { return i.id === actBtn.dataset.id; })[0];
          if (!actItem) return;
          runItemAction(actItem, actBtn.dataset.act);
          return;
        }
        var openBtn = ev.target.closest('[data-open-item]');
        if (openBtn) { openThreadFor(openBtn.dataset.openItem); return; }
        var toggle = ev.target.closest('[data-thread-toggle]');
        if (toggle) {
          var key = toggle.dataset.threadToggle;
          var t = buildThreads(state.feed).filter(function (x) { return x.key === key; })[0];
          if (!t) return;
          state.roomOpen[key] = !isThreadOpen(t);
          renderRoomKeepScroll();
          return;
        }
        var resBtn = ev.target.closest('[data-thread-resolve]');
        if (resBtn) { toggleThreadResolve(resBtn.dataset.threadResolve); return; }
        var pinBtn = ev.target.closest('[data-thread-pin]');
        if (pinBtn) { toggleThreadPin(pinBtn.dataset.threadPin); return; }
      });
      el.transcript.addEventListener('scroll', function () {
        if (state.tab === 'room' && unreadCount() && nearBottom()) clearUnread();
      });
      // 모바일: 메시지 길게 누르기(480ms) 또는 컨텍스트 메뉴로 답장·인용·고정·공지·이력 시트 열기
      var pressTimer = null;
      var pressStart = null;
      var pressFired = false;
      function cancelLongPress() {
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
        pressStart = null;
      }
      el.transcript.addEventListener('touchstart', function (ev) {
        if (!isMobileViewport() || !ev.touches || ev.touches.length !== 1) return;
        var node = ev.target.closest('[data-item-id]');
        if (!node) return;
        var t = ev.touches[0];
        pressFired = false;
        pressStart = { x: t.clientX, y: t.clientY, id: node.dataset.itemId };
        if (pressTimer) clearTimeout(pressTimer);
        pressTimer = setTimeout(function () {
          pressTimer = null;
          var id = pressStart && pressStart.id;
          pressStart = null;
          if (!id) return;
          pressFired = true;
          openMsgActSheet(feedItemById(id));
        }, 480);
      }, { passive: true });
      el.transcript.addEventListener('touchmove', function (ev) {
        if (!pressStart || !ev.touches || !ev.touches.length) return;
        var t = ev.touches[0];
        if (Math.abs(t.clientX - pressStart.x) > 10 || Math.abs(t.clientY - pressStart.y) > 10) cancelLongPress();
      }, { passive: true });
      el.transcript.addEventListener('touchend', function (ev) {
        if (pressFired) {
          pressFired = false;
          try { ev.preventDefault(); } catch (e) { /* 무시 */ }
        }
        cancelLongPress();
      });
      el.transcript.addEventListener('touchcancel', function () { pressFired = false; cancelLongPress(); });
      el.transcript.addEventListener('contextmenu', function (ev) {
        if (!isMobileViewport()) return;
        var node = ev.target.closest('[data-item-id]');
        if (!node) return;
        ev.preventDefault();
        openMsgActSheet(feedItemById(node.dataset.itemId));
      });
    }
    if (el.roomUnread) {
      el.roomUnread.addEventListener('click', function () {
        scrollRoomToEnd();
        clearUnread();
      });
    }
    if (el.roomQuick) {
      el.roomQuick.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-quick]');
        if (!btn) return;
        applyQuick(btn.dataset.quick);
      });
    }

    [el.deskInput, el.roomInput, el.collabInput, el.reviewInput].forEach(function (ta) {
      if (!ta) return;
      ta.addEventListener('input', function () {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
      });
    });

    // 사진·파일 첨부: 파일 선택 → 사진은 압축, 문서·ZIP·동영상은 그대로 → 미리보기 칩, ✕로 삭제
    ['desk', 'room', 'collab', 'review'].forEach(function (scope) {
      var box = el[scope + 'Attach'];
      if (box) box.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-remove-attach]');
        if (!btn) return;
        var idx = Number(btn.dataset.removeAttach);
        state.attach[scope].splice(idx, 1);
        renderAttach(scope);
      });
      var fbox = el[scope + 'Files'];
      if (fbox) fbox.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-remove-file]');
        if (!btn) return;
        var idx = Number(btn.dataset.removeFile);
        state.files[scope].splice(idx, 1);
        renderFiles(scope);
      });
      var input = el[scope + 'File'];
      if (input) input.addEventListener('change', function () {
        var files = Array.prototype.slice.call(input.files || []);
        input.value = '';
        addFiles(scope, files);
      });
    });

    if (el.lightbox) {
      el.lightbox.addEventListener('click', function (ev) {
        if (ev.target === el.lightbox || ev.target.closest('#lightbox-close')) closeLightbox();
      });
      if (el.lightboxClose) el.lightboxClose.addEventListener('click', function (ev) { ev.stopPropagation(); closeLightbox(); });
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { closeLightbox(); closeModal(); }
    });

    el.tidy.addEventListener('click', function () {
      var shown = filteredThreads(buildThreads(state.feed));
      if (shown.length <= TIDY_KEEP) {
        el.roomSync.textContent = '접을 대화가 아직 없어요 (' + shown.length + '묶음)';
        return;
      }
      state.tidy = true;
      renderRoom();
      el.tidy.hidden = true;
      el.restore.hidden = false;
      scrollRoomToEnd();
    });
    el.restore.addEventListener('click', function () {
      state.tidy = false;
      renderRoom();
      el.restore.hidden = true;
      el.tidy.hidden = false;
      scrollRoomToEnd();
    });

    function doLogout() {
      clearSession();
      stopPolling();
      state.feed = [];
      state.desk = [];
      state.pendingId = null;
      state.resume = false;
      state.resumeCtx = null;
      state.interjectOff = false;
      state.collabBoards = [];
      state.collabItems = [];
      state.collabPinned = null;
      state.collabTopic = '';
      state.syncAis = null;
      state.geminiTasks = [];
      state.geminiNeeds = 0;
      state.geminiBusy = {};
      state.channel = 'all';
      state.project = 'all';
      state.replyCtx = null;
      state.meetingPurpose = '';
      state.meetingParticipants = ['muse', 'pickle'];
      state.meetingApproval = false;
      state.usage = null;
      state.audits = [];
      state.driveItems = [];
      ['desk', 'room', 'collab', 'review'].forEach(function (scope) {
        state.files[scope] = [];
        state.filesLoading[scope] = false;
        renderFiles(scope);
      });
      syncReplyBar();
      closeModal();
      state.review.open = false;
      state.review.author = 'gpt';
      state.review.work = 'review';
      state.review.target = 'pickle';
      state.review.busy = false;
      setReviewMsg('', null);
      syncReviewUi();
      updateGeminiBadges();
      state.roomCat = 'all';
      state.roomQuery = '';
      state.roomPendingOnly = false;
      state.roomMentionOnly = false;
      state.roomOpen = {};
      state.roomResolving = {};
      state.unread = {};
      state.seen = {};
      state.feedSince = null;
      if (el.roomSearch) el.roomSearch.value = '';
      ['desk', 'room', 'collab'].forEach(function (scope) {
        state.attach[scope] = [];
        state.attachLoading[scope] = false;
        renderAttach(scope);
      });
      closeLightbox();
      updateStopBar();
      // 모바일 상태 초기화
      state.mobile.room = null;
      state.mobile.chatQuery = '';
      state.mobile.filterOpen = false;
      state.mobile.sheetOpen = false;
      state.mobile.roomFilterOpen = false;
      state.roomSyncedAt = null;
      if (el.mchatSearch) el.mchatSearch.value = '';
      if (el.roomForm) el.roomForm.classList.remove('is-sheet-open');
      if (el.sheetBackdrop) el.sheetBackdrop.hidden = true;
      if (el.roomPlus) el.roomPlus.setAttribute('aria-expanded', 'false');
      if (el.roomFilter) el.roomFilter.classList.remove('is-open');
      showLogin('');
    }
    el.logout.addEventListener('click', doLogout);
    if (el.mLogout) el.mLogout.addEventListener('click', doLogout);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (state.tab === 'dashboard') pollDesk();
      else if (state.tab === 'room') {
        if (isMobileViewport() && !state.mobile.room) { refreshRoom(); }
        else refreshRoom();
      }
      else if (state.tab === 'gemini') refreshGemini();
      else if (state.tab === 'approval') refreshDashboard();
      else if (state.tab === 'more') renderMorePanel();
      else refreshCollab();
    });

    // 모바일 키보드: visualViewport 높이에 앱 높이를 맞춰 입력창·하단 탭이 가리지 않게 한다.
    setupViewportFit();
  }

  function copyCallMessage() {
    var lines = [];
    var gptRow = null;
    (state.feed || []).forEach(function (i) {
      if (i.status === 'pending' && i.execution_mode === 'manual_call' && String(i.source) === 'gpt') gptRow = i;
    });
    if (gptRow) lines.push(aiCallPromptText('gpt', gptRow));
    var geminiPending = (state.geminiTasks || []).some(function (t) { return t.needs_user_call && !t.final_approved; });
    if (geminiPending || (state.geminiNeeds || 0) > 0) lines.push(geminiSummaryText());
    if (!lines.length) {
      var sync = state.syncAis || {};
      if (sync.gpt) lines.push(aiCallPromptText('gpt', sync.gpt));
      lines.push(geminiSummaryText());
    }
    copyTextSafe(lines.join('\n\n')).then(function (ok) {
      if (!el.sheetCallCopy) return;
      el.sheetCallCopy.textContent = ok ? '✓ 복사됐어요' : '복사 실패 · 다시 시도';
      setTimeout(function () { if (el.sheetCallCopy) el.sheetCallCopy.textContent = '📋 호출 메시지 복사'; }, 2200);
    });
  }

  function setupViewportFit() {
    var vv = window.visualViewport;
    function apply() {
      if (!isMobileViewport()) {
        document.documentElement.style.removeProperty('--app-h');
        if (el.app) el.app.classList.remove('kb-open');
        return;
      }
      var h = vv ? Math.round(vv.height) : window.innerHeight;
      if (!h || h < 0) return;
      var stick = state.tab === 'room' && state.mobile.room && nearBottom();
      document.documentElement.style.setProperty('--app-h', h + 'px');
      // 키보드가 올라와 보이는 높이가 크게 줄면 대화 영역을 넓힌다(요약·상태줄 숨김).
      var kbOpen = Boolean(vv && vv.height < (window.innerHeight || 0) - 120);
      if (el.app) el.app.classList.toggle('kb-open', kbOpen);
      if (stick) scrollRoomToEnd();
    }
    apply();
    if (vv) {
      vv.addEventListener('resize', apply);
      vv.addEventListener('scroll', apply);
    }
    window.addEventListener('resize', function () {
      apply();
      // 모바일↔PC 폭이 바뀌면 채팅 목록/대화창 표시를 다시 맞춘다.
      syncMobileChatView();
      syncMobileTabbar();
      if (isMobileViewport() && state.tab === 'room' && state.mobile.room) renderChatHeader();
    });
    window.addEventListener('orientationchange', function () { setTimeout(apply, 150); });
    if (el.roomInput) {
      el.roomInput.addEventListener('focus', function () {
        if (!isMobileViewport()) return;
        setTimeout(function () {
          apply();
          if (nearBottom()) scrollRoomToEnd();
        }, 260);
      });
    }
  }

  /* ------------------------------------------------------------------ 시작 */
  async function boot() {
    cacheEls();
    bind();
    loadPref();

    if (window.AI_OFFICE_MOCK) {
      el.login.hidden = true;
      el.app.hidden = false;
      state.user = { name: '김지윤', email: 'jiyun07199@gmail.com' };
      state.token = 'mock';
      el.who.textContent = whoLabel(state.user);
      applyPrefToUi();
      switchTab('dashboard', true);
      startPolling();
      await refreshDesk();
      await refreshRoom();
      await refreshCollab();
      await refreshGemini();
      await refreshDashboard();
      return;
    }

    if (!restoreSession()) {
      showLogin('');
      return;
    }
    // 저장된 세션이 아직 살아 있는지 서버에 확인한다.
    try {
      var health = await api('/api/agent-chat/feed?limit=1', { skip401: true });
      if (health && health.ok) {
        enterApp();
      } else {
        showLogin('');
      }
    } catch (e) {
      if (e.status === 401) showLogin('세션이 만료됐어요. 다시 로그인해 주세요.');
      else showLogin(e.message || '');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
