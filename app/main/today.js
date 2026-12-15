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
    const shown = classRows.map(r => ({ r, v: details(r) }))
      .filter(({ v }) => v.weekday === wd && v.period === p.label && rotationShows(v.week, type));
    let classes = shown.map(({ r, v }) => ({ id: r.id, group: String(v.group || ''), title: String(r.title || ''), week: String(v.week || '') }));
    let change = changes.find(c => c.period === p.label) || null;
    if (!change && whole) change = whole;
    if (change) classes = change.action === 'replace' ? change.classes : [];
    // 한 칸에 수업이 둘 이상 보이면 격주 주차가 겹치게 저장된 거예요(예: 둘 다 '이번 주부터'). 이번 주 수업을 고르게 알려요.
    const clash = !change && classes.length > 1 ? classes.map(c => ({ id: c.id, label: classLabel(c) })) : null;
    return { label: p.label, startTime: p.startTime, endTime: p.endTime, classes, changed: !!change, note: change?.note || '', clash };
  });
}

// 수업 이름: 학급(색 칩)과 제목이 같으면 한 번만 써요. (예: 학급 '2-4', 제목 '2-4' → '2-4')
const sameText = (a, b) => String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, '');
function classLabel(c) {
  const g = String(c?.group || '').trim(), t = String(c?.title || '').trim();
  if (!g) return t || '수업';
  return !t || sameText(g, t) ? g : `${g} ${t}`;
}
// 칩 옆에 따로 적을 제목: 학급과 같으면 빈 글자
const extraTitle = c => (c?.title && !sameText(c.group, c.title) ? String(c.title) : '');

// 겹친 칸에서 '이번 주 수업'을 고르면: 고른 수업은 이번 주 차례, 같은 칸의 나머지는 다른 주 차례로 바꿀 목록을 돌려줘요.
// rows: 같은 요일·교시의 시간표 기록들, pickedId: 이번 주 수업, type: 이번 주 차례('1주'|'2주')
function pickWeekPlan(rows, pickedId, type) {
  const other = type === '1주' ? '2주' : '1주';
  const picked = rows.find(r => Number(r.id) === Number(pickedId)); if (!picked) return [];
  const pv = details(picked);
  return rows.filter(r => { const v = details(r); return v.weekday === pv.weekday && v.period === pv.period; })
    .map(r => ({ id: r.id, week: Number(r.id) === Number(pickedId) ? type : other }))
    .filter(u => details(rows.find(r => r.id === u.id)).week !== u.week);
}

// 지금 몇 교시인지, 다음 수업은 무엇인지
function nowAndNext(rows, hm) {
  const now = rows.find(r => r.startTime && r.endTime && hm >= r.startTime && hm < r.endTime) || null;
  const next = rows.find(r => r.startTime && r.startTime > hm && r.classes.length) || null;
  return { now, next };
}

module.exports = { WEEKDAYS, ymd, rotationType, rotationShows, changeOf, dayClasses, nowAndNext, classLabel, extraTitle, pickWeekPlan };
