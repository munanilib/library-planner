// 오늘 시간표 계산 (위젯·아이콘 모드와 테스트에서 같이 써요). Electron 없이 돌아가는 순수 함수만 둬요.
const WEEKDAYS = '일월화수목금토';
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const details = r => { try { return JSON.parse(r?.details || '{}') || {}; } catch { return {}; } };
const monday = date => { const x = new Date(`${date}T12:00:00`); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

// 격주 수업: 렌더러(app.js)의 rotationType과 같은 규칙이에요.
function rotationType(rotationRows, date, today) {
  const anchor = rotationRows?.[0]?.record_date || ymd(monday(today));
  const weeks = Math.round((monday(date) - monday(anchor)) / (7 * 864e5));
  return ((weeks % 2) + 2) % 2 === 0 ? '1주' : '2주';
}
const rotationShows = (week, type) => !week || week === '매주' || week === type;

// 변동 시간표 한 줄: { period: '3교시' | '*', action: 'cancel' | 'replace', classes: [{group,title}], note }
function changeOf(row) {
  const d = details(row);
  const action = d.action === 'replace' ? 'replace' : 'cancel';
  const classes = Array.isArray(d.classes) ? d.classes.filter(c => c && (c.group || c.title)).map(c => ({ group: String(c.group || ''), title: String(c.title || '') })) : [];
  return { id: row.id, date: row.record_date, period: String(d.period || ''), action, classes, note: String(d.note || row.content || ''), pair: d.pair || '' };
}

// periods: [{label,startTime,endTime}], classRows: 수업 시간표 기록, changeRows: 그날의 변동 기록
function dayClasses({ periods = [], classRows = [], rotationRows = [], changeRows = [], date, today = date }) {
  const wd = WEEKDAYS[new Date(`${date}T12:00:00`).getDay()];
  const type = rotationType(rotationRows, date, today);
  const changes = changeRows.filter(r => r.record_date === date).map(changeOf);
  const whole = changes.find(c => c.period === '*');
  return periods.map(p => {
    let classes = classRows.map(r => ({ r, v: details(r) }))
      .filter(({ v }) => v.weekday === wd && v.period === p.label && rotationShows(v.week, type))
      .map(({ r, v }) => ({ group: String(v.group || ''), title: String(r.title || '') }));
    let change = changes.find(c => c.period === p.label) || null;
    if (!change && whole) change = whole;
    if (change) classes = change.action === 'replace' ? change.classes : [];
    return { label: p.label, startTime: p.startTime, endTime: p.endTime, classes, changed: !!change, note: change?.note || '' };
  });
}

// 지금 몇 교시인지, 다음 수업은 무엇인지
function nowAndNext(rows, hm) {
  const now = rows.find(r => r.startTime && r.endTime && hm >= r.startTime && hm < r.endTime) || null;
  const next = rows.find(r => r.startTime && r.startTime > hm && r.classes.length) || null;
  return { now, next };
}

module.exports = { WEEKDAYS, ymd, rotationType, rotationShows, changeOf, dayClasses, nowAndNext };
