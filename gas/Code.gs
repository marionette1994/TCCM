/**
 * TCCM Google カレンダー連携用 Google Apps Script (GAS) 中継スクリプト
 *
 * セットアップ手順:
 * 1. https://script.google.com/ で新しいプロジェクトを作成し、このコードを貼り付けます。
 * 2. 下の SECRET_TOKEN に任意の合言葉を設定します（またはスクリプトプロパティ TCCM_TOKEN に設定）。
 * 3. エディタ上部の関数選択で「testCalendarAccess」を選び「▶ 実行」を一度押して、
 *    カレンダーへのアクセス権限を承認します。
 * 4. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」を選択し、
 *    ・次のユーザーとして実行: 自分
 *    ・アクセスできるユーザー: 全員
 *    でデプロイし、発行された /exec の URL を TCCM の「設定」に貼り付けます。
 * ※ コードやトークンを変更した後は、必ず「デプロイ → デプロイを管理 → 編集（鉛筆）→
 *    バージョン：新バージョン → デプロイ」で更新してください。
 */

const SECRET_TOKEN = '';

function testCalendarAccess() {
  const calendars = safeListCalendars_();
  if (typeof Logger !== 'undefined' && Logger && Logger.log) {
    Logger.log('TCCM testCalendarAccess OK: ' + calendars.length + '件のカレンダーを取得しました');
    for (let i = 0; i < calendars.length; i++) {
      Logger.log(' - ' + calendars[i].name + ' (' + calendars[i].id + ')');
    }
  }
  return {
    ok: true,
    count: calendars.length,
    calendars: calendars
  };
}

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const cb = params.callback || '';

  try {
    let propToken = '';
    try {
      propToken = PropertiesService.getScriptProperties().getProperty('TCCM_TOKEN') || '';
    } catch (propErr) {
      propToken = '';
    }
    const expected = String(SECRET_TOKEN || propToken || '').trim();
    if (expected && String(params.token || '').trim() !== expected) {
      return respond_({
        ok: false,
        error: 'unauthorized',
        message: 'トークンが一致しません'
      }, cb);
    }

    const action = String(params.action || 'events').trim();

    if (action === 'calendars') {
      const calendars = safeListCalendars_();
      return respond_({ ok: true, calendars: calendars }, cb);
    }

    if (action === 'events') {
      const range = resolveRange_(params);
      let cals = [];
      try {
        cals = CalendarApp.getAllCalendars() || [];
      } catch (calListErr) {
        return respond_({
          ok: false,
          error: 'calendar_access',
          message: 'カレンダー一覧の取得に失敗しました: ' + String(calListErr)
        }, cb);
      }

      if (params.calIds) {
        const allow = String(params.calIds)
          .split(',')
          .map(function(s) { return s.trim(); })
          .filter(Boolean);
        if (allow.length) {
          cals = cals.filter(function(cal) {
            try {
              return allow.indexOf(cal.getId()) !== -1;
            } catch (err) {
              return false;
            }
          });
        }
      }

      const fromDate = new Date(range.fromMs);
      const toDate = new Date(range.toMs);
      const events = [];

      for (let i = 0; i < cals.length; i++) {
        const cal = cals[i];
        let calId = '';
        let calName = '';
        let evs = [];
        try {
          calId = cal.getId ? String(cal.getId() || '') : '';
        } catch (err) {
          calId = '';
        }
        try {
          calName = cal.getName ? String(cal.getName() || '') : '';
        } catch (err) {
          calName = '';
        }
        try {
          evs = cal.getEvents(fromDate, toDate) || [];
        } catch (err) {
          continue;
        }

        for (let j = 0; j < evs.length; j++) {
          const ev = evs[j];
          try {
            if (ev.getMyStatus && typeof CalendarApp !== 'undefined' && CalendarApp.GuestStatus && ev.getMyStatus() === CalendarApp.GuestStatus.NO) {
              continue;
            }
            const startMs = ev.getStartTime().getTime();
            const endMs = ev.getEndTime().getTime();
            let evId = '';
            try { evId = ev.getId ? String(ev.getId() || '') : ''; } catch (err) { evId = String(j); }
            let title = '(無題)';
            try { title = ev.getTitle() || '(無題)'; } catch (err) { title = '(無題)'; }
            let allDay = false;
            try { allDay = !!ev.isAllDayEvent(); } catch (err) { allDay = false; }
            let location = '';
            try { location = ev.getLocation() || ''; } catch (err) { location = ''; }
            let description = '';
            try { description = (ev.getDescription() || '').slice(0, 200); } catch (err) { description = ''; }

            events.push({
              uid: calId + '::' + evId + '::' + startMs,
              title: title,
              start: startMs,
              end: endMs,
              allDay: allDay,
              calendarId: calId,
              calendarName: calName,
              location: location,
              description: description
            });
          } catch (evErr) {
            continue;
          }
        }
      }

      events.sort(function(a, b) {
        return a.start - b.start;
      });

      return respond_({ ok: true, events: events }, cb);
    }

    return respond_({
      ok: false,
      error: 'unknown_action',
      message: '未対応のアクションです: ' + action
    }, cb);
  } catch (err) {
    return respond_({
      ok: false,
      error: 'internal',
      message: String(err)
    }, cb);
  }
}

function safeListCalendars_() {
  const raw = CalendarApp.getAllCalendars() || [];
  const list = [];
  for (let i = 0; i < raw.length; i++) {
    const cal = raw[i];
    if (!cal) continue;
    let id = '';
    let name = '';
    let primary = false;
    let color = '';
    try { id = cal.getId ? String(cal.getId() || '') : ''; } catch (err) { id = ''; }
    try { name = cal.getName ? String(cal.getName() || '') : ''; } catch (err) { name = ''; }
    try { primary = cal.isMyPrimaryCalendar ? !!cal.isMyPrimaryCalendar() : false; } catch (err) { primary = false; }
    try { color = cal.getColor ? String(cal.getColor() || '') : ''; } catch (err) { color = ''; }
    if (!id && !name) continue;
    list.push({
      id: id || ('cal_' + i),
      name: name || id || ('カレンダー ' + (i + 1)),
      primary: primary,
      color: color
    });
  }
  return list;
}

function resolveRange_(params) {
  const fromParam = params.from != null && params.from !== '' ? Number(params.from) : NaN;
  const toParam = params.to != null && params.to !== '' ? Number(params.to) : NaN;
  if (isFinite(fromParam) && isFinite(toParam) && toParam > fromParam) {
    return { fromMs: fromParam, toMs: toParam };
  }

  const dateStr = String(params.date || '').trim();
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const start = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0).getTime();
    return { fromMs: start, toMs: start + 86400000 };
  }

  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  return { fromMs: start, toMs: start + 86400000 };
}

function respond_(obj, callback) {
  const json = JSON.stringify(obj);
  if (callback && /^[A-Za-z0-9_$.]+$/.test(String(callback))) {
    return ContentService
      .createTextOutput(String(callback) + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}
