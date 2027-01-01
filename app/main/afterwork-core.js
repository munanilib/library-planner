// 퇴근·야근 이벤트: 설정 정리, 요일별 시각·휴무일, 단계 계산(전자 의존 없음 → 테스트 가능)
// 단계: hidden → wait(60분 전) → prepare(10분 전) → excited(5분 전) → final(10초 전) → ready(정시)
//       → impatient(1분) → pout(3분) → overtime(5분, 원래 퇴근 시각 기준) / 버튼 → relief(화 풀기) → celebrate → exit
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_DEFAULT = d => ({ on: d >= 1 && d <= 5, start: '08:30', end: '16:40' });
const DEFAULTS = {
  enabled: true, days: [0, 1, 2, 3, 4, 5, 6].map(DAY_DEFAULT), skipHolidays: true, offDates: [],
  participants: ['chateo'], random: false,
  timer: { scale: 1, opacity: 0.96, x: null, y: null },
  sound: true, speech: true, effects: true, effectLevel: 'normal', celebrateSec: 12, after: 'hide', overtime: true, done: '', hidden: null
};
const MAX_PARTICIPANTS = 2;   // 타이머가 작아서 한두 명만
const OVERTIME_CAP = 3 * 3600e3;   // 3시간 넘게 지난 이벤트는 접어요(PC를 켜 두고 퇴근한 경우)

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
function clean(raw, ids = []) {
  const v = raw && typeof raw === 'object' ? raw : {}, t = v.timer && typeof v.timer === 'object' ? v.timer : {};
  const days = [0, 1, 2, 3, 4, 5, 6].map(d => { const x = Array.isArray(v.days) && v.days[d] && typeof v.days[d] === 'object' ? v.days[d] : {}, def = DAY_DEFAULT(d); return { on: typeof x.on === 'boolean' ? x.on : def.on, start: HM.test(x.start) ? x.start : def.start, end: HM.test(x.end) ? x.end : def.end }; });
  const known = new Set(ids);
  const participants = Array.isArray(v.participants) ? [...new Set(v.participants.filter(x => typeof x === 'string' && (!ids.length || known.has(x))))].slice(0, MAX_PARTICIPANTS) : DEFAULTS.participants.slice();
  return {
    enabled: v.enabled !== false, days, skipHolidays: v.skipHolidays !== false,
    offDates: Array.isArray(v.offDates) ? [...new Set(v.offDates.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)))].sort().slice(-200) : [],
    participants, random: v.random === true,
    timer: { scale: num(t.scale, 0.7, 1.6, 1), opacity: num(t.opacity, 0.4, 1, 0.96), x: Number.isFinite(t.x) ? Math.round(t.x) : null, y: Number.isFinite(t.y) ? Math.round(t.y) : null },
    sound: v.sound !== false, speech: v.speech !== false, effects: v.effects !== false, effectLevel: v.effectLevel === 'low' ? 'low' : 'normal',
    celebrateSec: Math.round(num(v.celebrateSec, 5, 30, 12)), after: v.after === 'return' ? 'return' : 'hide', overtime: v.overtime !== false,
    done: typeof v.done === 'string' ? v.done.slice(0, 40) : '',
    hidden: v.hidden && Number.isFinite(v.hidden.until) && Array.isArray(v.hidden.ids) ? { until: v.hidden.until, ids: v.hidden.ids.filter(x => typeof x === 'string').slice(0, 20) } : null
  };
}

const pad = n => String(n).padStart(2, '0');
const dateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (d, hm) => { const [h, m] = hm.split(':').map(Number); const x = new Date(d); x.setHours(h, m, 0, 0); return x.getTime(); };
// 학사일정 제목 중 쉬는 날
const HOLIDAY = /휴업|방학|공휴일|대체|휴일|재량|어린이날|설날|추석|현충일|광복절|개천절|한글날|성탄|기독탄신|삼일절|3·1절|신정|석가|부처님|선거일|개교기념/;
const isHolidayTitle = t => HOLIDAY.test(String(t || ''));
function offDay(aw, d, holidays = new Set()) {
  const ds = dateStr(d);
  return !aw.days[d.getDay()].on || aw.offDates.includes(ds) || (aw.skipHolidays && holidays.has(ds));
}
// 오늘 퇴근 시각(쉬는 날이면 null)
function todayTarget(aw, now, holidays) {
  const d = new Date(now);
  if (!aw.enabled || offDay(aw, d, holidays)) return null;
  return { target: at(d, aw.days[d.getDay()].end), eventId: dateStr(d) };
}
// 다음 출근 시각(14일 안에서)
function nextStart(aw, now, holidays) {
  for (let i = 0; i < 15; i++) {
    const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i);
    if (offDay(aw, d, holidays)) continue;
    const s = at(d, aw.days[d.getDay()].start); if (s > now) return s;
  }
  return now + 24 * 3600e3;
}
// 무작위 참여: 날짜마다 1종(하루 동안은 같은 캐릭터)
function participantsFor(aw, eventId, ids) {
  if (!aw.random) return aw.participants.filter(x => ids.includes(x));
  if (!ids.length) return [];
  let h = 0; for (const ch of String(eventId)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [ids[h % ids.length]];
}
// 바탕화면에 없는 캐릭터를 따로 불러오면 화면을 가려요. 고른 캐릭터 중 바탕화면에 있는 것만 올리고, 하나도 없으면 바탕화면 캐릭터 한 명이 올라가요
// mine: 바탕화면 캐릭터 종류들, all: 전체 캐릭터 종류들(바탕화면이 비어 있을 때만 써요)
function pickParticipants(aw, eventId, mine, all) {
  if (!mine.length) return participantsFor(aw, eventId, all);
  const pick = participantsFor(aw, eventId, mine);
  return pick.length ? pick : mine.slice(0, 1);
}

function phaseFor(ms, overtime = true) {
  if (ms > 3600e3) return 'hidden';
  if (ms <= -OVERTIME_CAP) return 'hidden';
  if (ms <= -300e3 && overtime) return 'overtime';
  if (ms <= -180e3) return 'pout';
  if (ms <= -60e3) return 'impatient';
  if (ms <= 0) return 'ready';
  if (ms <= 10e3) return 'final';
  if (ms <= 300e3) return 'excited';
  if (ms <= 600e3) return 'prepare';
  return 'wait';
}
const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(pad).join(':'); };
const BUTTON = ['ready', 'impatient', 'pout', 'overtime'];
const RELIEF_MS = 2600, EXIT_MS = 4500;

// 하루 이벤트 하나: 버튼을 누르면 (화 풀기) → 축하 → 퇴장 → 끝
class LeaveEvent {
  constructor(target, eventId, { celebrateMs = 12000, overtime = true } = {}) { this.target = target; this.eventId = eventId; this.celebrateMs = celebrateMs; this.overtime = overtime; this.clickedAt = null; this.reliefMs = 0; this.finished = false; }
  state(now) {
    const remaining = this.target - now;
    let phase = this.finished ? 'hidden' : phaseFor(remaining, this.overtime), eventMs = 0;
    if (this.clickedAt !== null && !this.finished) {
      const t = now - this.clickedAt; eventMs = Math.max(0, t - this.reliefMs);
      if (t >= this.reliefMs + this.celebrateMs + EXIT_MS) { this.finished = true; phase = 'hidden'; }
      else phase = t < this.reliefMs ? 'relief' : t < this.reliefMs + this.celebrateMs ? 'celebrate' : 'exit';
    }
    return { phase, remaining, eventMs, overtimeMs: Math.max(0, -remaining), button: BUTTON.includes(phase), finished: this.finished, text: remaining >= 0 ? hms(remaining + 999) : '+' + hms(-remaining) };
  }
  click(now) {
    const s = this.state(now); if (!s.button || this.clickedAt !== null) return false;   // 중복 클릭 막기
    this.reliefMs = s.phase === 'pout' || s.phase === 'overtime' ? RELIEF_MS : 0; this.clickedAt = now; return true;
  }
}

module.exports = { DEFAULTS, MAX_PARTICIPANTS, clean, dateStr, isHolidayTitle, offDay, todayTarget, nextStart, participantsFor, pickParticipants, phaseFor, hms, LeaveEvent, RELIEF_MS, EXIT_MS };
