// 연수: 연수 탭(records 표, module='training')에 넣은 연수를 한 달 전부터 매일 캐릭터 창 브리핑으로 알려 줘요.
// Electron 없이 테스트할 수 있게 순수 함수만 둬요.
const DAY = 86400000;
const ymd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : '';
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T12:00:00') - Date.parse(from + 'T12:00:00')) / DAY);
const dLabel = n => n === 0 ? 'D-day(오늘)' : `D-${n}`;
const md = s => { const d = new Date(s + 'T12:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})`; };
const parse = r => { try { const v = JSON.parse(r.details || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

// rows: records 줄들, today: 'YYYY-MM-DD' → 오늘부터 30일 안의 연수(필수 먼저, 가까운 순)
function upcoming(rows, today, within = 30) {
  return (rows || []).map(r => {
    const date = ymd(r.record_date); if (!date) return null;
    const left = daysBetween(today, date); if (left < 0 || left > within) return null;
    const d = parse(r), applyBy = ymd(d.applyBy);
    if (d.done === '이수') return null;                         // 미리 들은(이수한) 연수는 안 알려요
    return { id: r.id, title: String(r.title || '연수'), date, left, required: d.level === '필수', time: d.startTime || '', place: d.place || '', applyBy, applyLeft: applyBy ? daysBetween(today, applyBy) : null };
  }).filter(Boolean).sort((a, b) => a.left - b.left || (b.required - a.required) || a.title.localeCompare(b.title));
}
function lineOf(t) {
  const bits = [`${t.required ? '🔴 [필수]' : '🔵 [일반]'} ${t.title}`, `${dLabel(t.left)} · ${md(t.date)}${t.time ? ' ' + t.time : ''}${t.place ? ' · ' + t.place : ''}`];
  if (t.applyBy && t.applyLeft >= 0) bits.push(`신청 마감 ${md(t.applyBy)}${t.applyLeft === 0 ? ' (오늘 마감!)' : ` (D-${t.applyLeft})`}`);
  return bits.join(' — ');
}
// 하루 한 번 보여 줄 브리핑. 알릴 연수가 없으면 null
function trainingBrief(rows, today) {
  const list = upcoming(rows, today); if (!list.length) return null;
  const req = list.filter(t => t.required).length;
  const lines = list.slice(0, 10).map(lineOf);
  if (list.length > 10) lines.push(`연수 ${list.length - 10}개가 더 있어요. 연수 탭에서 확인해 주세요.`);
  const head = req ? `필수 연수 ${req}개를 포함해 ${list.length}개` : `연수 ${list.length}개`;
  return { key: `training:${today}`, sig: 'training:' + list.map(t => t.id + (t.left === 0 ? '!' : '')).join(','), title: `${list[0].left === 0 ? '오늘 연수가 있어요' : '다가오는 연수'} · ${head}`, lines, kind: 'notice' };
}

/* ---------- 이수 기록: 올해 이수 시간 합계와 필수 연수 ---------- */
function yearSummary(rows, year, today) {
  const list = (rows || []).map(r => ({ r, d: parse(r), date: ymd(r.record_date) })).filter(x => x.date && x.date.startsWith(String(year)));
  const done = list.filter(x => x.d.done === '이수');
  const hours = Math.round(done.reduce((n, x) => n + (Number(x.d.hours) || 0), 0) * 10) / 10;
  const req = list.filter(x => x.d.level === '필수');
  const reqDone = req.filter(x => x.d.done === '이수');
  const missed = req.filter(x => x.d.done !== '이수' && x.date < today).map(x => ({ id: x.r.id, title: String(x.r.title || ''), date: x.date }));
  const ahead = req.filter(x => x.d.done !== '이수' && x.date >= today).map(x => ({ id: x.r.id, title: String(x.r.title || ''), date: x.date }));
  return { year: Number(year), hours, doneCount: done.length, total: list.length, required: { total: req.length, done: reqDone.length, missed, ahead } };
}
function summaryLine(s) {
  const bits = [`${s.year}년 이수 ${s.doneCount}개 · ${s.hours}시간`];
  if (s.required.total) bits.push(s.required.done === s.required.total ? `필수 연수 ${s.required.total}개 모두 이수 ✅` : `필수 연수 ${s.required.done}/${s.required.total}개 이수`);
  return bits.join(' · ');
}

/* ---------- 공문·제출 마감: 며칠 전부터(기본 7일) 매일 알려요. 처리 완료면 안 알려요 ---------- */
function deadlines(rows, today) {
  return (rows || []).map(r => {
    const date = ymd(r.record_date); if (!date) return null;
    const d = parse(r); if (d.done === '완료') return null;
    const from = Math.max(0, Math.min(60, Number.isFinite(Number(d.notifyFrom)) && d.notifyFrom !== '' && d.notifyFrom != null ? Number(d.notifyFrom) : 7));
    const left = daysBetween(today, date);
    if (left > from || left < -7) return null;                  // 마감이 지나도 처리 안 했으면 7일 동안은 알려요
    return { id: r.id, title: String(r.title || '마감'), date, left, kind: d.kind || '', note: String(d.note || r.content || '').slice(0, 80) };
  }).filter(Boolean).sort((a, b) => a.left - b.left || a.title.localeCompare(b.title));
}
function deadlineLine(t) {
  const when = t.left === 0 ? 'D-day(오늘 마감!)' : t.left < 0 ? `${-t.left}일 지남` : `D-${t.left}`;
  return `${t.left <= 0 ? '🔴' : t.left <= 2 ? '🟠' : '📄'} ${t.kind ? `[${t.kind}] ` : ''}${t.title} — ${when} · ${md(t.date)}${t.note ? ' — ' + t.note : ''}`;
}
function deadlineBrief(rows, today) {
  const list = deadlines(rows, today); if (!list.length) return null;
  const todayN = list.filter(t => t.left === 0).length, late = list.filter(t => t.left < 0).length;
  const lines = list.slice(0, 10).map(deadlineLine);
  if (list.length > 10) lines.push(`마감 ${list.length - 10}개가 더 있어요. 연수 탭의 공문·제출 마감에서 확인해 주세요.`);
  lines.push('처리했으면 마감 달력에서 "처리"를 완료로 바꾸면 더는 안 알려요.');
  const title = todayN ? `오늘 마감 ${todayN}개${late ? ` · 지난 마감 ${late}개` : ''}` : late ? `지난 마감 ${late}개 · 다가오는 마감 ${list.length - late}개` : `다가오는 마감 ${list.length}개`;
  return { key: `deadline:${today}`, sig: 'deadline:' + list.map(t => t.id + (t.left === 0 ? '!' : t.left < 0 ? 'x' : '')).join(','), title: `📄 ${title}`, lines, kind: 'notice' };
}
module.exports = { upcoming, trainingBrief, lineOf, yearSummary, summaryLine, deadlines, deadlineBrief, deadlineLine, md };
