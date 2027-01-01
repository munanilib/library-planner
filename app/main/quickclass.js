// 갑자기 생긴 수업: 메모나 캐릭터 창에 "3교시 수업", "내일 2교시 수업 3-2", "12/18 5교시 1학년 1반 수업"처럼 쓰면
// 날짜·교시·학급을 읽어서 그날만 바뀌는 시간표(변동 시간표)로 넣을 수 있게 해요. Electron 없이 테스트할 수 있게 순수 함수만 둬요.
const { classKeys } = require('./extensions');
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = s => new Date(s + 'T12:00:00');
const addDays = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return ymd(d); };
const DOW = '일월화수목금토';
const validDate = (y, m, d) => { const x = new Date(y, m - 1, d, 12); return x.getMonth() === m - 1 && x.getDate() === d; };
const md = s => { const d = at(s); return `${d.getMonth() + 1}월 ${d.getDate()}일(${DOW[d.getDay()]})`; };

// 날짜를 찾아서 { date, rest }(찾은 부분은 지운 글)
function takeDate(text, today) {
  let rest = String(text), date = null;
  const cut = (re, fn) => { if (date) return; const m = rest.match(re); if (!m) return; const v = fn(m); if (v) { date = v; rest = rest.replace(m[0], ' '); } };
  const y0 = at(today).getFullYear();
  // 올해 날짜가 이미 한참 지났으면(60일 넘게) 내년으로 봐요(12월에 "1월 5일")
  const fix = (m, d) => { if (!validDate(y0, m, d)) return null; let s = `${y0}-${pad(m)}-${pad(d)}`; if ((at(today) - at(s)) / 864e5 > 60 && validDate(y0 + 1, m, d)) s = `${y0 + 1}-${pad(m)}-${pad(d)}`; return s; };
  cut(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/, m => fix(+m[1], +m[2]));
  // 12/18, 12.18 — 1-1·1/1 같은 학급과 헷갈리지 않게 학급이 될 수 없는 숫자(7월 이상이거나 16일 이상)만 날짜로 봐요
  cut(/(?<![\d])(\d{1,2})\s*[/.]\s*(\d{1,2})(?![\d])/, m => (+m[1] > 6 || +m[2] > 15) ? fix(+m[1], +m[2]) : null);
  cut(/오늘/, () => today);
  cut(/내일/, () => addDays(today, 1));
  cut(/모레/, () => addDays(today, 2));
  cut(/(다음\s*주|담주|다음주)\s*([월화수목금토일])(?:요일)?/, m => { const t = at(today), mon = addDays(today, -((t.getDay() + 6) % 7)); return addDays(mon, 7 + ((DOW.indexOf(m[2]) + 6) % 7)); });
  cut(/(이번\s*주\s*)?([월화수목금])요일/, m => { const t = at(today).getDay(), w = DOW.indexOf(m[2]); let n = w - t; if (n < 0) n += 7; return addDays(today, n); });
  cut(/(?<![\d월/.])(\d{1,2})\s*일(?!\s*[월화수목금토일]요일)/, m => { const t = at(today); if (!validDate(t.getFullYear(), t.getMonth() + 1, +m[1])) return null; let s = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(+m[1])}`; if (s < today) { const n = new Date(t.getFullYear(), t.getMonth() + 1, +m[1], 12); s = ymd(n); } return s; });
  return { date, rest };
}

// 반환: null 또는 { date, periods:['3교시'], group:'1-1', title, label }
function parseExtraClass(text, today) {
  const s = String(text || '').trim(); if (!s || s.length > 120) return null;
  if (!/수업/.test(s) || !/\d\s*교시/.test(s)) return null;
  if (/[?？]|뭐|무슨|언제|몇\s*교시|있어\s*$|있나|있니|알려|취소|빼|없어|없음|없다|안\s*해|휴강|결강/.test(s)) return null;   // 질문이나 '수업 없음'은 아니에요
  const pm = s.match(/(\d{1,2}(?:\s*[,·~\-]\s*\d{1,2})*)\s*교시/); if (!pm) return null;
  const periods = new Set();
  for (const part of pm[1].split(/\s*[,·]\s*/)) {
    const r = part.match(/^(\d{1,2})\s*[~\-]\s*(\d{1,2})$/);
    if (r) { for (let n = +r[1]; n <= +r[2] && n - +r[1] < 8; n++) periods.add(n); } else periods.add(+part);
  }
  const list = [...periods].filter(n => n >= 1 && n <= 10).sort((a, b) => a - b).map(n => `${n}교시`); if (!list.length) return null;
  const { date, rest } = takeDate(s.replace(pm[0], ' '), today);
  const day = date || today;
  // 학급: 문장에서 먼저(1학년 1반·1-1·1/1), 없으면 낱말 하나가 "11"처럼 두 자리일 때
  let keys = classKeys(rest, false);
  if (!keys.length) for (const w of rest.split(/\s+/)) { const k = classKeys(w.replace(/수업$/, ''), true); if (k.length) { keys = k; break; } }
  const group = keys[0] || '';
  // 학급·날짜·교시를 뺀 남은 말(예: "도서관 활용")은 수업 내용으로
  const leftover = rest.replace(/\d{1,2}\s*학년\s*\d{1,2}\s*반|(?<![\d])\d\s*[-/_.·]\s*\d{1,2}(?![\d])\s*반?|(?<![\S])\d\d(?![\S])\s*반?|추가|넣어\s*줘|넣어|해\s*줘|생김|생겼어|생겼음|갑자기|있음|임|요|\./g, ' ').replace(/\s+/g, ' ').trim();
  const subject = leftover.replace(/수업/g, '').trim();
  const title = subject ? `${subject} 수업`.slice(0, 60) : '수업';
  const who = group ? `${group.split('-')[0]}학년 ${group.split('-')[1]}반 ` : '';
  return { date: day, periods: list, group, title, label: `${md(day)} ${list.join('·')} ${who}${title}`.replace(/\s+/g, ' ').trim() };
}
module.exports = { parseExtraClass, takeDate };
