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
    tab: 'desk',
    target: 'pickle',
    includeOpenai: false,
    openaiReady: false,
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
    attachLoading: { desk: false, room: false, collab: false }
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

  function speaker(source) {
    if (source === 'openai') return { name: 'OpenAI', cls: 'openai' };
    if (source === 'pickle') return { name: '피클AI', cls: 'pickle' };
    return { name: '메타 뮤즈', cls: 'muse' };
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

  async function addFiles(scope, fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var list = state.attach[scope];
    var room = MAX_ATTACH - list.length;
    if (room <= 0) {
      attachStatus(scope, '사진은 최대 ' + MAX_ATTACH + '장까지 붙일 수 있어요.', 'error');
      return;
    }
    if (files.length > room) {
      files = files.slice(0, room);
      attachStatus(scope, '사진은 최대 ' + MAX_ATTACH + '장까지라 ' + files.length + '장만 붙였어요.', 'error');
    }
    state.attachLoading[scope] = true;
    renderAttach(scope);
    for (var i = 0; i < files.length; i++) {
      try {
        var out = await compressImage(files[i]);
        state.attach[scope].push(out);
      } catch (e) {
        attachStatus(scope, e.message || '사진을 붙이지 못했어요.', 'error');
      }
    }
    state.attachLoading[scope] = false;
    renderAttach(scope);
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
        if (['muse', 'pickle', 'openai'].indexOf(p.target) !== -1) state.target = p.target;
        if (p.mode === 'meeting' || p.mode === 'single') state.mode = p.mode;
        if ([4, 6, 8, 10, 20].indexOf(Number(p.turns)) !== -1) state.turns = Number(p.turns);
        if ([4, 6, 10, 20].indexOf(Number(p.collabTurns)) !== -1) state.collabTurns = Number(p.collabTurns);
        if (['all', 'game', 'meeting', 'general'].indexOf(p.roomCat) !== -1) state.roomCat = p.roomCat;
        if (p.roomPendingOnly === true) state.roomPendingOnly = true;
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
        roomCat: state.roomCat, roomPendingOnly: state.roomPendingOnly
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

  /* ------------------------------------------------------------------ 앱 진입 */
  async function refreshAgentStatus() {
    try {
      var info = await api('/api/agents');
      state.openaiReady = !!(info.openai && info.openai.enabled);
    } catch (e) { state.openaiReady = false; }
    document.querySelectorAll('[data-target="openai"], [data-openai-meeting]').forEach(function (node) {
      node.disabled = !state.openaiReady;
      if (!state.openaiReady && node.type === 'checkbox') node.checked = false;
    });
    if (!state.openaiReady) {
      state.includeOpenai = false;
      if (state.target === 'openai') state.target = 'pickle';
    }
    var status = $('openai-status');
    if (status) status.textContent = state.openaiReady
      ? 'OpenAI 연결됨 · 이 채팅과 별도의 AI 참여자예요. API 사용료가 발생해요.'
      : 'OpenAI 연결 준비 중 · 서버 설정 후 사용할 수 있어요.';
    applyPrefToUi();
  }

  function openaiWaiting(item) {
    var box = h('div', 'waiting', item.openai_error || (item.openai_state === 'running' ? 'OpenAI가 답변을 작성하고 있어요…' : '답변을 기다리는 중…'));
    if (item.source === 'openai' && item.openai_state === 'error' && Number(item.openai_attempts || 0) < 3) {
      var retry = h('button', 'ghost-btn', 'OpenAI 재시도');
      retry.type = 'button';
      retry.addEventListener('click', async function () {
        retry.disabled = true;
        try {
          await api('/api/openai/retry', {method:'POST', body:{ids:[item.id]}});
          await refreshDesk(); await refreshRoom(); await refreshCollab();
        } catch (e) { box.textContent = e.message; }
      });
      box.appendChild(retry);
    }
    return box;
  }

  async function enterApp() {
    refreshAgentStatus();
    el.login.hidden = true;
    el.app.hidden = false;
    el.who.textContent = (state.user && (state.user.name || state.user.email)) || '';
    applyPrefToUi();
    switchTab(state.tab, true);
    startPolling();
    refreshDesk().catch(function () { /* 아래 상태줄에서 안내 */ });
    refreshRoom().catch(function () { /* 위와 같음 */ });
    refreshCollab().catch(function () { /* 동기화 줄에서 안내 */ });
  }

  function stopPolling() {
    Object.keys(state.timers).forEach(function (k) { clearInterval(state.timers[k]); delete state.timers[k]; });
  }

  function startPolling() {
    stopPolling();
    state.timers.desk = setInterval(function () {
      if (document.hidden || state.tab !== 'desk') return;
      pollDesk();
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
  }

  function visibleTab() { return state.tab; }

  function switchTab(tab, silent) {
    state.tab = tab;
    el.tabs.forEach(function (btn) { btn.classList.toggle('is-active', btn.dataset.tab === tab); });
    el.panelDesk.hidden = tab !== 'desk';
    el.panelRoom.hidden = tab !== 'room';
    el.panelCollab.hidden = tab !== 'collab';
    // 협업 게시판은 PC에서 2단, 채팅방은 PC에서 조금 넓게 보여 준다.
    if (el.phone) {
      el.phone.classList.toggle('is-wide', tab === 'collab');
      el.phone.classList.toggle('is-room', tab === 'room');
    }
    if (tab === 'desk') {
      if (!silent) pollDesk();
    } else if (tab === 'room') {
      clearUnread();
      if (!silent) refreshRoom();
      scrollRoomToEnd();
    } else {
      if (!silent) refreshCollab();
    }
    updateUnreadUi();
  }

  /* ------------------------------------------------------------------ 설정 반영 */
  function applyPrefToUi() {
    setActive(el.targetChips, 'target', state.target);
    setActive(el.roomTargetChips, 'target', state.target);
    setModeUi();
    updateRoomHint();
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
    setActive(el.turnPills, 'turns', String(state.turns));
    el.roomTargetChips.hidden = state.mode === 'meeting';
    setActive(el.collabTurns, 'turns', String(state.collabTurns));
    updateRoomHint();
  }

  function updateRoomHint() {
    if (state.mode === 'meeting') {
      el.roomHint.textContent = '🤝 자동 회의 · ' + state.turns + '턴 ' + (state.includeOpenai ? '(뮤즈 → 피클 → OpenAI)' : '(뮤즈 ↔ 피클)');
    } else {
      el.roomHint.textContent = '💬 1회 질문 · ' + speaker(sourceForTarget(state.target)).name;
    }
  }

  /* ------------------------------------------------------------------ 비서실 지시 */
  function sourceForTarget(target) { return target === 'openai' ? 'openai' : target === 'pickle' ? 'pickle' : 'web'; }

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
      var sp = speaker(item.source);
      var li = h('li', 'desk-item' + (item.resolved === true ? ' is-resolved' : ''));
      var top = h('div', 'desk-item-top');
      top.appendChild(h('span', 'desk-item-who', sp.name));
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
      if (item.source === 'openai' && item.status === 'pending') li.appendChild(openaiWaiting(item));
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
    var items = (data.items || []).filter(function (i) { return !i.meeting_id; });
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
      if (state.tab === 'desk') {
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
      var payload = { message: text, source: sourceForTarget(state.target), meeting_turns: 1 };
      if (images.length) payload.images = images;
      var res = await api('/api/muse-chat/send', {
        method: 'POST',
        body: payload
      });
      el.deskInput.value = '';
      clearAttach('desk');
      state.pendingId = res.item.id;
      state.desk = [res.item].concat(state.desk).slice(0, 8);
      markSeen(res.item);
      renderDesk();
      setDeskStatus('지시를 보냈어요. 답변을 기다리는 중이에요. 12초마다 확인해요.', 'wait');
      refreshRoom().catch(function () { /* 무시 */ });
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
    var bubble = h('div', 'bubble mine', text);
    var reqImgs = imagesRow(item.images);
    if (reqImgs) bubble.appendChild(reqImgs);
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
    var bubble = h('div', 'bubble ' + sp.cls, item.reply || '');
    var replyImgs = imagesRow(item.reply_images);
    if (replyImgs) bubble.appendChild(replyImgs);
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
  var STATUS_LABEL = { pending: '대기중', answered: '답변완료', resolved: '해결됨', stopped: '중지됨' };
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
    return [item.topic || '', item.message || '', item.reply || '', interjectionText(item)].join(' ');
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
      if (state.roomCat !== 'all' && t.cat !== state.roomCat) return false;
      if (state.roomPendingOnly && t.status !== 'pending') return false;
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
  function itemNodes(item) {
    var nodes = [];
    var isRelay = Boolean(item.meeting_id) && Number(item.turn_index) > 1;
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
      nodes.push(mineBubble(item));
      pushInterjections();
      nodes.push(stoppedNote(item));
    } else if (isRelay) {
      nodes.push(relayBadge(item));
      pushInterjections();
      if (item.reply) nodes.push(theirsBubble(item));
      else if (item.status === 'pending') nodes.push(openaiWaiting(item));
    } else {
      nodes.push(mineBubble(item));
      pushInterjections();
      if (item.reply) nodes.push(theirsBubble(item));
      else if (item.status === 'pending') nodes.push(openaiWaiting(item));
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

  function renderRoom() {
    var threads = buildThreads(state.feed);
    var counts = catCounts(threads);
    renderRoomCats(counts);
    renderRoomSummary(threads);
    var shown = filteredThreads(threads);
    var stick = nearBottom();
    var hidden = 0;
    if (state.tidy && shown.length > TIDY_KEEP) {
      hidden = shown.length - TIDY_KEEP;
      shown = shown.slice(-TIDY_KEEP);
    }
    el.transcript.innerHTML = '';
    updateStopBar();
    updateUnreadUi();
    if (!shown.length) {
      el.transcript.appendChild(h('p', 'empty', emptyRoomText(threads.length)));
      return;
    }
    if (hidden > 0) {
      el.transcript.appendChild(h('div', 'tidy-divider', '이전 대화 ' + hidden + '개 접힘 · 되돌리기로 복구'));
    }
    shown.forEach(function (t) { el.transcript.appendChild(threadCard(t)); });
    if (stick) scrollRoomToEnd();
    syncInterjectUi();
  }

  // 접기/해결됨처럼 화면을 다시 그려도 읽던 위치를 유지한다.
  function renderRoomKeepScroll() {
    var top = el.transcript ? el.transcript.scrollTop : 0;
    var stick = nearBottom();
    renderRoom();
    if (!stick && el.transcript) el.transcript.scrollTop = top;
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
      item.openai_state || '', item.openai_error || '', String(item.reply || '').length, (item.interjections || []).length].join('|');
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

  function markUnread(ids) {
    if (!ids || !ids.length) return;
    if (state.tab === 'room' && nearBottom()) return;   // 보고 있으면 바로 반영
    ids.forEach(function (id) { state.unread[id] = true; });
    updateUnreadUi();
  }

  function clearUnread() {
    if (unreadCount()) state.unread = {};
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
    if (el.roomUnread) {
      el.roomUnread.hidden = n === 0 || state.tab !== 'room';
      el.roomUnread.textContent = '새 글 ' + n + '개 · 보기';
    }
  }

  function nearBottom() {
    if (!el.transcript) return true;
    var gap = el.transcript.scrollHeight - el.transcript.scrollTop - el.transcript.clientHeight;
    return gap < 90;
  }

  function scrollRoomToEnd() {
    if (!el.transcript) return;
    el.transcript.scrollTop = el.transcript.scrollHeight;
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
    if (on && el.roomInput) el.roomInput.placeholder = '회의에 한마디 (다음 답변에 반영)';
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

  function updateStopBar() {
    if (!el.stopBar) return;
    var show = pendingItems().length > 0;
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
      el.stopMeeting.textContent = '🛑 회의 중지';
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
      noteIncoming(items);            // 처음 받은 피드는 '안 읽음'으로 세지 않는다
      pruneUnread();
      await loadBoards();
      renderRoom();
      syncResumeUi();
      syncInterjectUi();
      el.roomSync.textContent = '마지막 동기화 ' + fmtTime(data.server_time || new Date().toISOString());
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
      if (state.tab === 'room') renderRoomKeepScroll();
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
      if (images.length) payload.images = images;
      if (resume) payload.topic = shortTopic(request);
      if (state.mode === 'meeting') {
        payload.meeting_turns = state.turns;
        payload.include_openai = state.includeOpenai && state.openaiReady;
      } else {
        payload.meeting_turns = 1;
        payload.source = sourceForTarget(state.target);
      }
      var res = await api('/api/muse-chat/send', { method: 'POST', body: payload });
      el.roomInput.value = '';
      el.roomInput.style.height = 'auto';
      clearAttach('room');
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
      renderRoom();
      scrollRoomToEnd();
      el.roomSync.textContent = resume
        ? '🔄 직전 회의 이어서 보냄 · 토글 자동 해제'
        : (state.mode === 'meeting'
          ? '🤝 자동 회의 ' + state.turns + '턴을 시작했어요'
          : '💬 질문을 보냈어요');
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
    if (key === 'openai') return 'openai';
    if (key === 'pickle') return 'pickle';
    if (key === 'jiyun') return 'jiyun';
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

  // **굵게** 와 `코드` 만 살리는 인라인 서식(HTML 문자열을 쓰지 않는다).
  function appendInline(parent, text) {
    var parts = String(text == null ? '' : text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    parts.forEach(function (part) {
      if (!part) return;
      if (part.slice(0, 2) === '**' && part.slice(-2) === '**' && part.length > 4) {
        parent.appendChild(h('strong', null, part.slice(2, -2)));
      } else if (part.charAt(0) === '`' && part.slice(-1) === '`' && part.length > 2) {
        parent.appendChild(h('code', null, part.slice(1, -1)));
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
    (row.refs || []).forEach(function (no) {
      tags.appendChild(h('span', 'ref', '#' + no + ' 응답'));
    });
    if (row.kind === 'waiting' && row.author_key === 'openai') {
      var rawItem = state.feed.find(function (i) { return i.id === row.item_id || i.id === row.id; });
      if (rawItem) li.appendChild(openaiWaiting(rawItem));
    }
    if (row.kind === 'waiting') tags.appendChild(h('span', 'tag tag-wait', '답변 대기 중'));
    if (row.kind === 'stopped') tags.appendChild(h('span', 'tag tag-stop', '중지됨'));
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
    var rows = state.collabItems || [];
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
      var payload = { topic: topic, message: text, meeting_turns: state.collabTurns, include_openai: state.includeOpenai && state.openaiReady };
      if (images.length) payload.images = images;
      var res = await api('/api/collab/start', {
        method: 'POST',
        body: payload
      });
      state.collabTopic = (res.board && res.board.topic) || topic;
      el.collabTopicInput.value = state.collabTopic;
      el.collabInput.value = '';
      el.collabInput.style.height = 'auto';
      clearAttach('collab');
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
        scrollRoomToEnd();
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
        scrollRoomToEnd();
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

    [el.deskInput, el.roomInput, el.collabInput].forEach(function (ta) {
      if (!ta) return;
      ta.addEventListener('input', function () {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
      });
    });

    // 사진 첨부: 파일 선택 → 압축 → 미리보기 칩, 칩의 ✕로 삭제
    ['desk', 'room', 'collab'].forEach(function (scope) {
      var box = el[scope + 'Attach'];
      if (box) box.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-remove-attach]');
        if (!btn) return;
        var idx = Number(btn.dataset.removeAttach);
        state.attach[scope].splice(idx, 1);
        renderAttach(scope);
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
      if (ev.key === 'Escape') closeLightbox();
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

    el.logout.addEventListener('click', function () {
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
      state.roomCat = 'all';
      state.roomQuery = '';
      state.roomPendingOnly = false;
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
      showLogin('');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (state.tab === 'desk') pollDesk();
      else if (state.tab === 'room') refreshRoom();
      else refreshCollab();
    });
  }

  /* ------------------------------------------------------------------ 시작 */
  async function boot() {
    cacheEls();
    bind();
    document.querySelectorAll('[data-openai-meeting]').forEach(function (checkbox) {
      checkbox.addEventListener('change', function () {
        state.includeOpenai = checkbox.checked && state.openaiReady;
        document.querySelectorAll('[data-openai-meeting]').forEach(function (node) { node.checked = state.includeOpenai; });
        updateRoomHint();
      });
    });
    loadPref();

    if (window.AI_OFFICE_MOCK) {
      el.login.hidden = true;
      el.app.hidden = false;
      state.user = { name: '김지윤', email: 'jiyun07199@gmail.com' };
      state.token = 'mock';
      refreshAgentStatus();
      el.who.textContent = state.user.name;
      applyPrefToUi();
      switchTab('desk', true);
      startPolling();
      await refreshDesk();
      await refreshRoom();
      await refreshCollab();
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
