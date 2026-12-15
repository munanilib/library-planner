'use strict';
// 구글 캘린더 '비공개 주소(iCal)'를 읽는 최소 구현: VEVENT의 제목·장소·시작/끝·반복(RRULE)·제외(EXDATE)·취소를 처리하고,
// 기간(from~to) 안의 날짜별 일정으로 펼쳐서 돌려줍니다. 읽기 전용이고 네트워크는 쓰지 않습니다.

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DAY = 86400000;
const WEEKDAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function normalizeIcsUrl(raw) {
  const text = String(raw || '').trim().replace(/^webcal:\/\//i, 'https://');
  let url;
  try { url = new URL(text); } catch { throw new Error('주소 형식을 확인하세요. 구글 캘린더의 "비공개 주소(iCal 형식)"를 그대로 붙여넣어 주세요.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'calendar.google.com' || !url.pathname.startsWith('/calendar/ical/') || !url.pathname.endsWith('.ics')) {
    throw new Error('구글 캘린더 주소가 아니에요. "…/basic.ics"로 끝나는 비공개 주소(iCal 형식)를 붙여넣어 주세요.');
  }
  return url.toString();
}

const unfold = text => String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
const cleanText = value => String(value || '').replace(/\\[nN]/g, ' ').replace(/\\([,;\\])/g, '$1').trim();

function splitProp(line) {
  let quoted = false, at = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ':' && !quoted) { at = i; break; }
  }
  if (at < 0) return null;
  const parts = line.slice(0, at).split(';'), name = parts.shift().toUpperCase(), params = {};
  for (const part of parts) { const eq = part.indexOf('='); if (eq > 0) params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, ''); }
  return { name, params, value: line.slice(at + 1) };
}

function tzOffsetMs(tz, ts) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(new Date(ts)).map(p => [p.type, p.value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - ts;
}
function zoned(y, mo, d, h, mi, s, tz) {
  try {
    const wall = Date.UTC(y, mo - 1, d, h, mi, s);
    let guess = wall;
    for (let i = 0; i < 2; i++) guess = wall - tzOffsetMs(tz, guess);
    return new Date(guess);
  } catch { return new Date(y, mo - 1, d, h, mi, s); }
}

function parseDt(value, params = {}) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value || '').trim());
  if (!m) return null;
  const [, Y, Mo, D, H, Mi, S, Z] = m;
  if (H === undefined) return { allDay: true, date: new Date(+Y, +Mo - 1, +D, 0, 0, 0) };
  let date;
  if (Z) date = new Date(Date.UTC(+Y, +Mo - 1, +D, +H, +Mi, +(S || 0)));
  else if (params.TZID) date = zoned(+Y, +Mo, +D, +H, +Mi, +(S || 0), params.TZID);
  else date = new Date(+Y, +Mo - 1, +D, +H, +Mi, +(S || 0));
  return { allDay: false, date };
}

function parseRrule(value) {
  const rule = {};
  for (const part of String(value || '').split(';')) { const eq = part.indexOf('='); if (eq > 0) rule[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1); }
  return rule;
}

function parseEvents(icsText) {
  const events = [];
  let cur = null, alarm = 0;
  for (const line of unfold(icsText).split('\n')) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; alarm = 0; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    if (line === 'BEGIN:VALARM') { alarm++; continue; }
    if (line === 'END:VALARM') { alarm = Math.max(0, alarm - 1); continue; }
    if (alarm) continue;
    const prop = splitProp(line);
    if (!prop) continue;
    switch (prop.name) {
      case 'UID': cur.uid = prop.value; break;
      case 'SUMMARY': cur.title = cleanText(prop.value); break;
      case 'LOCATION': cur.location = cleanText(prop.value); break;
      case 'STATUS': cur.status = prop.value.trim().toUpperCase(); break;
      case 'DTSTART': cur.dtstart = parseDt(prop.value, prop.params); break;
      case 'DTEND': cur.dtend = parseDt(prop.value, prop.params); break;
      case 'RRULE': cur.rrule = parseRrule(prop.value); break;
      case 'RECURRENCE-ID': cur.recurrenceId = parseDt(prop.value, prop.params); break;
      case 'EXDATE': for (const v of prop.value.split(',')) { const d = parseDt(v, prop.params); if (d) cur.exdates.push(d); } break;
      default: break;
    }
  }
  return events;
}

// 반복 일정의 시작 시각 목록(from~to 안). COUNT는 시작일부터 센다.
function occurrences(event, from, to) {
  const rule = event.rrule, start = event.dtstart.date;
  const interval = Math.max(1, Number(rule.INTERVAL) || 1), count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  let until = null;
  if (rule.UNTIL) { const u = parseDt(rule.UNTIL, {}); if (u) until = new Date(u.date.getTime() + (u.allDay ? DAY - 1 : 0)); }
  const at = (y, m, d) => new Date(y, m, d, start.getHours(), start.getMinutes(), start.getSeconds());
  const byDays = String(rule.BYDAY || '').split(',').filter(Boolean).map(x => { const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(x.trim()); return m ? { n: m[1] ? Number(m[1]) : 0, wd: WEEKDAYS[m[2]] } : null; }).filter(x => x && x.wd !== undefined);
  const out = [];
  let produced = 0;
  const accept = candidate => {
    if (candidate < start) return true;
    if (until && candidate > until) return false;
    if (produced >= count) return false;
    produced++;
    if (candidate >= from && candidate <= to) out.push(candidate);
    return candidate <= to;
  };
  let guard = 0;
  if (rule.FREQ === 'DAILY') {
    for (let k = 0; guard++ < 4000; k += interval) { if (!accept(at(start.getFullYear(), start.getMonth(), start.getDate() + k))) break; }
  } else if (rule.FREQ === 'WEEKLY') {
    const days = (byDays.length ? byDays.map(x => x.wd) : [start.getDay()]).sort((a, b) => a - b);
    for (let k = 0, go = true; go && guard++ < 1500; k += interval) {
      for (const wd of days) {
        const c = at(start.getFullYear(), start.getMonth(), start.getDate() - start.getDay() + k * 7 + wd);
        if (c < start) continue;
        if (!accept(c)) { go = false; break; }
      }
    }
  } else if (rule.FREQ === 'MONTHLY') {
    for (let k = 0; guard++ < 600; k += interval) {
      const y = start.getFullYear(), m = start.getMonth() + k, first = new Date(y, m, 1), len = new Date(y, m + 1, 0).getDate();
      let day = null;
      if (byDays.length && byDays[0].n) {
        const { n, wd } = byDays[0];
        if (n > 0) day = 1 + ((wd - first.getDay() + 7) % 7) + (n - 1) * 7;
        else { const last = new Date(y, m + 1, 0); day = len - ((last.getDay() - wd + 7) % 7) + (n + 1) * 7; }
        if (day < 1 || day > len) continue;
      } else {
        day = rule.BYMONTHDAY ? Number(rule.BYMONTHDAY.split(',')[0]) : start.getDate();
        if (day < 0) day = len + day + 1;
        if (day < 1 || day > len) continue;
      }
      if (!accept(at(y, m, day))) break;
    }
  } else if (rule.FREQ === 'YEARLY') {
    for (let k = 0; guard++ < 200; k += interval) { if (!accept(at(start.getFullYear() + k, start.getMonth(), start.getDate()))) break; }
  } else if (start >= from && start <= to) out.push(start);
  return out;
}

function expand(icsText, fromStr, toStr, { max = 5000 } = {}) {
  const from = new Date(`${fromStr}T00:00:00`), to = new Date(`${toStr}T23:59:59`);
  const events = parseEvents(icsText);
  const overridden = new Set(events.filter(e => e.recurrenceId).map(e => `${e.uid}|${ymd(e.recurrenceId.date)}`));
  const out = [];
  const add = (event, date, allDay, startTime, endTime) => {
    if (out.length >= max) return;
    out.push({ uid: event.uid || '', title: event.title || '(제목 없음)', date, allDay, start_time: startTime, end_time: endTime, location: event.location || '' });
  };
  for (const event of events) {
    if (event.status === 'CANCELLED' || !event.dtstart) continue;
    const allDay = event.dtstart.allDay;
    const durationMs = event.dtend ? event.dtend.date - event.dtstart.date : (allDay ? DAY : 0);
    const days = allDay ? Math.min(60, Math.max(1, Math.round(durationMs / DAY))) : 1;
    const repeating = event.rrule && !event.recurrenceId;
    const starts = repeating ? occurrences(event, from, to) : [event.dtstart.date];
    const skip = new Set((event.exdates || []).map(d => ymd(d.date)));
    for (const start of starts) {
      if (repeating && (skip.has(ymd(start)) || overridden.has(`${event.uid}|${ymd(start)}`))) continue;
      if (allDay) {
        for (let i = 0; i < days; i++) {
          const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          if (day >= from && day <= to) add(event, ymd(day), true, '', '');
        }
      } else if (start >= from && start <= to) {
        const end = durationMs > 0 ? new Date(start.getTime() + durationMs) : null;
        add(event, ymd(start), false, hm(start), end && ymd(end) === ymd(start) ? hm(end) : '');
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.start_time || '').localeCompare(b.start_time || ''));
}

function calendarName(icsText) {
  const m = /^X-WR-CALNAME:(.*)$/m.exec(unfold(icsText));
  return m ? cleanText(m[1]) : '';
}

// 새로 생긴 일정: 전에 없던 uid만(반복 일정이 기간 안으로 들어오거나 날짜만 바뀐 건 빼요), 오늘 이후 것만, 날짜순
function newEvents(before, after, today) {
  const seen = new Set((before || []).map(e => e.uid || e.title + '|' + e.date));
  const out = new Map();
  for (const e of after || []) { const k = e.uid || e.title + '|' + e.date; if (!seen.has(k) && e.date >= today && !out.has(k)) out.set(k, e); }
  return [...out.values()].sort((a, b) => (a.date + (a.start_time || '')).localeCompare(b.date + (b.start_time || '')));
}

module.exports = { normalizeIcsUrl, parseEvents, expand, calendarName, newEvents };
