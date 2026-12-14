/**
 * TCCM Google カレンダー連携用 Google Apps Script (GAS) 中継スクリプト
 *
 * セットアップ手順:
 * 1. https://script.google.com/ で新しいプロジェクトを作成し、このコードを貼り付けます。
 * 2. 下の SECRET_TOKEN に任意の合言葉を設定します（またはスクリプトプロパティ TCCM_TOKEN に設定）。
 * 3. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」を選択し、
 *    ・次のユーザーとして実行: 自分
 *    ・アクセスできるユーザー: 全員
 *    でデプロイし、発行されたウェブアプリ URL を TCCM の「設定」に貼り付けます。
 */

const SECRET_TOKEN = '';

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const cb = params.callback || '';

  try {
    const expected = SECRET_TOKEN || PropertiesService.getScriptProperties().getProperty('TCCM_TOKEN') || '';
    if (expected && String(params.token || '') !== String(expected)) {
      return respond_({
        ok: false,
        error: 'unauthorized',
        message: 'トークンが一致しません'
      }, cb);
    }

    const action = String(params.action || 'events').trim();

    if (action === 'calendars') {
      const calendars = CalendarApp.getAllCalendars().map(function(cal) {
        return {
          id: cal.getId(),
          name: cal.getName(),
          primary: !!cal.isMyPrimaryCalendar(),
          color: cal.getColor ? cal.getColor() : ''
        };
      });
      return respond_({ ok: true, calendars: calendars }, cb);
    }

    if (action === 'events') {
      const range = resolveRange_(params);
      let cals = CalendarApp.getAllCalendars();

      if (params.calIds) {
        const allow = String(params.calIds)
          .split(',')
          .map(function(s) { return s.trim(); })
          .filter(Boolean);
        if (allow.length) {
          cals = cals.filter(function(cal) {
            return allow.indexOf(cal.getId()) !== -1;
          });
        }
      }

      const fromDate = new Date(range.fromMs);
      const toDate = new Date(range.toMs);
      const events = [];

      for (let i = 0; i < cals.length; i++) {
        const cal = cals[i];
        const calId = cal.getId();
        const calName = cal.getName();
        const evs = cal.getEvents(fromDate, toDate);

        for (let j = 0; j < evs.length; j++) {
          const ev = evs[j];
          if (ev.getMyStatus && ev.getMyStatus() === CalendarApp.GuestStatus.NO) {
            continue;
          }
          const startMs = ev.getStartTime().getTime();
          const endMs = ev.getEndTime().getTime();
          events.push({
            uid: calId + '::' + ev.getId() + '::' + startMs,
            title: ev.getTitle() || '(無題)',
            start: startMs,
            end: endMs,
            allDay: !!ev.isAllDayEvent(),
            calendarId: calId,
            calendarName: calName,
            location: ev.getLocation() || '',
            description: (ev.getDescription() || '').slice(0, 200)
          });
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
