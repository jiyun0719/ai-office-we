/* 디자인 확인용 목(mock) API. 실제 배포 화면(index.html)에서는 쓰이지 않는다.
 * dev/preview.html 에서만 불러온다. 서버·비밀값과 무관하다.
 */
(function () {
  'use strict';

  function iso(minutesAgo) {
    return new Date(Date.now() - minutesAgo * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  var feed = [
    {
      id: 'it_mock_1', message: '내일 아침 서울 비 와? 우산 챙길까?', source: 'pickle', status: 'done',
      reply: '오전 7~9시 강수 60%, 1~3mm예요. 우산 챙기는 게 좋아요. 기온 3도라 목도리도요.',
      created_at: iso(95), replied_at: iso(80), acked: true, meeting_id: null, topic: null,
      turn_index: 1, max_turns: 1, turns_left: 0
    },
    {
      id: 'it_mock_2',
      message: '[자동 회의 1/4] 주제: 겨울 코디 예산\n\n남자친구 롱패딩이랑 내 겨울 코트 예산을 같이 짜줘\n\n역할: 기획·아이디어·카피',
      source: 'agent-room', status: 'done',
      reply: '예산은 35만원으로 잡아요. 롱패딩 18만·코트 12만·니트 5만이면 균형이 맞아요. 우선순위는 코트를 먼저.',
      created_at: iso(70), replied_at: iso(58), acked: true, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 1, max_turns: 4, turns_left: 3
    },
    {
      id: 'it_mock_3',
      message: '[자동 회의 2/4] 주제: 겨울 코디 예산\n\n> 지난 답변 (메타 뮤즈): "예산은 35만원으로 잡아요. 롱패딩 18만·코트 12만·니트 5만..."\n\n역할: 실행·기능 점검·근거 확인.',
      source: 'pickle', status: 'done',
      reply: '무신사 기준 롱패딩 16.9만(90/100 재고 있음), 코트 11.4만이에요. 쿠팡은 1~2만 비싸지만 반품이 쉬워요. 실측표 링크 확인했어요.',
      created_at: iso(52), replied_at: iso(40), acked: true, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 2, max_turns: 4, turns_left: 2
    },
    {
      id: 'it_mock_4',
      message: '[자동 회의 3/4] 주제: 겨울 코디 예산\n\n> 지난 답변 (피클AI): "무신사 기준 롱패딩 16.9만..."\n\n역할: 기획·아이디어·카피.',
      source: 'agent-room', status: 'done',
      reply: '가격 차이가 2만원이면 반품·교환 쉬운 쪽으로 가요. 대신 색은 무신사 검정이 낫고, 사이즈는 95로 남기죠.',
      created_at: iso(34), replied_at: iso(22), acked: true, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 3, max_turns: 4, turns_left: 1
    },
    {
      id: 'it_mock_5',
      message: '[자동 회의 4/4] 주제: 겨울 코디 예산\n\n> 지난 답변 (메타 뮤즈): "가격 차이가 2만원이면..."\n\n역할: 실행·기능 점검·근거 확인.\n이번이 마지막 턴입니다.',
      source: 'pickle', status: 'pending', reply: null,
      created_at: iso(12), replied_at: null, acked: false, meeting_id: 'mt_mock', topic: '겨울 코디 예산',
      turn_index: 4, max_turns: 4, turns_left: 0
    }
  ];

  function copy(item) { return JSON.parse(JSON.stringify(item)); }

  // ?no=meeting 이면 회의 항목 없이(직전 회의 없음 상태 확인용) 응답한다.
  var noMeetings = /(?:^|[?&])no=meeting(?:&|$)/.test(String(location.search || ''));
  function visible() {
    return noMeetings ? feed.filter(function (i) { return !i.meeting_id; }) : feed;
  }
  var sent = [];
  var interjected = [];  // /api/muse-chat/interject 로 들어온 끼어들기(qa_web.py가 검사)

  window.AI_OFFICE_MOCK = {
    sent: sent,
    interjected: interjected,
    handle: function (path, opts) {
      opts = opts || {};
      var method = opts.method || 'GET';
      var body = opts.body || {};

      if (path.indexOf('/api/agent-chat/feed') === 0) {
        var rows = visible();
        return Promise.resolve({ ok: true, items: rows.map(copy), count: rows.length, server_time: iso(0), read_only: true });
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
          source: body.source || null, at: iso(0)
        });
        var item = {
          id: 'it_mock_' + Date.now() + '_' + sent.length,
          message: turns > 1
            ? '[자동 회의 1/' + turns + '] 주제: ' + topic + '\n\n' + body.message + '\n\n역할: 기획·아이디어·카피'
            : body.message,
          source: turns > 1 ? 'agent-room' : (body.source || 'web'),
          status: 'pending', reply: null, created_at: iso(0), replied_at: null, acked: false,
          meeting_id: turns > 1 ? 'mt_' + Date.now() : null,
          topic: topic,
          turn_index: 1, max_turns: turns, turns_left: Math.max(0, turns - 1)
        };
        feed.push(item);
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
        target.message = String(target.message) + '\n\n> [지윤 님 중간 개입]: ' + text +
          '\n위 지윤 님의 중간 의견을 반드시 반영해 이어서 답해 주세요.';
        target.interjections = (target.interjections || []).concat([{ text: text, created_at: iso(0) }]);
        interjected.push({ text: text, meeting_id: target.meeting_id, id: target.id });
        return Promise.resolve({
          ok: true, meeting_id: target.meeting_id, item: copy(target),
          interjection: target.interjections[target.interjections.length - 1],
          count: target.interjections.length, note: '다음 차례 AI가 이 의견을 반영해 답합니다.'
        });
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
        });
        return Promise.resolve({
          ok: true, meeting_id: meetingId, stopped: targets.length, stopped_at: iso(0),
          items: targets.map(copy), note: targets.length + '개 항목을 중지했습니다.'
        });
      }
      if (path.indexOf('/api/muse-chat/reply') === 0) {
        var target = feed.filter(function (i) { return i.id === body.id; })[0];
        if (target) {
          target.status = 'done';
          target.reply = body.reply;
          target.replied_at = iso(0);
        }
        return Promise.resolve({ ok: true, item: copy(target), duplicate: false, next: null });
      }
      if (path.indexOf('/api/muse-chat/signal') === 0) {
        var p = feed.filter(function (i) { return i.status === 'pending'; });
        return Promise.resolve({ ok: true, has_pending: p.length > 0, pending: p.length });
      }
      return Promise.reject(new Error('목 API에 없는 경로: ' + path));
    }
  };
})();
