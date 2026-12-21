/* 디자인 확인용 목(mock) API. 실제 배포 화면(index.html)에서는 쓰이지 않는다.
 * dev/preview.html 에서만 불러온다. 서버·비밀값과 무관하다.
 */
(function () {
  'use strict';

  function iso(minutesAgo) {
    return new Date(Date.now() - minutesAgo * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  var IMG_A = { name: 'mock-a.jpg', data_url: 'data:image/jpeg;base64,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' };
  var IMG_B = { name: 'mock-b.jpg', data_url: 'data:image/jpeg;base64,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' };
  var IMG_C = { name: 'mock-c.jpg', data_url: 'data:image/jpeg;base64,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' };

  var feed = [
    // 백화점 3D 게임 검수 1회 질문(자동 분류 '게임 검수' 폴더용 목 데이터)
    {
      id: 'it_mock_g1',
      message: '계산대 검수 결과야. 커밋 893b06e 기준으로 새로고침해서 DAY 1부터 봤어.\n- 계산 시작 불안정: 진열이 돼 있어도 계산 대기 칩이 안 뜨는 날이 있어.\n- 벨트 상품 스캔: 클릭하면 카메라가 천장으로 튀어.',
      source: 'pickle', status: 'done',
      reply: '정확한 검수 고마워! 계산대 스캔·위치 안내부터 최우선으로 고쳐서 다시 검수 요청할게.',
      images: [], reply_images: [],
      created_at: iso(200), replied_at: iso(196), acked: true, meeting_id: null, topic: null,
      turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null
    },
    {
      id: 'it_mock_g2',
      message: '뮤즈, 계산대 스캔·조준·위치 안내·POS 개선 패치(커밋 a71472a)가 라이브 배포됐어요!\n- 위치 마커와 안내칩 추가, 벨트 상품 클릭 시 카메라 튐 차단',
      source: 'web', status: 'done', topic: '백화점 3D a71472a 계산대 패치 검수',
      reply: '확인했어요. a71472a 계산대 패치 재검수 요청 접수했습니다. 되는 것과 안 되는 것을 나눠서 바로 공유할게요.',
      images: [], reply_images: [],
      created_at: iso(190), replied_at: iso(185), acked: true, meeting_id: null,
      turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null
    },
    {
      id: 'it_mock_1', message: '내일 아침 서울 비 와? 우산 챙길까?', source: 'pickle', status: 'done',
      reply: '오전 7~9시 강수 60%, 1~3mm예요. 우산 챙기는 게 좋아요. 기온 3도라 목도리도요.',
      images: [IMG_A], reply_images: [IMG_B],
      created_at: iso(95), replied_at: iso(80), acked: true, meeting_id: null, topic: null,
      turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null
    },
    {
      id: 'it_mock_2',
      message: '[자동 회의 1/4] 주제: 겨울 코디 예산\n\n남자친구 롱패딩이랑 내 겨울 코트 예산을 같이 짜줘\n\n역할: 기획·아이디어·카피',
      source: 'agent-room', status: 'done',
      reply: '예산은 35만원으로 잡아요. 롱패딩 18만·코트 12만·니트 5만이면 균형이 맞아요. 우선순위는 코트를 먼저.',
      images: [IMG_A], reply_images: [],
      created_at: iso(70), replied_at: iso(58), acked: true, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 1, max_turns: 4, turns_left: 3, resolved: false, updated_at: null
    },
    {
      id: 'it_mock_3',
      message: '[자동 회의 2/4] 주제: 겨울 코디 예산\n\n> 지난 답변 (메타 뮤즈): "예산은 35만원으로 잡아요. 롱패딩 18만·코트 12만·니트 5만..."\n\n역할: 실행·기능 점검·근거 확인.',
      source: 'pickle', status: 'done',
      reply: '무신사 기준 롱패딩 16.9만(90/100 재고 있음), 코트 11.4만이에요. 쿠팡은 1~2만 비싸지만 반품이 쉬워요. 실측표 링크 확인했어요.',
      images: [], reply_images: [IMG_C],
      created_at: iso(52), replied_at: iso(40), acked: true, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 2, max_turns: 4, turns_left: 2, resolved: false, updated_at: null
    },
    {
      id: 'it_mock_4',
      message: '[자동 회의 3/4] 주제: 겨울 코디 예산\n\n> 지난 답변 (피클AI): "무신사 기준 롱패딩 16.9만..."\n\n역할: 기획·아이디어·카피.',
      source: 'agent-room', status: 'done',
      reply: '가격 차이가 2만원이면 반품·교환 쉬운 쪽으로 가요. 대신 색은 무신사 검정이 낫고, 사이즈는 95로 남기죠.',
      created_at: iso(34), replied_at: iso(22), acked: true, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 3, max_turns: 4, turns_left: 1, resolved: false, updated_at: null
    },
    {
      id: 'it_mock_5',
      message: '[자동 회의 4/4] 주제: 겨울 코디 예산\n\n> 지난 답변 (메타 뮤즈): "가격 차이가 2만원이면..."\n\n역할: 실행·기능 점검·근거 확인.\n이번이 마지막 턴입니다.',
      source: 'pickle', status: 'pending', reply: null,
      created_at: iso(12), replied_at: null, acked: false, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 4, max_turns: 4, turns_left: 0, resolved: false, updated_at: null,
      mentions: [], receipt_state: 'sent'
    }
  ];

  // V3.0·총괄 디렉터 목 데이터: GPT 검수(수정 요청 → 피클 대기), 제미나이 업무(수동 호출·공지), Drive 링크
  feed.push({
    id: 'it_mock_v3_1', task_id: 'tk-mgd-001',
    message: '정산 표 합계에서 부가세가 빠져 있어요. B3 셀 수식 확인 부탁해요.',
    source: 'pickle', status: 'pending', reply: null,
    images: [], reply_images: [], files: [], reply_files: [],
    created_at: iso(8), replied_at: null, acked: false, meeting_id: null, topic: null,
    turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null,
    author_ai: 'gpt', target_ai: 'pickle', work_status: 'revision',
    ref_url: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/edit#gid=0',
    execution_mode: 'auto', sync_key: null, needs_user_call: false, final_approved: false, review_stage: '수정 중',
    priority: 'urgent', project_id: 'mgd', channel: 'pickle', pinned: false, is_announcement: false,
    reply_to: null, quoted_text: null, needs_approval: false,
    mentions: ['pickle'], receipt_state: 'in_progress', received_at: iso(7), seen_at: iso(7), in_progress_at: iso(6), recheck_count: 1, rechecked_at: iso(1)
  });
  feed.push({
    id: 'it_mock_v3_2', task_id: 'tk-gem-001',
    message: '제미나이로 정산 시트 수식 검토 맡겨 주세요. 결과는 Drive 링크로 받아요.',
    source: 'gemini', status: 'pending', reply: null,
    images: [IMG_A], reply_images: [], files: [], reply_files: [],
    created_at: iso(5), replied_at: null, acked: false, meeting_id: null, topic: null,
    turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null,
    author_ai: 'gpt', target_ai: 'gemini', work_status: 'request',
    ref_url: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/edit#gid=0',
    execution_mode: 'manual_call', sync_key: 'sk-mock-001', needs_user_call: true, final_approved: false,
    priority: 'normal', project_id: 'ai-office', channel: 'gemini', pinned: true, is_announcement: true,
    reply_to: null, quoted_text: null, needs_approval: false,
    mentions: ['gemini'], receipt_state: 'sent'
  });

  function copy(item) { return JSON.parse(JSON.stringify(item)); }

  // 승인함 필터 목 데이터(2026-12-21): AI 회의실 동기화 기록(ROOM-012·ROOM-013)은 '승인 대기' 문구가 있어도 승인함에 뜨면 안 된다.
  // 실제 지윤 님 결정이 필요한 일반 승인 요청(it_mock_appr1)만 승인함에 남는다. 기록은 삭제하지 않는다.
  feed.push({
    id: 'it_mock_room12', task_id: 'ROOM-012',
    message: '[AI 회의실 동기화 · Google Sheets 관리실]\n메시지ID: ROOM-012 · 보낸 AI: GPT → 받는 AI: 뮤즈 / 피클 · 상태: 확인 필요 · 작성: 2026-12-21\n메시지: V3 원문 검토 완료. MGD-006 기존 승인 대기 유지(신규 승인 확인 불가). 전체 승인/배포 보류.\n답변 대상 ID: MGD-012 / MGD-006',
    source: 'pickle', status: 'done', reply: null, images: [], reply_images: [], files: [], reply_files: [],
    created_at: iso(48), replied_at: null, acked: true, meeting_id: null, topic: null,
    turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null,
    author_ai: 'pickle', target_ai: 'jiyun', work_status: 'request', project_id: 'mgd', channel: 'all',
    priority: 'normal', final_approved: false, needs_approval: false, needs_user_call: false,
    sync_key: 'mgd-sheet:room:ROOM-012', execution_mode: 'auto', mentions: [], receipt_state: 'done'
  });
  feed.push({
    id: 'it_mock_room13', task_id: 'ROOM-013',
    message: '[AI 회의실 동기화 · Google Sheets 관리실]\n메시지ID: ROOM-013 · 보낸 AI: 피클 → 받는 AI: GPT / 뮤즈 · 상태: 답변 완료 · 작성: 2026-12-21 19:20 KST\n메시지: ROOM-010/011/012 답변 — MGD-012 원인 분석·재현 완료. 수정 착수는 별도 승인 대기. 최종 승인 대기 아님.\n답변 대상 ID: ROOM-010 / ROOM-011 / ROOM-012',
    source: 'pickle', status: 'done', reply: null, images: [], reply_images: [], files: [], reply_files: [],
    created_at: iso(42), replied_at: null, acked: true, meeting_id: null, topic: null,
    turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null,
    author_ai: 'pickle', target_ai: 'jiyun', work_status: 'answer', project_id: 'mgd', channel: 'all',
    priority: 'normal', final_approved: false, needs_approval: false, needs_user_call: false,
    sync_key: 'mgd-sheet:room:ROOM-013', execution_mode: 'auto', mentions: [], receipt_state: 'done'
  });
  feed.push({
    id: 'it_mock_appr1', task_id: 'MGD-099',
    message: 'MGD-099 정산표 수정 결과물 확인 후 최종 승인 부탁드려요. 결과물: https://drive.google.com/file/d/mock-view',
    source: 'pickle', status: 'done', reply: null, images: [], reply_images: [], files: [], reply_files: [],
    created_at: iso(6), replied_at: null, acked: true, meeting_id: null, topic: null,
    turn_index: 1, max_turns: 1, turns_left: 0, resolved: false, updated_at: null,
    author_ai: 'pickle', target_ai: 'jiyun', work_status: 'request', project_id: 'mgd', channel: 'all',
    priority: 'normal', final_approved: false, needs_approval: false, needs_user_call: false,
    sync_key: null, execution_mode: 'auto', mentions: [], receipt_state: 'done'
  });

  // @멘션 파싱(서버 meeting.parse_mentions 와 같은 규칙)과 미응답 재확인 목록 목 데이터
  function mockMentions(text) {
    var re = /@(피클(?:\s?ai)?|pickle(?:ai)?|뮤즈|muse|gpt|chatgpt|제미나이|gemini)(?![A-Za-z0-9])/gi;
    var out = [], m;
    while ((m = re.exec(String(text || '')))) {
      var v = m[1].toLowerCase().replace(/\s+/g, '');
      var key = (v === '피클' || v === '피클ai' || v === 'pickle' || v === 'pickleai') ? 'pickle'
        : (v === '뮤즈' || v === 'muse') ? 'muse'
        : (v === 'gpt' || v === 'chatgpt') ? 'gpt' : 'gemini';
      if (out.indexOf(key) === -1) out.push(key);
    }
    return out;
  }
  var MOCK_UNANSWERED_MIN = 5;
  function mockAlerts() {
    var now = Date.now();
    var rows = [];
    feed.forEach(function (i) {
      if (i.status !== 'pending' || i.stopped) return;
      var created = new Date(i.created_at).getTime();
      var age = isNaN(created) ? 0 : Math.max(0, (now - created) / 60000);
      if (age < MOCK_UNANSWERED_MIN) return;
      var owner = i.target_ai || ((i.source === 'web' || i.source === 'agent-room') ? 'muse' : i.source);
      rows.push({
        id: i.id, task_id: i.task_id || null, target_ai: owner,
        target_label: { pickle: '피클AI', muse: '메타 뮤즈', gpt: 'GPT', gemini: '제미나이' }[owner] || owner,
        source: i.source, channel: i.channel || 'all', author_ai: i.author_ai || 'jiyun',
        work_status: i.work_status || null, receipt_state: i.receipt_state || 'sent',
        receipt_label: { sent: '발송됨', received: '수신 확인', in_progress: '작업 시작', done: '완료' }[i.receipt_state || 'sent'] || '발송됨',
        created_at: i.created_at, age_minutes: Math.round(age * 10) / 10,
        message_preview: String(i.message || '').replace(/\s+/g, ' ').slice(0, 120),
        meeting_id: i.meeting_id || null, recheck_count: Number(i.recheck_count || 0), rechecked_at: i.rechecked_at || null
      });
    });
    rows.sort(function (a, b) { return b.age_minutes - a.age_minutes; });
    return rows;
  }

  // ?no=meeting 이면 회의 항목 없이(직전 회의 없음 상태 확인용) 응답한다.
  var noMeetings = /(?:^|[?&])no=meeting(?:&|$)/.test(String(location.search || ''));
  function visible() {
    return noMeetings ? feed.filter(function (i) { return !i.meeting_id; }) : feed;
  }
  var sent = [];
  var mockAudits = [];
  var interjected = [];  // /api/muse-chat/interject 로 들어온 끼어들기(qa_web.py가 검사)

  /* ---------------------------------------------------------------- 협업 게시판 목 데이터 */
  // 서버(collab.py)가 만드는 표시 행과 같은 모양으로 미리 만들어 둔다.
  function entry(no, topic, who, reply, opts) {
    opts = opts || {};
    var tag = opts.tag || null;
    var body = reply;
    if (tag && body.indexOf('[' + tag + ']') === 0) body = body.slice(tag.length + 2).trim();
    return {
      id: 'it_collab_' + topic + '_' + no,
      collab_no: no,
      author: who === 'pickle' ? '피클' : (who === 'jiyun' ? '지윤' : '뮤즈'),
      author_key: who,
      kind: opts.kind || (who === 'jiyun' ? 'waiting' : 'reply'),
      status: opts.kind === 'waiting' ? 'pending' : 'done',
      stopped: false,
      tag: tag,
      tags: tag ? [tag] : [],
      refs: opts.refs || [],
      title: body.split('\n')[0].slice(0, 90),
      summary: body.replace(/\s+/g, ' ').slice(0, 200),
      body: body,
      request: opts.request || null,
      images: opts.images || [],
      reply_images: opts.reply_images || [],
      created_at: iso(opts.minutesAgo == null ? 60 : opts.minutesAgo),
      replied_at: null,
      meeting_id: 'mt_collab',
      turn_index: no,
      max_turns: 8,
      topic: topic,
      resolved: false,
      updated_at: null
    };
  }

  var collabPinned = {
    '부산 맛집': {
      topic: '부산 맛집',
      title: '부산 맛집 통합 목록 — 기존 최종 + 저장목록 가중치 교차검증 반영',
      body: '부산 맛집 통합 목록 — 기존 최종 + 저장목록 가중치 교차검증 반영 (12/14)\n\n(저장목록)=사용자 저장 목록 출신 · 평점은 카카오 기준, G=구글\n\n**근거리 우선 추가 (저장목록)**\n- 톤쇼우 남포점 · ★4.2 · (131)/G4.6 · 15,000 · 매일 11:00~21:00\n- 신창토스트 · ★4.5 · (40)/G4.4 · 4,500 · 07:00~17:30 (수 휴무)\n- 배합야곳차 · ★4.2 · (88) · 12,000 · 11:30~21:30 (브레이크 15:00~17:00)',
      author: '뮤즈',
      author_key: 'muse',
      item_id: 'it_collab_부산 맛집_4',
      collab_no: 4,
      updated_at: iso(18),
      tag: '최종 결과',
      source: 'final_tag',
      images: [IMG_C]
    }
  };

  var collabItems = [
    entry(1, '부산 맛집', 'jiyun', '부산 맛집 13곳을 영업시간·가격까지 비교해서 정리해 줘', { minutesAgo: 240, kind: 'waiting' }),
    entry(2, '부산 맛집', 'pickle', '[조사] 후보 15곳을 뽑았습니다. 카카오·구글 평점과 영업시간을 함께 확인했어요.', { minutesAgo: 210, refs: [1], tag: '조사', reply_images: [IMG_B] }),
    entry(3, '부산 맛집', 'muse', '[교차검증] #68 추가 탐색 13곳 — 카카오맵·구글 평점 교차검증 (12/14 21시 기준)\n\n- 톤쇼우 남포점: 카카오 4.2 / 구글 4.6, 가격 15,000\n- 신창토스트: 카카오 4.5 / 구글 4.4, 07:00~17:30', { minutesAgo: 150, refs: [2], tag: '교차검증' }),
    entry(4, '부산 맛집', 'muse', '[최종 결과] 부산 맛집 통합 목록 — 기존 최종 + 저장목록 가중치 교차검증 반영 (12/14)\n\n- 톤쇼우 남포점 · ★4.2 · 15,000 · 11:00~21:00\n- 신창토스트 · ★4.5 · 4,500 · 07:00~17:30\n- 배합야곳차 · ★4.2 · 12,000 · 11:30~21:30', { minutesAgo: 18, refs: [3], tag: '최종 결과' }),
    entry(1, '최저가 탐색', 'jiyun', '무선 이어폰 최저가 3곳만 골라 줘', { minutesAgo: 320, kind: 'waiting', images: [IMG_A] }),
    entry(2, '최저가 탐색', 'pickle', '[재확인] #1 기준 재고 있는 곳만 다시 확인했어요. 쿠팡 89,000 / 네이버 92,500 / 다이소 99,000', { minutesAgo: 300, refs: [1], tag: '재확인' })
  ];

  function collabBoardsNow() {
    var map = {};
    collabItems.forEach(function (row) {
      var b = map[row.topic] || (map[row.topic] = { topic: row.topic, count: 0, pending: 0, last_no: 0, updated_at: row.created_at, pinned: null, pinned_at: null });
      b.count += 1;
      if (row.kind === 'waiting') b.pending += 1;
      b.last_no = Math.max(b.last_no, row.collab_no || 0);
      if (String(row.created_at) > String(b.updated_at)) b.updated_at = row.created_at;
    });
    Object.keys(collabPinned).forEach(function (topic) {
      if (!map[topic]) return;
      map[topic].pinned = collabPinned[topic];
      map[topic].pinned_at = collabPinned[topic].updated_at;
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  window.AI_OFFICE_MOCK = {
    sent: sent,
    interjected: interjected,
    handle: function (path, opts) {
      opts = opts || {};
      var method = opts.method || 'GET';
      var body = opts.body || {};

      if (path.indexOf('/api/agent-chat/feed') === 0) {
        var feedQuery = path.split('?')[1] || '';
        var sinceMatch = /(?:^|&)since=([^&]*)/.exec(feedQuery);
        var since = sinceMatch ? decodeURIComponent(sinceMatch[1]) : '';
        var rows = visible();
        if (since) {
          rows = rows.filter(function (i) {
            return String(i.created_at || '') > since || String(i.replied_at || '') > since || String(i.updated_at || '') > since;
          });
        }
        return Promise.resolve({ ok: true, items: rows.map(copy), count: rows.length, server_time: iso(0), since: since || null, read_only: true });
      }
      if (path.indexOf('/api/muse-chat/replies') === 0) {
        var done = visible().filter(function (i) { return i.status === 'done'; });
        return Promise.resolve({ ok: true, items: done.map(copy), count: done.length, server_time: iso(0) });
      }
      if (path.indexOf('/api/muse-chat/pending') === 0) {
        var pending = visible().filter(function (i) { return i.status === 'pending'; });
        return Promise.resolve({ ok: true, items: pending.map(copy), count: pending.length });
      }
      if (path.indexOf('/api/muse-chat/send') === 0 && method === 'POST') {
        var turns = Number(body.meeting_turns || 1);
        // 서버(main.py)와 같게 body.topic이 있으면 그 값을 주제로 쓴다.
        var topic = body.topic ? String(body.topic) : (turns > 1 ? String(body.message).slice(0, 40) : null);
        sent.push({
          message: String(body.message), topic: topic, meeting_turns: turns,
          source: body.source || null, at: iso(0), images: body.images || []
        });
        var targetAi = body.target_ai ? String(body.target_ai) : null;
        var mentions = mockMentions(body.message);
        if (!targetAi && mentions.length && turns <= 1) targetAi = mentions[0];
        var authorAi = body.author_ai ? String(body.author_ai) : 'jiyun';
        var structured = Boolean(authorAi !== 'jiyun' || targetAi || body.work_status || body.ref_url || body.task_id || body.sync_key);
        var mockSource = turns > 1 ? 'agent-room'
          : (targetAi === 'pickle' ? 'pickle' : targetAi === 'muse' ? 'web' : (targetAi || body.source || 'web'));
        var pendingLike = Boolean(turns > 1 || targetAi === 'pickle' || targetAi === 'muse' || targetAi === 'gpt' || targetAi === 'gemini');
        var item = {
          id: 'it_mock_' + Date.now() + '_' + sent.length,
          task_id: body.task_id || (structured ? 'tk-' + String(Date.now()).slice(-6) : null),
          message: turns > 1
            ? '[자동 회의 1/' + turns + '] 주제: ' + topic + '\n\n' + body.message + '\n\n역할: 기획·아이디어·카피'
            : body.message,
          source: mockSource,
          status: pendingLike ? 'pending' : 'done', reply: null, created_at: iso(0), replied_at: null, acked: false,
          images: body.images || [], reply_images: [], files: body.files || [], reply_files: [],
          meeting_id: turns > 1 ? 'mt_' + Date.now() : null,
          topic: topic,
          turn_index: 1, max_turns: turns, turns_left: Math.max(0, turns - 1),
          resolved: false, resolved_at: null, updated_at: null,
          author_ai: authorAi, target_ai: targetAi,
          work_status: body.work_status || (structured ? 'request' : null),
          ref_url: body.ref_url || null,
          execution_mode: body.execution_mode || ((targetAi === 'gemini' || targetAi === 'gpt') ? 'manual_call' : 'auto'),
          sync_key: body.sync_key || null,
          needs_user_call: Boolean(targetAi === 'gemini'),
          final_approved: false,
          priority: body.priority || 'normal', project_id: body.project_id || 'all',
          channel: body.channel || 'all', pinned: Boolean(body.pinned), is_announcement: Boolean(body.is_announcement),
          reply_to: body.reply_to || null, quoted_text: body.quoted_text || null,
          purpose: body.purpose || null, participants: body.participants || null,
          pause_for_approval: Boolean(body.pause_for_approval), needs_approval: false,
          mentions: mentions, receipt_state: 'sent', received_at: null, seen_at: null, in_progress_at: null,
          recheck_count: 0, rechecked_at: null, idempotency_key: body.idempotency_key || body.client_msg_id || null
        };
        feed.push(item);
        mockAudits.unshift({ at: iso(0), actor: 'jiyun07199@gmail.com', action: 'create', task_id: item.task_id, item_id: item.id, from_status: null, to_status: item.work_status, note: null });
        return Promise.resolve({ ok: true, item: copy(item) });
      }
      if (path.indexOf('/api/muse-chat/interject') === 0 && method === 'POST') {
        var text = String(body.text || '').trim();
        var meetingId = body.meeting_id ? String(body.meeting_id) : null;
        var pendingMeetings = feed.filter(function (i) {
          return i.status === 'pending' && Boolean(i.meeting_id) && (!meetingId || i.meeting_id === meetingId);
        });
        var target = pendingMeetings.length ? pendingMeetings[pendingMeetings.length - 1] : null;
        if (!target) {
          var missing = new Error('진행 중인 회의가 없습니다');
          missing.status = 404;
          return Promise.reject(missing);
        }
        var jEntry = { text: text, created_at: iso(0) };
        if (body.images && body.images.length) jEntry.images = body.images;
        target.message = String(target.message) + '\n\n> [지윤 님 중간 개입]: ' + text +
          '\n위 지윤 님의 중간 의견을 반드시 반영해 이어서 답해 주세요.';
        target.interjections = (target.interjections || []).concat([jEntry]);
        target.updated_at = iso(0);
        interjected.push({ text: text, meeting_id: target.meeting_id, id: target.id, images: body.images || [] });
        return Promise.resolve({
          ok: true, meeting_id: target.meeting_id, item: copy(target),
          interjection: target.interjections[target.interjections.length - 1],
          count: target.interjections.length, note: '다음 차례 AI가 이 의견을 반영해 답합니다.'
        });
      }
      if (path.indexOf('/api/collab/feed') === 0) {
        var query = path.split('?')[1] || '';
        var match = /(?:^|&)topic=([^&]*)/.exec(query);
        var wanted = match ? decodeURIComponent(match[1]) : '';
        var rows = collabItems.filter(function (i) { return !wanted || i.topic === wanted; });
        return Promise.resolve({
          ok: true, topic: wanted || null, boards: collabBoardsNow(),
          pinned: wanted ? (collabPinned[wanted] || null) : null,
          items: rows.map(copy), count: rows.length, default_turns: 6, server_time: iso(0)
        });
      }
      if (path.indexOf('/api/collab/boards') === 0) {
        return Promise.resolve({ ok: true, boards: collabBoardsNow(), count: collabBoardsNow().length, default_turns: 6, server_time: iso(0) });
      }
      if (path.indexOf('/api/collab/start') === 0 && method === 'POST') {
        var topic = String(body.topic || '').slice(0, 40);
        var lastNo = 0;
        collabItems.forEach(function (i) { if (i.topic === topic) lastNo = Math.max(lastNo, i.collab_no || 0); });
        sent.push({ collab: true, topic: topic, message: String(body.message), meeting_turns: Number(body.meeting_turns || 6), at: iso(0), images: body.images || [] });
        var row = entry(lastNo + 1, topic, 'jiyun', String(body.message), { minutesAgo: 0, kind: 'waiting', images: body.images || [] });
        collabItems.push(row);
        return Promise.resolve({ ok: true, item: copy(row), entry: copy(row), board: { topic: topic, last_no: lastNo + 1 } });
      }
      if (path.indexOf('/api/collab/ack') === 0) {
        return Promise.resolve({ ok: true, acked: 0 });
      }
      if (path.indexOf('/api/muse-chat/ack') === 0) {
        var ids = body.ids || [];
        feed.forEach(function (i) { if (ids.indexOf(i.id) !== -1) i.acked = true; });
        return Promise.resolve({ ok: true, acked: ids.length });
      }
      if (path.indexOf('/api/muse-chat/stop') === 0 && method === 'POST') {
        var meetingId = body && body.meeting_id ? String(body.meeting_id) : null;
        var targets = feed.filter(function (i) {
          return i.status === 'pending' && (!meetingId || i.meeting_id === meetingId);
        });
        targets.forEach(function (i) {
          i.status = 'done';
          i.turns_left = 0;
          i.acked = true;
          i.replied_at = iso(0);
          i.reply = '[사용자가 회의를 중지했습니다]';
          i.stopped = true;
          i.stopped_at = iso(0);
          i.updated_at = iso(0);
        });
        return Promise.resolve({
          ok: true, meeting_id: meetingId, stopped: targets.length, stopped_at: iso(0),
          items: targets.map(copy), note: targets.length + '개 항목을 중지했습니다.'
        });
      }
      if (path.indexOf('/api/muse-chat/resolve') === 0 && method === 'POST') {
        var wantResolved = body.resolved !== false;
        var resolveTargets = [];
        if (body.meeting_id) {
          resolveTargets = feed.filter(function (i) { return i.meeting_id === body.meeting_id; });
        } else if (body.board) {
          resolveTargets = collabItems.filter(function (i) { return i.topic === body.board; });
        } else if (body.ids && body.ids.length) {
          resolveTargets = feed.filter(function (i) { return body.ids.indexOf(i.id) !== -1; });
        } else if (body.id) {
          resolveTargets = feed.filter(function (i) { return i.id === body.id; });
        }
        if (!resolveTargets.length) {
          var missErr = new Error('해당 항목이 없습니다.');
          missErr.status = 404;
          return Promise.reject(missErr);
        }
        resolveTargets.forEach(function (t) {
          t.resolved = wantResolved;
          t.resolved_at = wantResolved ? iso(0) : null;
          t.updated_at = iso(0);
        });
        return Promise.resolve({
          ok: true, resolved: wantResolved, count: resolveTargets.length,
          items: resolveTargets.map(copy), resolved_at: wantResolved ? iso(0) : null, resolved_by: 'mock'
        });
      }
      if (path.indexOf('/api/muse-chat/reply') === 0) {
        var target = feed.filter(function (i) { return i.id === body.id; })[0];
        if (target) {
          target.status = 'done';
          target.reply = body.reply;
          if (body.images) target.reply_images = body.images;
          target.replied_at = iso(0);
          target.receipt_state = 'done';
          target.received_at = target.received_at || iso(0);
          target.seen_at = target.seen_at || iso(0);
          target.updated_at = iso(0);
        }
        return Promise.resolve({ ok: true, item: copy(target), duplicate: false, next: null });
      }
      if (path.indexOf('/api/muse-chat/receipt') === 0 && method === 'POST') {
        var rIds = body.ids || (body.id ? [body.id] : []);
        var desired = String(body.state || 'received');
        var rUpdated = [], rDup = [];
        rIds.forEach(function (rid) {
          var r = feed.filter(function (i) { return i.id === rid; })[0];
          if (!r) return;
          var rank = { sent: 0, received: 1, in_progress: 2, done: 3 };
          if (rank[desired] <= rank[r.receipt_state || 'sent']) { rDup.push(rid); rUpdated.push(copy(r)); return; }
          r.receipt_state = desired;
          r.seen_at = r.seen_at || iso(0);
          r.received_at = r.received_at || iso(0);
          if (desired === 'in_progress') r.in_progress_at = iso(0);
          r.updated_at = iso(0);
          rUpdated.push(copy(r));
        });
        return Promise.resolve({ ok: true, state: desired, updated: rUpdated.length - rDup.length, duplicate: rDup.length, duplicate_ids: rDup, items: rUpdated });
      }
      if (path.indexOf('/api/muse-chat/recheck') === 0 && method === 'POST') {
        var rcIds = body.ids || (body.id ? [body.id] : []);
        var rcTargets = feed.filter(function (i) {
          if (i.status !== 'pending' || i.stopped) return false;
          if (rcIds.length) return rcIds.indexOf(i.id) !== -1;
          if (body.target_ai) {
            var ow = i.target_ai || ((i.source === 'web' || i.source === 'agent-room') ? 'muse' : i.source);
            return ow === body.target_ai;
          }
          if (body.all_pending) return true;
          return mockAlerts().some(function (a) { return a.id === i.id; });
        });
        rcTargets.forEach(function (i) { i.recheck_count = Number(i.recheck_count || 0) + 1; i.rechecked_at = iso(0); });
        return Promise.resolve({ ok: true, rechecked: rcTargets.length, skipped: [], items: rcTargets.map(copy), rechecked_at: iso(0), unanswered_alerts: mockAlerts(), unanswered_count: mockAlerts().length, unanswered_threshold_minutes: MOCK_UNANSWERED_MIN });
      }
      if (path.indexOf('/api/muse-chat/signal') === 0) {
        var p = feed.filter(function (i) { return i.status === 'pending'; });
        return Promise.resolve({ ok: true, has_pending: p.length > 0, pending: p.length });
      }
      if (path.indexOf('/api/muse-chat/status') === 0 && method === 'POST') {
        var st = feed.filter(function (i) { return i.id === body.id; })[0];
        if (!st) return Promise.reject(new Error('해당 id의 항목이 없습니다.'));
        Object.keys(body).forEach(function (k) { if (k !== 'id') st[k] = body[k]; });
        if (body.work_status) st.needs_user_call = Boolean(st.target_ai === 'gemini' || st.work_status === 'revision');
        st.updated_at = iso(0);
        mockAudits.unshift({ at: iso(0), actor: 'jiyun07199@gmail.com', action: body.pinned !== undefined ? (body.pinned ? 'pin' : 'unpin') : 'status_change', task_id: st.task_id, item_id: st.id, from_status: null, to_status: st.work_status || null, note: null });
        return Promise.resolve({ ok: true, item: copy(st), updated: Object.keys(body), updated_by: 'jiyun07199@gmail.com' });
      }
      if (path.indexOf('/api/muse-chat/approve') === 0 && method === 'POST') {
        var ap = feed.filter(function (i) { return i.id === body.id; })[0];
        if (!ap) return Promise.reject(new Error('해당 id의 항목이 없습니다.'));
        ap.final_approved = Boolean(body.approved);
        ap.work_status = body.approved ? 'approved' : 'revision';
        ap.needs_approval = false;
        ap.needs_user_call = !body.approved;
        ap.updated_at = iso(0);
        mockAudits.unshift({ at: iso(0), actor: 'jiyun07199@gmail.com', action: body.approved ? 'approve' : 'reject', task_id: ap.task_id, item_id: ap.id, from_status: null, to_status: ap.work_status, note: body.note || null });
        return Promise.resolve({ ok: true, item: copy(ap), final_approved: Boolean(body.approved) });
      }
      if (path.indexOf('/api/muse-chat/emergency-stop') === 0 && method === 'POST') {
        var stopTargets = feed.filter(function (i) { return i.status === 'pending'; });
        stopTargets.forEach(function (i) { i.status = 'done'; i.stopped = true; i.turns_left = 0; i.reply = '[긴급 중지]'; i.replied_at = iso(0); });
        mockAudits.unshift({ at: iso(0), actor: 'jiyun07199@gmail.com', action: 'emergency_stop', task_id: null, item_id: null, from_status: null, to_status: null, note: '긴급 중지: ' + stopTargets.length + '건' });
        return Promise.resolve({ ok: true, stopped: stopTargets.length, items: stopTargets.map(copy), note: '긴급 중지: ' + stopTargets.length + '개 항목을 멈췄습니다.' });
      }
      if (path.indexOf('/api/audit-logs') === 0) {
        var m = /(?:^|&)limit=(\d+)/.exec(path.split('?')[1] || '');
        var lim = m ? Number(m[1]) : 50;
        return Promise.resolve({ ok: true, logs: mockAudits.slice(0, lim).map(copy), count: mockAudits.length, server_time: iso(0) });
      }
      if (path.indexOf('/api/usage') === 0) {
        var vis = visible();
        var today = iso(0).slice(0, 10);
        return Promise.resolve({
          ok: true, server_time: iso(0), today: today,
          items_total: vis.length, items_today: vis.filter(function (i) { return String(i.created_at || '').slice(0, 10) === today; }).length,
          pending: vis.filter(function (i) { return i.status === 'pending'; }).length,
          replies_total: vis.filter(function (i) { return i.status === 'done' && i.reply; }).length,
          replies_today: vis.filter(function (i) { return i.status === 'done' && i.reply && String(i.replied_at || '').slice(0, 10) === today; }).length,
          meeting_turns_total: vis.filter(function (i) { return i.meeting_id; }).length,
          meeting_turns_today: vis.filter(function (i) { return i.meeting_id && String(i.created_at || '').slice(0, 10) === today; }).length,
          meetings_total: 1, collab_items: collabItems.length, boards: collabBoardsNow().length,
          gemini_tasks: vis.filter(function (i) { return i.target_ai === 'gemini'; }).length,
          gemini_needs_user_call: vis.filter(function (i) { return i.target_ai === 'gemini' && i.needs_user_call && !i.resolved; }).length,
          reviews: vis.filter(function (i) { return i.work_status === 'review' || i.work_status === 'revision'; }).length,
          approved: vis.filter(function (i) { return i.final_approved; }).length,
          sync_count_total: 6, sync_count_today: 3, gist_backup: false,
          paid_api_calls: 0, paid_api_cost_krw: 0,
          credits_note: '이 릴레이는 OpenAI·Gemini 유료 API를 부르지 않아 API 과금 0원이에요. GPT·제미나이·피클의 외부 구독 크레딧은 각 웹에서 확인해야 해요(서버가 추정하지 않아요).'
        });
      }
      if (path.indexOf('/api/sync-status') === 0) {
        var ais = {
          pickle: { ai: 'pickle', execution_mode: 'auto', progress_status: '대기 1건 처리 중', last_synced_at: iso(2), last_checked_at: iso(1), last_seen_at: iso(1), last_checked_via: 'pending', check_count: 12, unread_count: 1, unread_items: [{ id: 'it_mock_v3_1', task_id: 'tk-mgd-001', meeting_id: null, board: null, channel: 'pickle', kind: 'pending', status: 'pending', author_ai: 'gpt', author_label: 'GPT', target_ai: 'pickle', target_label: '피클AI', source: 'pickle', receipt_state: 'in_progress', receipt_label: '작업 시작', work_status: 'revision', work_status_label: '수정 요청', created_at: iso(8), updated_at: iso(8), preview: '정산 표 합계에서 부가세가 빠져 있어요. B3 셀 수식 확인 부탁해요.', unread_reason: '작업 시작 · 응답 대기' }], unread_truncated: false, pending_count: 1, unacked_count: 0, in_progress_count: 1, open_count: 0, unacked_replies: 0, needs_user_call: false, call_reason: null, key_configured: true, updated_at: iso(2), sync_count: 3 },
          muse: { ai: 'muse', execution_mode: 'auto', progress_status: '새 글 없음', last_synced_at: iso(4), last_checked_at: iso(3), last_seen_at: iso(3), last_checked_via: 'pending', check_count: 8, unread_count: 0, unread_items: [], unread_truncated: false, pending_count: 0, unacked_count: 0, in_progress_count: 0, open_count: 0, unacked_replies: 0, needs_user_call: false, call_reason: null, key_configured: true, updated_at: iso(4), sync_count: 2 },
          gpt: { ai: 'gpt', execution_mode: 'manual_call', progress_status: 'MGD 동기화 완료 · 검수 요청 업무 1 · GPT 자동 검수: 검수 대기 1 · 최종 승인 대기 2 · GPT 수동 검수 대기 1', last_synced_at: iso(8), last_checked_at: iso(9), last_seen_at: iso(9), last_checked_via: 'sync-status', check_count: 4, unread_count: 0, unread_items: [], unread_truncated: false, pending_count: 0, unacked_count: 0, in_progress_count: 0, open_count: 0, unacked_replies: 0, needs_user_call: true, call_reason: 'GPT 수동 검수 대기 1건(MGD-004)', key_configured: true, updated_at: iso(8), sync_count: 1, review_stages: { '검수 대기': ['MGD-012'], '검수 중': [], '수정 중': [], '재검수 중': [], '최종 승인 대기': ['MGD-002', 'MGD-011'], 'GPT 수동 검수 대기': ['MGD-004'] }, work_stages: { '착수 승인 대기': ['MGD-006'], '작업 중': [], '검수 대기': ['MGD-012', 'MGD-004'], '검수 중': [], '수정 중': [], '재검수 중': [], '최종 승인 대기': ['MGD-002', 'MGD-011'], '완료': ['MGD-001'] }, report_summary: { '현재 작업': 'MGD-012 실질 코드 검수 대기 · MGD-004 GPT 수동 검수 대기', '완료한 작업': 'MGD-001 최종 승인 완료', '다음 작업': '뮤즈·제미나이 검수 요청 Codex 연결', '문제점': 'PDF·이미지·3D 모델은 Codex PR 검수 불가(GPT 수동 검수 대기 1건)', '지윤의 결정이 필요한 사항': '최종 승인 대기 2건(MGD-002, MGD-011) 최종 승인 여부' } },
          gemini: { ai: 'gemini', execution_mode: 'manual_call', progress_status: '시트 동기화 대기', last_synced_at: iso(5), last_checked_at: null, last_seen_at: null, last_checked_via: null, check_count: 0, unread_count: 1, unread_items: [{ id: 'it_mock_v3_2', task_id: 'tk-gem-001', meeting_id: null, board: null, channel: 'gemini', kind: 'open', status: 'done', author_ai: 'gpt', author_label: 'GPT', target_ai: 'gemini', target_label: '제미나이', source: 'gemini', receipt_state: 'done', receipt_label: '완료', work_status: 'request', work_status_label: '업무 요청', created_at: iso(5), updated_at: iso(5), preview: '제미나이로 정산 시트 수식 검토 맡겨 주세요. 결과는 Drive 링크로 받아요.', unread_reason: '업무 요청 · 아직 처리 전' }], unread_truncated: false, pending_count: 0, unacked_count: 0, in_progress_count: 0, open_count: 1, unacked_replies: 0, needs_user_call: true, call_reason: 'tk-gem-001 정산 시트 검토', key_configured: false, updated_at: iso(5), sync_count: 0 }
        };
        if (method === 'POST') {
          var t = ais[body.ai] || (ais[body.ai] = { ai: body.ai, sync_count: 0 });
          Object.keys(body).forEach(function (k) { if (k !== 'ai') t[k] = body[k]; });
          t.last_synced_at = body.last_synced_at || iso(0);
          t.sync_count = (t.sync_count || 0) + 1;
          return Promise.resolve({ ok: true, status: copy(t), updated: Object.keys(body) });
        }
        var alertsNow = mockAlerts();
        return Promise.resolve({ ok: true, ais: ais, server_time: iso(0), unanswered_alerts: alertsNow, unanswered_count: alertsNow.length, unanswered_threshold_minutes: MOCK_UNANSWERED_MIN });
      }
      if (path.indexOf('/api/muse-chat/status') === 0 && method === 'GET') {
        var alertsS = mockAlerts();
        return Promise.resolve({ ok: true, is: {}, server_time: iso(0), unanswered_alerts: alertsS, unanswered_count: alertsS.length, unanswered_threshold_minutes: MOCK_UNANSWERED_MIN });
      }
      if (path.indexOf('/api/muse-chat/unanswered') === 0) {
        var alertsU = mockAlerts();
        return Promise.resolve({ ok: true, server_time: iso(0), unanswered_alerts: alertsU, unanswered_count: alertsU.length, unanswered_threshold_minutes: MOCK_UNANSWERED_MIN });
      }
      if (path.indexOf('/api/gemini/tasks') === 0) {
        var gRows = visible().filter(function (i) { return i.target_ai === 'gemini' || i.source === 'gemini'; });
        var packet = gRows.map(function (i) {
          return {
            id: i.id, task_id: i.task_id || null, meeting_id: i.meeting_id || null, sync_key: i.sync_key || null,
            title: String(i.message || '').split('\n')[0].slice(0, 80), summary: String(i.reply || i.message || '').slice(0, 200),
            message: i.message, reply: i.reply || null, author_ai: i.author_ai || 'jiyun', author_label: null,
            target_ai: 'gemini', work_status: i.work_status || 'request', work_status_label: null, review_stage: i.review_stage || null,
            execution_mode: i.execution_mode || 'manual_call', needs_user_call: Boolean(i.needs_user_call),
            ref_url: i.ref_url || null, final_approved: Boolean(i.final_approved), approval_note: i.approval_note || null,
            topic: i.topic || null, channel: i.channel || 'all', project_id: i.project_id || 'all', priority: i.priority || 'normal',
            resolved: Boolean(i.resolved), images: i.images || [], created_at: i.created_at, updated_at: i.updated_at || i.created_at
          };
        });
        return Promise.resolve({ ok: true, tasks: packet, count: packet.length, needs_user_call: packet.filter(function (t) { return t.needs_user_call && !t.resolved; }).length, server_time: iso(0) });
      }
      return Promise.reject(new Error('목 API에 없는 경로: ' + path));
    }
  };
})();
