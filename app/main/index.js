const { app, BrowserWindow, ipcMain, shell, safeStorage, Tray, Menu, nativeImage, session, net, powerMonitor, dialog, clipboard, Notification, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { openDatabase } = require('./database');
const { createUpdater } = require('./updater');
const { defaultSetup, normalizeSetup, defaultPeriods } = require('./setup');
const audio = require('./audio');
const { createTts, VOICES: GOOGLE_VOICES } = require('./tts-google');
const { alarmDecision } = require('./alarm-schedule');
const { updateOrigins } = require('./release-notes');
const { encryptBackup, decryptBackup, restoreDatabaseFile } = require('./backup');

// 지정한 브라우저(Chrome/Edge)로 주소를 연다. 못 찾거나 실패하면 false → 호출한 쪽이 기본 브라우저로 연다.
function openInBrowser(kind, url) {
  const { execFile } = require('child_process');
  const run = (cmd, args) => new Promise(resolve => execFile(cmd, args, { windowsHide: true }, err => resolve(!err)));
  if (process.platform === 'darwin') return run('open', ['-a', kind === 'chrome' ? 'Google Chrome' : 'Microsoft Edge', url]);
  if (process.platform === 'win32') {
    const roots = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA']].filter(Boolean);
    const rel = kind === 'chrome' ? ['Google', 'Chrome', 'Application', 'chrome.exe'] : ['Microsoft', 'Edge', 'Application', 'msedge.exe'];
    const exe = roots.map(r => path.join(r, ...rel)).find(f => fs.existsSync(f));
    return exe ? run(exe, [url]) : Promise.resolve(false);
  }
  return run(kind === 'chrome' ? 'google-chrome' : 'microsoft-edge', [url]);
}
const ical = require('./ical');
// 개발·시험용: 실제 기록과 섞이지 않게 다른 데이터 폴더로 실행할 수 있어요 (설치한 앱에는 영향 없음).
if (process.env.PLANNER_USER_DATA) app.setPath('userData', process.env.PLANNER_USER_DATA);
const { createViews } = require('./views');
const todayLib = require('./today');
const trainingLib = require('./training');
const quickClass = require('./quickclass');
const pinLock = require('./pin-lock');
const extDir = require('./extensions');

let win;
let views;
let unlocked = false;          // PIN 잠금이 풀려 있는지 (앱을 켤 때마다 잠긴 상태로 시작)
const lockGate = pinLock.createGate();
let db;
let tray;
let alarmTimer;
let updater;
let lastAudioError = '';

const localDate = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const today = () => localDate(new Date());
// 다음 급식 날: 다음 평일(금요일이면 월요일)
const nextSchoolDay = date => { const d = new Date(date + 'T12:00:00'); do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); return localDate(d); };
const activeSchoolId = () => db.prepare('SELECT id FROM schools WHERE is_active=1 LIMIT 1').pluck().get() || null;
const all = (sql, params = {}) => db.prepare(sql).all(params);
const run = (sql, params = {}) => db.prepare(sql).run(params);
const setting = key => db.prepare('SELECT value FROM settings WHERE key=?').pluck().get(key);
const putSetting = (key, value) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key,String(value)]);
const windowTop = () => {try{const v=JSON.parse(setting('window_top')||'null')||{};return {top:v.top===true,opacity:Math.min(1,Math.max(0.3,Number(v.opacity)||1))}}catch{return {top:false,opacity:1}}};
const applyWindowTop = () => {if(!win||win.isDestroyed())return;const v=windowTop();win.setAlwaysOnTop(v.top,'floating');win.setOpacity(v.opacity)};
const TASK_PRIO = ['없음', '낮음', '보통', '높음'];
function taskFromRecord(r) {
  let d = {}; try { d = JSON.parse(r.details || '{}') || {}; } catch {}
  return { id: r.id, school_id: r.school_id, title: r.title, due_date: r.record_date, priority: Math.max(0, TASK_PRIO.indexOf(d.priority)), completed: d.status === '완료' ? 1 : 0, pinned: 0, notes: r.content || '', time: d.time || '' };
}
const weatherConfig = () => {try{return JSON.parse(setting(`weather_config_${activeSchoolId()}`)||'null')}catch{return null}};
async function weatherData(force=false){
  const config=weatherConfig();if(!config?.enabled)return {config,forecast:null,updatedAt:null};
  const key=`weather_cache_${activeSchoolId()}`;let cache=null;try{cache=JSON.parse(setting(key)||'null')}catch{}
  if(!force&&cache?.forecast&&Date.now()-cache.updatedAt<config.interval*60000)return {config,...cache};
  try{
    const url=new URL('https://api.open-meteo.com/v1/forecast');url.searchParams.set('latitude',config.latitude);url.searchParams.set('longitude',config.longitude);url.searchParams.set('current','temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m');url.searchParams.set('timezone','auto');
    const response=await net.fetch(url.toString(),{signal:AbortSignal.timeout(8000)});if(!response.ok)throw new Error(`날씨 조회 실패 (${response.status})`);
    const payload=await response.json();if(!payload.current)throw new Error('날씨 응답이 비어 있습니다.');
    const forecast={...payload.current};
    try{const au=new URL('https://air-quality-api.open-meteo.com/v1/air-quality');au.searchParams.set('latitude',config.latitude);au.searchParams.set('longitude',config.longitude);au.searchParams.set('current','pm10,pm2_5');au.searchParams.set('timezone','auto');const ar=await net.fetch(au.toString(),{signal:AbortSignal.timeout(8000)});if(ar.ok){const air=(await ar.json()).current;if(air){forecast.pm10=air.pm10;forecast.pm2_5=air.pm2_5}}}catch{}
    cache={forecast,updatedAt:Date.now()};putSetting(key,JSON.stringify(cache));return {config,...cache};
  }catch(error){return {config,forecast:cache?.forecast||null,updatedAt:cache?.updatedAt||null,error:String(error.message||error)}}
}
function bootstrap() {
  const schools = all('SELECT * FROM schools ORDER BY is_active DESC, name');
  let setupProfile;
  try { setupProfile = JSON.parse(setting('setup_profile') || 'null'); } catch { setupProfile = null; }
  if (!setupProfile) setupProfile = defaultSetup(schools);
  return {
    schools, activeSchoolId: activeSchoolId(), today: today(), platform: process.platform,
    setupComplete: setting('setup_complete') === 'true', setupProfile, appearanceMode: setting('appearance_mode') === 'dark' ? 'dark' : 'light',
    academicYear: setupProfile.academicYear
  };
}

function encrypt(value) {
  if (!value) return null;
  if (!safeStorage.isEncryptionAvailable()) throw new Error('운영체제 보안 저장소를 사용할 수 없습니다.');
  return safeStorage.encryptString(String(value));
}
function decrypt(value) {
  if (!value) return '';
  return safeStorage.decryptString(Buffer.from(value));
}

/* ---- 구글 캘린더 (비공개 주소 iCal, 읽기 전용) ---- */
let gcalError = '';
const gcalUrl = () => { try { const v = setting('gcal_url'); return v ? decrypt(Buffer.from(v, 'base64')) : ''; } catch { return ''; } };
const gcalCache = () => { try { return JSON.parse(setting('gcal_cache') || 'null') || { events: [] }; } catch { return { events: [] }; } };
const gcalWindow = () => { const n = new Date(), f = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return [f(new Date(n.getFullYear(), n.getMonth() - 2, 1)), f(new Date(n.getFullYear(), n.getMonth() + 14, 0))]; };
function gcalState() { const c = gcalCache(); return { connected: !!gcalUrl(), name: c.name || '', fetchedAt: c.fetchedAt || '', count: (c.events || []).length, error: gcalError }; }
async function gcalFetch(url) {
  const res = await net.fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(res.status === 404 || res.status === 403 ? '주소가 맞지 않거나 더 이상 쓸 수 없어요. 구글 캘린더에서 비공개 주소를 다시 확인해 주세요.' : `구글 캘린더를 읽지 못했어요 (${res.status})`);
  const text = await res.text();
  if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('구글 캘린더 일정 파일이 아니에요. 주소를 다시 확인해 주세요.');
  const [from, to] = gcalWindow();
  return { fetchedAt: new Date().toISOString(), name: ical.calendarName(text), events: ical.expand(text, from, to) };
}
// 구글 캘린더에 새 일정(수업 예약 등)이 생기면 Windows 알림 + 캐릭터·위젯 말풍선으로 알려요
function gcalNotify(list) {
  if (!list.length) return;
  const md = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}(${'일월화수목금토'[new Date(d + 'T12:00:00').getDay()]})`;
  const line = e => `${md(e.date)}${e.start_time ? ' ' + e.start_time : ''} ${e.title}`;
  const title = list.length === 1 ? '📅 구글 캘린더에 새 일정' : `📅 구글 캘린더에 새 일정 ${list.length}개`;
  const body = list.slice(0, 4).map(line).join('\n') + (list.length > 4 ? `\n외 ${list.length - 4}개` : '');
  try { if (Notification.isSupported()) { const n = new Notification({ title, body }); n.on('click', () => { win?.show(); win?.focus(); }); n.show(); } } catch {}
  views?.notifyAlarm({ title: `새 일정 ${line(list[0])}${list.length > 1 ? ` 외 ${list.length - 1}개` : ''}` });
}
// 배포용 양식(누르면 내 드라이브에 사본 만들기)을 외부 웹앱에 한 번씩만 넣어 줘요. 지우면 다시 넣지 않아요
const SHARED_LINKS = [
  { key: 'reserve', name: '도서관 예약 시스템 양식 (사본 만들기)', icon: '📅', url: 'https://docs.google.com/spreadsheets/d/1NwlROf7K7mHOEa3GotpfRVLGtQJOGdUCx6sESKufLcw/copy' },
  { key: 'wish', name: '희망도서·도서구입 양식 (사본 만들기)', icon: '📚', url: 'https://docs.google.com/spreadsheets/d/1QbBgWvb24ToQakC4AbBqlIPuvR1BPN6M0ogNdwS0AjI/copy' },
];
function seedSharedLinks() {
  try {
    const sid = activeSchoolId(); if (!sid || setting('setup_complete') !== 'true') return;
    const done = new Set(String(setting('shared_links_done') || '').split(',').filter(Boolean));
    for (const l of SHARED_LINKS) {
      if (done.has(l.key)) continue;
      const id = l.url.split('/d/')[1].split('/')[0];
      if (!all('SELECT id FROM web_links WHERE school_id=? AND url LIKE ?', [sid, '%' + id + '%']).length) run('INSERT INTO web_links(school_id,name,url,icon,show_home,sort_order) VALUES(?,?,?,?,0,900)', [sid, l.name, l.url, l.icon]);
      done.add(l.key);
    }
    putSetting('shared_links_done', [...done].join(','));
  } catch {}
}
async function openExternalUrl(raw, browser) { const u=new URL(raw); if(!['http:','https:'].includes(u.protocol)) throw new Error('허용되지 않은 주소입니다.'); const url=u.toString(); if(browser==='chrome'||browser==='edge'){ if(await openInBrowser(browser,url)) return; } return shell.openExternal(url); }

/* ---- 대출증 분실 신고 알림: 내 Apps Script가 돌려주는 '건수'만 확인해요. 학생 이름·바코드는 받지도 저장하지도 않아요 ---- */
// 주소(비밀 열쇠 포함)와 시트 주소는 구글 캘린더 주소처럼 암호화해서 이 PC 설정에만 저장해요
const lostGet = () => { try { const v = setting('lost_alert'); return v ? JSON.parse(decrypt(Buffer.from(v, 'base64'))) : null; } catch { return null; } };
const lostPut = v => putSetting('lost_alert', encrypt(JSON.stringify(v)).toString('base64'));
let lostError = '', lostCheckedAt = '';
const lostState = () => { const c = lostGet(); return { connected: !!c, hasSheet: !!c?.sheet, open: c ? c.open : null, checkedAt: lostCheckedAt, error: lostError }; };
function lostCheckUrl(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch { throw new Error('알림 주소가 올바르지 않아요. Apps Script 배포 주소(https://script.google.com/…/exec?key=…)를 붙여넣어 주세요.'); }
  if (u.protocol !== 'https:' || u.hostname !== 'script.google.com' || !/\/exec$/.test(u.pathname)) throw new Error('알림 주소는 Apps Script 웹 앱 주소(https://script.google.com/…/exec)만 쓸 수 있어요.');
  return u.toString();
}
async function lostFetch(url) {
  let res; try { res = await net.fetch(url, { signal: AbortSignal.timeout(20000) }); } catch { throw new Error('알림 주소에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  if (!res.ok) throw new Error(`알림 주소에 연결하지 못했어요 (${res.status}). 배포할 때 '액세스 권한: 모든 사용자'로 했는지 확인해 주세요.`);
  let j; try { j = JSON.parse(await res.text()); } catch { throw new Error('알림 주소의 답이 맞지 않아요. Apps Script 배포 주소(/exec)인지 확인해 주세요.'); }
  if (j && j.error) throw new Error(j.error === 'key' ? '비밀 열쇠(key)가 맞지 않아요. 주소 끝의 ?key=… 를 확인해 주세요.' : '알림 주소가 시트를 읽지 못했어요. 시트의 탭 이름이 "분실"인지 확인해 주세요.');
  const ok = k => Number.isInteger(j?.[k]) && j[k] >= 0 && j[k] <= 100000;
  if (!ok('total') || !ok('open')) throw new Error('알림 주소의 답이 맞지 않아요. 안내한 Apps Script 코드를 붙여넣었는지 확인해 주세요.');
  return { total: j.total, open: j.open };                                   // 건수 두 개 말고는 아무것도 남기지 않아요
}
function lostNotify(added, open) {
  const title = '🪪 대출증 분실 신고', lines = [`새 분실 신고가 ${added}건 들어왔어요.`, `재발급을 기다리는 신고는 모두 ${open}건이에요.`];
  try { if (Notification.isSupported()) { const n = new Notification({ title, body: lines.join('\n') }); n.on('click', () => { const s = lostGet()?.sheet; if (s) openExternalUrl(s, 'chrome').catch(() => {}); }); n.show(); } } catch {}
  views?.brief({ key: 'lost:' + Date.now(), title, lines, kind: 'notice', log: false, action: lostGet()?.sheet ? { type: 'lostcard', yes: '분실 목록 열기', no: '나중에' } : null });
}
// 처음 연결할 때의 건수를 기준으로, 전체 신고 수(total)가 늘어난 만큼만 알려요(처리해서 줄어든 건 알리지 않아요)
async function lostSync() {
  const c = lostGet(); if (!c) return lostState();
  try { const r = await lostFetch(c.url), added = r.total - c.total; lostPut({ ...c, ...r }); lostError = ''; lostCheckedAt = new Date().toISOString(); if (added > 0) lostNotify(added, r.open); }
  catch (error) { lostError = error.message || '분실 신고를 확인하지 못했어요.'; }
  return lostState();
}
async function gcalSync() {
  const url = gcalUrl();
  if (!url) return gcalState();
  try { const before = gcalCache().events || [], data = await gcalFetch(url); putSetting('gcal_cache', JSON.stringify(data)); gcalError = ''; gcalNotify(ical.newEvents(before, data.events, today())); } catch (error) { gcalError = error.message || '구글 캘린더를 읽지 못했어요.'; }
  return gcalState();
}
const gcalRows = (from, to) => (gcalCache().events || []).filter(e => e.date >= from && e.date <= to).map((e, i) => ({ id: `g${e.uid || i}-${e.date}`, school_id: activeSchoolId(), event_date: e.date, start_time: e.allDay ? '' : (e.start_time || ''), end_time: e.end_time || '', title: e.title, kind: '구글', notes: e.location || '', source: 'google' }));
const withGcal = (rows, from, to) => gcalUrl() ? [...rows, ...gcalRows(from, to)].sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)) || String(a.start_time || '').localeCompare(String(b.start_time || ''))) : rows;
function makeEncryptedBackup(password){
  if(String(password).length<10)throw new Error('백업 암호는 10자 이상이어야 합니다.');
  db.pragma('wal_checkpoint(TRUNCATE)');
  const data=fs.readFileSync(path.join(app.getPath('userData'),'planner.sqlite'));
  return encryptBackup(data,password);
}

/* ---- 교시 시간 (저장한 값이 없으면 학교급 기본값) ---- */
function listPeriods() {
  const sid = activeSchoolId();
  if (!sid) return [];
  const saved = all('SELECT label,start_time startTime,end_time endTime FROM school_periods WHERE school_id=? ORDER BY sort_order,id', [sid]);
  if (saved.length) return saved;
  const current = bootstrap();
  const schoolName = current.schools.find(s => s.id === sid)?.name;
  const level = current.setupProfile.schools.find(s => s.name === schoolName)?.level || 'middle';
  return defaultPeriods(level);
}

/* ---- NEIS: 하루치 급식·학사일정, 학년도 전체 학사일정 ---- */
const neisSchool = () => { const s = db.prepare('SELECT * FROM schools WHERE is_active=1').get(); return s?.office_code && s?.school_code ? s : null; };
async function neisSyncDate(date) {
  const school = neisSchool();
  if (!school) throw new Error('학교 설정에서 NEIS 학교를 먼저 선택하세요.');
  const ymd = date.replaceAll('-','');
  const endpoints = [['meal','mealServiceDietInfo','MLSV_YMD'],['schedule','SchoolSchedule','AA_YMD']];
  const out={};
  for (const [key,hub,dateKey] of endpoints) {
    const url=new URL(`https://open.neis.go.kr/hub/${hub}`);
    url.search=new URLSearchParams({Type:'json',pIndex:'1',pSize:'100',ATPT_OFCDC_SC_CODE:school.office_code,SD_SCHUL_CODE:school.school_code,[dateKey]:ymd});
    const res=await net.fetch(url.toString(),{signal:AbortSignal.timeout(8000)}); if(!res.ok) throw new Error(`NEIS ${key} 조회 실패 (${res.status})`); const payload=await res.json();
    const rows=payload[hub]?.[1]?.row || []; out[key]=rows;
    run('INSERT INTO neis_cache(cache_key,payload,fetched_at) VALUES(?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at', [`${school.id}:${key}:${date}`,JSON.stringify(rows),Date.now()]);
  }
  return out;
}
// 오늘 급식은 앱이 알아서 받아 와요. 6시간이 지났거나 아직 없으면 다시 받아요.
// 인터넷이 안 될 때 화면이 느려지지 않게 최대 3초만 기다리고, 실패하면 10분 뒤에 다시 해요.
// 다음 평일 급식도 같이 받아 둬요(홈의 '내일' 보기, 캐릭터 말풍선).
const neisTried = new Map();
async function ensureNeisDate(school, date) {
  const key = `${school.id}:meal:${date}`;
  const row = db.prepare('SELECT fetched_at FROM neis_cache WHERE cache_key=?').get(key);
  if (row && Date.now() - row.fetched_at < 6 * 3600e3) return;
  let t = neisTried.get(key);
  if (!(t && (t.job || Date.now() - t.at < 10 * 60e3))) {
    t = { at: Date.now(), job: null }; neisTried.set(key, t);
    t.job = neisSyncDate(date).catch(() => {}).finally(() => { t.job = null; });
  }
  if (t.job) await Promise.race([t.job, new Promise(r => setTimeout(r, 3000))]);
}
async function ensureNeisToday(date) {
  const school = neisSchool();
  if (!school || date !== today()) return;
  await Promise.all([ensureNeisDate(school, date), ensureNeisDate(school, nextSchoolDay(date))]);
}
const mealRows = (sid, date) => { const r = db.prepare('SELECT payload FROM neis_cache WHERE cache_key=?').get(`${sid}:meal:${date}`); try { return JSON.parse(r?.payload || '[]'); } catch { return []; } };
const mealBrief = rows => rows.map(x => ({ type: String(x.MMEAL_SC_NM || ''), dishes: String(x.DDISH_NM || '').split(/<br\s*\/?>/i).map(d => d.replace(/\s*\([0-9.,\s]+\)\s*$/, '').trim()).filter(Boolean), cal: String(x.CAL_INFO || '') }));
const { isHolidayTitle } = require('./afterwork-core');
const academicOn = () => setting('neis_academic_on') !== 'false';
const academicKey = () => `neis_academic_${activeSchoolId()}`;
const academicCache = () => { try { return JSON.parse(setting(academicKey()) || 'null'); } catch { return null; } };
function academicRange(date = today()) {
  const [y, m] = date.split('-').map(Number), start = m >= 3 ? y : y - 1;
  return [`${start}-03-01`, `${start + 1}-02-${(start + 1) % 4 === 0 ? 29 : 28}`];
}
let academicError = '';
async function neisAcademic(force = false) {
  const school = neisSchool();
  if (!school) { academicError = ''; return academicState(); }
  const [from, to] = academicRange(), cached = academicCache();
  if (!force && cached?.from === from && Date.now() - (cached.fetchedAt || 0) < 24 * 3600e3) return academicState();
  try {
    const url = new URL('https://open.neis.go.kr/hub/SchoolSchedule');
    url.search = new URLSearchParams({ Type: 'json', pIndex: '1', pSize: '1000', ATPT_OFCDC_SC_CODE: school.office_code, SD_SCHUL_CODE: school.school_code, AA_FROM_YMD: from.replaceAll('-', ''), AA_TO_YMD: to.replaceAll('-', '') });
    const res = await net.fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`NEIS 학사일정 조회 실패 (${res.status})`);
    const payload = await res.json();
    const rows = (payload.SchoolSchedule?.[1]?.row || [])
      .map(r => ({ date: `${String(r.AA_YMD).slice(0, 4)}-${String(r.AA_YMD).slice(4, 6)}-${String(r.AA_YMD).slice(6, 8)}`, title: String(r.EVENT_NM || '').trim() }))
      .filter(r => r.title && !/^토요휴업일$/.test(r.title));
    putSetting(academicKey(), JSON.stringify({ from, to, fetchedAt: Date.now(), rows }));
    academicError = '';
  } catch (error) { academicError = error.message || '학사일정을 받지 못했어요.'; }
  return academicState();
}
function academicState() { const c = academicCache(); return { on: academicOn(), school: !!neisSchool(), count: c?.rows?.length || 0, fetchedAt: c?.fetchedAt || 0, from: c?.from || '', to: c?.to || '', error: academicError }; }
const academicRows = (from, to) => !academicOn() ? [] : (academicCache()?.rows || []).filter(r => r.date >= from && r.date <= to).map((r, i) => ({ id: `n${r.date}-${i}`, school_id: activeSchoolId(), event_date: r.date, start_time: '', end_time: '', title: r.title, kind: '학사', notes: '', source: 'neis' }));
// 수업 > 도서관 예약 기록을 캘린더·오늘 일정에도 보여줘요(보기만, 고치는 건 도서관 예약 화면에서)
const reserveRows = (from, to) => all("SELECT id,title,record_date,details FROM records WHERE school_id=? AND module='classes' AND section='도서관 예약' AND record_date>=? AND record_date<=? ORDER BY record_date,id", [activeSchoolId(), from, to]).map(r => {
  let d = {}; try { d = JSON.parse(r.details || '{}') || {}; } catch {}
  const who = [d.group, d.teacher].filter(Boolean).join(' · ');
  return { id: `r${r.id}`, school_id: activeSchoolId(), event_date: r.record_date, start_time: d.startTime || '', end_time: d.endTime || '', title: `📚 도서관 예약 ${who || r.title || ''}`.trim(), kind: '예약', notes: '', source: 'reserve' };
});
const withNeis = (rows, from, to) => { const extra = [...academicRows(from, to), ...reserveRows(from, to)]; return extra.length ? [...rows, ...extra].sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)) || String(a.start_time || '').localeCompare(String(b.start_time || ''))) : rows; };

/* ---- 위젯·아이콘 모드가 보여줄 오늘 요약 ---- */
const lockConfig = () => pinLock.parseConfig(setting('pin_lock'));
const appLocked = () => { const c = lockConfig(); return !!c && c.scope === 'app' && !unlocked; };
function todayTasks(date) {
  const sid = activeSchoolId();
  return all("SELECT * FROM records WHERE school_id=? AND module='journal' AND section='일일 업무' AND record_date IS NOT NULL AND record_date<>'' AND record_date<=? AND COALESCE(json_extract(details,'$.archived'),0)=0 AND (COALESCE(json_extract(details,'$.status'),'')<>'완료' OR record_date=?)", [sid, date, date])
    .map(taskFromRecord).sort((a, b) => a.completed - b.completed || b.priority - a.priority || String(a.due_date).localeCompare(String(b.due_date)) || a.id - b.id);
}
async function miniSummary() {
  const date = today(), now = new Date(), hm = now.toTimeString().slice(0, 5);
  if (appLocked()) return { locked: true, date, hm };
  await ensureNeisToday(date);
  const sid = activeSchoolId();
  const periods = listPeriods();
  const classes = todayLib.dayClasses({ periods, classRows: all("SELECT * FROM records WHERE school_id=? AND module='classes' AND section='시간표'", [sid]), rotationRows: all("SELECT * FROM records WHERE school_id=? AND module='rotation' AND section='격주' ORDER BY id", [sid]), changeRows: all("SELECT * FROM records WHERE school_id=? AND module='ttchange' AND record_date=?", [sid, date]), date });
  const weekday = now.getDay() >= 1 && now.getDay() <= 5;
  const meal = mealBrief(mealRows(sid, date));
  const nextDate = nextSchoolDay(date), mealNext = { date: nextDate, meal: mealBrief(mealRows(sid, nextDate)) };
  const schedule = withNeis(withGcal(all('SELECT * FROM schedule WHERE school_id=? AND event_date=? ORDER BY start_time,id', [sid, date]), date, date), date, date)
    .map(s => ({ id: s.id, title: s.title, time: s.start_time || '', kind: s.kind || '', source: s.source || '' }));
  const alarms = all('SELECT id,title,alarm_time,repeat_days,fire_date FROM alarms WHERE school_id=? AND enabled=1 ORDER BY alarm_time', [sid])
    .filter(a => a.repeat_days ? a.repeat_days.split(',').includes(String(now.getDay())) : a.fire_date === date).filter(a => a.alarm_time >= hm).slice(0, 5)
    .map(a => ({ id: a.id, title: a.title, time: a.alarm_time }));
  const school = db.prepare('SELECT name FROM schools WHERE id=?').get(sid);
  return {
    locked: false, date, hm, weekday, school: school?.name || '', bookName: bootstrap().setupProfile?.bookName || '교무수첩',
    classes: weekday ? classes : [], ...todayLib.nowAndNext(weekday ? classes : [], hm),
    tasks: todayTasks(date).map(t => ({ id: t.id, title: t.title, done: !!t.completed, due: t.due_date, time: t.time, priority: t.priority })),
    schedule, meal, mealNext, alarms,
    memos: all('SELECT id,body,color FROM memos WHERE school_id=? ORDER BY pinned DESC,updated_at DESC LIMIT 6', [sid]),
    // 가장 가까운 D-day (캐릭터 아침 안내·요약에 써요)
    dday: (() => { const r = db.prepare("SELECT title,record_date FROM records WHERE school_id=? AND module='dday' AND record_date>=? ORDER BY record_date LIMIT 1").get(sid, date); if (!r) return null; const n = Math.round((new Date(r.record_date + 'T12:00:00') - new Date(date + 'T12:00:00')) / 864e5); return { title: r.title, date: r.record_date, label: n === 0 ? 'D-day' : 'D-' + n }; })()
  };
}

/* ---- PIN 잠금 ---- */
// 오늘 일정 브리핑: 컴퓨터를 켜거나(앱 시작) 화면 잠금을 풀거나 절전에서 돌아오면, 아직 확인하지 않았을 때 캐릭터가 확인 버튼이 있는 창으로 알려요.
function todayBrief(d) {
  const md = `${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8, 10))}일`, lines = [];
  if (d.weekday) {
    const cls = d.classes.filter(r => r.classes.length);
    lines.push(cls.length ? `📚 수업 ${cls.length}개: ${cls.map(r => `${r.label} ${r.classes.map(todayLib.classLabel).join('·')}`).join(', ')}` : '📚 오늘은 수업이 없어요.');
    const clash = d.classes.filter(r => r.clash);
    if (clash.length) lines.push(`⚠️ ${clash.map(r => r.label).join(', ')}에 격주 수업이 겹쳐 있어요. 홈이나 위젯 시간표에서 이번 주 수업을 골라 주세요.`);
  }
  for (const s of d.schedule.slice(0, 4)) lines.push(`📅 ${s.time || '종일'} ${String(s.title).replace(/^📚\s*/u, '')}`);
  if (d.schedule.length > 4) lines.push(`📅 일정 ${d.schedule.length - 4}건 더 있어요.`);
  const open = d.tasks.filter(t => !t.done);
  lines.push(open.length ? `✅ 할 일 ${open.length}개: ${open.slice(0, 3).map(t => t.title).join(', ')}${open.length > 3 ? ' 외' : ''}` : '✅ 오늘 할 일이 없어요.');
  const lunch = d.meal.find(m => /중식/.test(m.type)) || d.meal[0];
  if (lunch) lines.push(`🍱 ${lunch.dishes.join(', ')}`);
  if (d.dday) lines.push(`🎯 ${d.dday.title} ${d.dday.label}`);
  return { key: 'today', title: `${md} 오늘 일정`, lines, kind: 'notice' };
}
let todayBriefBusy = false;
async function maybeTodayBrief() {
  if (todayBriefBusy || !views || setting('setup_complete') !== 'true') return;
  if (views.prefs().pin?.bubbles?.morning === false) return;     // 설정 > 캐릭터 안내에서 '아침 안내'를 끄면 안 띄워요
  if (views.briefLog.seen('today')) return;
  todayBriefBusy = true;
  try { const d = await miniSummary(); if (d && !d.locked && !d.error) views.brief(todayBrief(d)); } catch {} finally { todayBriefBusy = false; }
}
// 연수: 한 달 전부터 하루 한 번, 확인 버튼이 있는 캐릭터 창으로 알려 줘요(확인하면 그날은 다시 안 떠요)
async function maybeTrainingBrief() {
  try {
    if (!views || setting('setup_complete') !== 'true' || (lockConfig() && !unlocked)) return;
    if (views.prefs().pin?.bubbles?.training === false) return;
    const day = today(), b = trainingLib.trainingBrief(trainingRows(), day);
    if (b && !views.briefLog.seen(b.key)) views.brief(b);
  } catch {}
}
async function maybeDeadlineBrief() {
  try {
    if (!views || setting('setup_complete') !== 'true' || (lockConfig() && !unlocked)) return;
    if (views.prefs().pin?.bubbles?.deadline === false) return;
    const b = trainingLib.deadlineBrief(all("SELECT id,title,record_date,content,details FROM records WHERE school_id=? AND module='training' AND section='공문·제출 마감'", [activeSchoolId()]), today());
    if (b && !views.briefLog.seen(b.key)) views.brief(b);
  } catch {}
}
const maybeBriefs = () => { maybeTodayBrief(); setTimeout(maybeTrainingBrief, 1500); setTimeout(maybeDeadlineBrief, 2500); };
const trainingRows = () => all("SELECT id,title,record_date,content,details FROM records WHERE school_id=? AND module='training' AND section='연수'", [activeSchoolId()]);

/* ---- 갑자기 생긴 수업: 메모·캐릭터 창에 "3교시 수업 1-1"처럼 쓰면 확인을 받고 변동 시간표(그날만)로 넣어요 ---- */
const ttDetails = r => { try { return JSON.parse(r.details || '{}') || {}; } catch { return {}; } };
const ttDescribe = classes => classes.map(c => [c.group, c.title].filter(Boolean).join(' ')).join(', ') || '빈 수업';
function addExtraClass(x) {
  requireUnlocked();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(x?.date || '')) ? String(x.date) : '';
  if (!date) throw new Error('날짜를 알 수 없어요.');
  const labels = listPeriods().map(p => p.label);
  const periods = (Array.isArray(x.periods) ? x.periods : []).map(String).filter(p => /^\d{1,2}교시$/.test(p));
  if (!periods.length) throw new Error('교시를 알 수 없어요.');
  const missing = periods.filter(p => !labels.includes(p));
  if (missing.length) throw new Error(`${missing.join(', ')} 시간이 설정에 없어요. 수업 > 시간표에서 교시 시간을 먼저 정해 주세요.`);
  const sid = activeSchoolId(), add = { group: String(x.group || '').slice(0, 40), title: String(x.group ? (x.title === '수업' ? '' : x.title || '') : (x.title || '수업')).slice(0, 80) };
  const changeRows = all("SELECT * FROM records WHERE school_id=? AND module='ttchange' AND record_date=?", [sid, date]);
  const base = todayLib.dayClasses({ periods: listPeriods(), classRows: all("SELECT * FROM records WHERE school_id=? AND module='classes' AND section='시간표'", [sid]), rotationRows: all("SELECT * FROM records WHERE school_id=? AND module='rotation' AND section='격주' ORDER BY id", [sid]), changeRows, date, today: today() });
  const done = [];
  for (const period of periods) {
    const ex = changeRows.find(r => ttDetails(r).period === period);
    const same = c => String(c.group || '') === add.group && String(c.title || '') === add.title;
    if (ex) {
      const d = ttDetails(ex), classes = d.action === 'replace' && Array.isArray(d.classes) ? d.classes.filter(c => c && (c.group || c.title)) : [];
      if (!classes.some(same)) classes.push(add);
      const note = [d.note, '메모로 추가'].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
      run('UPDATE records SET title=?,content=?,details=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND school_id=?', [`${period} ${ttDescribe(classes)}`.slice(0, 120), note, JSON.stringify({ ...d, period, action: 'replace', classes, note }), ex.id, sid]);
    } else {
      const cur = (base.find(p => p.label === period)?.classes || []).map(c => ({ group: String(c.group || ''), title: String(c.title || '') }));
      const classes = cur.some(same) ? cur : [...cur, add];
      run("INSERT INTO records(school_id,module,section,title,record_date,amount,content,details) VALUES(?,?,?,?,?,NULL,?,?)", [sid, 'ttchange', '변동', `${period} ${ttDescribe(classes)}`.slice(0, 120), date, '메모로 추가', JSON.stringify({ period, action: 'replace', classes, note: '메모로 추가', pair: '' })]);
    }
    done.push(period);
  }
  views?.refreshMini();
  return { ok: true, date, periods: done };
}
// 메모에 수업이 적혀 있으면 캐릭터 창에서 확인을 받아요(바로 넣지 않아요)
function offerExtraClass(text, key) {
  try {
    if (!views) return;
    const q = quickClass.parseExtraClass(text, today()); if (!q) return;
    views.brief({ key: 'qc:' + key, title: '수업 탭에 추가할까요?', lines: [`📚 ${q.label}`, '추가하면 그날 시간표·오늘 일정 브리핑·수업 5분 전 알림에 나와요.'], kind: 'notice', log: false, action: { type: 'quickclass', data: q, yes: '수업 탭에 추가', no: '안 할래요' } });
  } catch {}
}

/* ---- 수업 5분 전 알림: 어떤 화면(큰 창·위젯·아이콘)이든 메인에서 챙겨요. 수업마다 한 번만 ---- */
const classNotified = new Set();
async function checkClassSoon() {
  try {
    if (!views || setting('setup_complete') !== 'true' || appLocked()) return;
    if (views.prefs().pin?.bubbles?.class === false) return;
    const d = await miniSummary(); if (!d || d.locked || !d.weekday) return;
    const now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    for (const r of d.classes) {
      if (!r.classes.length || !/^\d{2}:\d{2}$/.test(r.startTime || '')) continue;
      const start = +r.startTime.slice(0, 2) * 60 + +r.startTime.slice(3, 5), key = 'class:' + r.label;
      if (mins < start - 5 || mins >= start) continue;              // 시작 5분 전 ~ 시작 전에만(절전에서 늦게 깨면 지난 수업은 안 알려요)
      const tag = d.date + '|' + r.label + '|' + r.startTime;
      if (classNotified.has(tag) || views.briefLog.seen(key)) continue;
      classNotified.add(tag);
      views.brief({ key, title: `${r.label} 수업 준비`, lines: [`곧 ${r.label} ${r.classes.map(todayLib.classLabel).join(', ')} 수업이에요 (${r.startTime}).${r.changed ? ' (오늘만 바뀐 시간표)' : ''}`, '준비물 챙기세요!'], kind: 'notice' });
      break;
    }
  } catch {}
}

/* ---- 캐릭터 창 물어보기: 급식·다음 수업·이번 주 일정·연수·마감 (이 PC에 있는 자료로만) ---- */
const WEEK = '일월화수목금토';
const mdDay = s => { const d = new Date(s + 'T12:00:00'); return `${d.getMonth() + 1}/${d.getDate()}(${WEEK[d.getDay()]})`; };
async function askLocal(q) {
  const text = String(q || '').trim().slice(0, 120); if (!text) return null;
  if (appLocked()) return { kind: 'answer', title: '잠겨 있어요', lines: ['PIN 잠금을 먼저 풀어 주세요.'] };
  const date = today(), sid = activeSchoolId(), n = text.replace(/\s+/g, '');
  const qc = quickClass.parseExtraClass(text, date);
  if (qc) return { kind: 'quickclass', title: '수업 탭에 추가할까요?', lines: [`📚 ${qc.label}`], data: qc };
  if (/급식|점심|메뉴|밥|식단/.test(n)) {
    const d = await miniSummary(); if (!d || d.locked) return null;
    const tomorrow = /내일|다음/.test(n), meal = tomorrow ? d.mealNext?.meal || [] : d.meal || [];
    const when = tomorrow ? `${mdDay(d.mealNext?.date || date)} 급식` : '오늘 급식';
    if (!meal.length) return { kind: 'answer', title: when, lines: ['급식 정보가 없어요. 인터넷이 연결되면 나이스에서 받아 와요.'] };
    return { kind: 'answer', title: when, lines: meal.map(m => `🍱 ${m.type ? m.type + ': ' : ''}${m.dishes.join(', ')}`) };
  }
  if (/다음수업|수업뭐|오늘수업|남은수업|몇교시|수업있|지금수업/.test(n)) {
    const d = await miniSummary(); if (!d || d.locked) return null;
    if (!d.weekday) return { kind: 'answer', title: '다음 수업', lines: ['오늘은 수업이 없는 날이에요.'] };
    const hm = d.hm, list = d.classes.filter(r => r.classes.length);
    const now = list.find(r => r.startTime <= hm && hm < r.endTime), next = list.filter(r => r.startTime > hm);
    if (/오늘수업|남은수업/.test(n) || !next.length) {
      const all2 = /오늘수업/.test(n) ? list : next;
      return { kind: 'answer', title: /오늘수업/.test(n) ? '오늘 수업' : '남은 수업', lines: all2.length ? all2.map(r => `📚 ${r.label} ${r.startTime} ${r.classes.map(todayLib.classLabel).join(', ')}${r.changed ? ' (오늘만 바뀜)' : ''}`) : ['오늘 남은 수업이 없어요. 수고 많으셨어요!'] };
    }
    const r = next[0];
    return { kind: 'answer', title: '다음 수업', lines: [`${now ? `지금은 ${now.label} ${now.classes.map(todayLib.classLabel).join(', ')} 수업 중이에요. ` : ''}다음은 ${r.label} (${r.startTime}) ${r.classes.map(todayLib.classLabel).join(', ')}${r.changed ? ' (오늘만 바뀜)' : ''}이에요.`, ...(next.length > 1 ? [`그다음: ${next.slice(1, 4).map(x => `${x.label} ${x.classes.map(todayLib.classLabel).join(', ')}`).join(' · ')}`] : [])] };
  }
  if (/연수/.test(n)) {
    const rows = trainingRows(), up = trainingLib.upcoming(rows, date, 120), sum = trainingLib.yearSummary(rows, date.slice(0, 4), date);
    const lines = up.length ? up.slice(0, 6).map(trainingLib.lineOf) : ['앞으로 120일 안에 넣어 둔 연수가 없어요.'];
    lines.push(`📊 ${trainingLib.summaryLine(sum)}`);
    if (sum.required.missed.length) lines.push(`⚠️ 날짜가 지났는데 이수 표시가 없는 필수 연수: ${sum.required.missed.map(x => x.title).join(', ')}`);
    return { kind: 'answer', title: '연수', lines };
  }
  if (/마감|공문|제출|보고/.test(n)) {
    const list = trainingLib.deadlines(all("SELECT id,title,record_date,content,details FROM records WHERE school_id=? AND module='training' AND section='공문·제출 마감'", [sid]).map(r => { const d = ttDetails(r); return { ...r, details: JSON.stringify({ ...d, notifyFrom: 60 }) }; }), date);
    return { kind: 'answer', title: '공문·제출 마감', lines: list.length ? list.slice(0, 8).map(trainingLib.deadlineLine) : ['처리 안 한 마감이 없어요.'] };
  }
  if (/행사|일정|이번주|오늘일정|내일일정/.test(n)) {
    const t = new Date(date + 'T12:00:00'), mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7)); const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    let from = localDate(mon), to = localDate(sun), title = '이번 주 일정·행사';
    if (/오늘/.test(n)) { from = to = date; title = '오늘 일정·행사'; } else if (/내일/.test(n)) { const x = new Date(t); x.setDate(t.getDate() + 1); from = to = localDate(x); title = '내일 일정·행사'; } else if (/다음주/.test(n)) { mon.setDate(mon.getDate() + 7); sun.setDate(sun.getDate() + 7); from = localDate(mon); to = localDate(sun); title = '다음 주 일정·행사'; }
    const items = [];
    for (const s2 of withNeis(withGcal(all('SELECT * FROM schedule WHERE school_id=? AND event_date BETWEEN ? AND ? ORDER BY event_date,start_time,id', [sid, from, to]), from, to), from, to)) items.push({ date: s2.event_date, time: s2.start_time || '', title: s2.title });
    for (const r of all("SELECT title,record_date,details,module,section FROM records WHERE school_id=? AND record_date BETWEEN ? AND ? AND ((module='calendar' AND section='월간 캘린더') OR (module='events' AND section='일반행사') OR (module='training'))", [sid, from, to])) {
      const d = ttDetails(r), tag = r.module === 'events' ? '🎉 ' : r.section === '연수' ? (d.level === '필수' ? '🎓[필수] ' : '🎓 ') : r.module === 'training' ? '📄마감 ' : '';
      items.push({ date: r.record_date, time: d.startTime || '', title: tag + r.title });
    }
    items.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
    return { kind: 'answer', title, lines: items.length ? items.slice(0, 14).map(i => `${mdDay(i.date)} ${i.time ? i.time + ' ' : ''}${String(i.title).replace(/^📚\s*/u, '')}`) : ['등록된 일정·행사가 없어요.'] };
  }
  return null;
}

// 내선번호부: 이 PC의 설정 DB에만 저장해요
const extData = () => { try { const v = JSON.parse(setting('ext_directory') || 'null'); return v && Array.isArray(v.entries) ? v : { entries: [] }; } catch { return { entries: [] }; } };
const extInfo = () => { const v = extData(); return { count: v.entries.length, file: v.file || '', importedAt: v.importedAt || '' }; };

function lockState() { const c = lockConfig(); return { enabled: !!c, scope: c?.scope || 'areas', areas: c?.areas || ['info'], idleMinutes: c?.idleMinutes || 0, locked: !!c && !unlocked, wait: lockGate.wait() }; }
function broadcastLock() {
  const s = lockState();
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('lock:changed', s);
  views?.refreshMini();
}
function lockNow() { if (!lockConfig()) return lockState(); unlocked = false; broadcastLock(); return lockState(); }
function requireUnlocked() { if (lockConfig() && !unlocked) throw new Error('PIN 잠금을 먼저 풀어 주세요.'); }
function checkIdleLock() {
  const c = lockConfig();
  if (!c || !unlocked || !c.idleMinutes) return;
  if (powerMonitor.getSystemIdleTime() >= c.idleMinutes * 60) lockNow();
}

function createWindow() {
  const dark = setting('appearance_mode') === 'dark';
  const titleBar = process.platform === 'win32'
    ? { titleBarStyle: 'hidden', titleBarOverlay: { color: dark ? '#1c292e' : '#f8f9fb', symbolColor: dark ? '#e9f1ee' : '#24324a', height: 42 } }
    : {};
  win = new BrowserWindow({
    width: 1480, height: 940, minWidth: 1120, minHeight: 700, show: false,
    backgroundColor: '#f4f3ef', title: '사서교사 교무수첩', autoHideMenuBar: true,
    ...titleBar,
    icon: path.join(__dirname, '../assets/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  applyWindowTop();
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.on('close', event => { views.onMainClose(event); });
  win.once('ready-to-show', () => {
    // 처음 설정을 마친 뒤에만 '앱 시작 모습'을 따라요. 위젯·아이콘으로 시작하면 큰 창은 숨긴 채로 둬요.
    const start = setting('setup_complete') === 'true' ? views.start() : 'full';
    if (start === 'full') win.show();
  });
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(path.join(__dirname, '../assets/tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('사서교사 교무수첩');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '교무수첩 열기', click: () => views.setMode('full') },
    { label: '위젯으로 보기', click: () => views.setMode('widget') },
    { label: '바탕화면 캐릭터 보이기 (아이콘 모드)', click: () => views.setMode('icon') },
    { label: '캐릭터 보이기/숨기기 (Ctrl+Alt+K)', click: () => views.togglePets() },
    { type: 'separator' },
    { label: '지금 잠그기', click: () => lockNow() },
    { label: '종료', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
  tray.on('double-click', () => views.setMode('full'));
}

let ttsInstance = null;
const tts = () => ttsInstance ||= createTts({ net, cacheDir: path.join(app.getPath('userData'), 'tts-cache') });
function ttsKey() { try { const raw = setting('google_tts_key'); return raw ? decrypt(Buffer.from(raw, 'base64')) : ''; } catch { return ''; } }
async function speakPhrase(phrase, { device = setting('alarm_output_device') || '', strict = false, alarmId = '' } = {}) {
  const voice = setting('alarm_voice') || '', rate = Number(setting('alarm_rate')) || 0;
  if (voice.startsWith('google:') || voice === 'gtts:ko') {
    try { return await audio.playWav(device, voice === 'gtts:ko' ? await tts().synthTranslate({ text: phrase, rate }) : await tts().synth({ text: phrase, voice, rate, apiKey: ttsKey() })); }
    catch (error) {
      if (strict) throw error;
      reportAudioError(new Error('Google 음성을 쓰지 못해 기본 음성으로 읽었어요: ' + (error.message || error)), alarmId);
      return audio.play(device, phrase, '', rate);
    }
  }
  return audio.play(device, phrase, voice, rate);
}
function reportAudioError(error, alarmId = '') {
  lastAudioError = String(error?.message || error).slice(0, 500);
  const line = `${new Date().toISOString()} alarm=${alarmId} ${lastAudioError.replaceAll('\n',' ')}\n`;
  fs.appendFile(path.join(app.getPath('userData'), 'alarm.log'), line, () => {});
  if (win && !win.isDestroyed()) win.webContents.send('alarm:error', lastAudioError);
}

function checkAlarms() {
  const now = new Date();
  const alarms = all('SELECT * FROM alarms WHERE enabled=1');
  for (const alarm of alarms) {
    const decision = alarmDecision(alarm, now);
    if (decision.action === 'missed') {
      run("UPDATE alarms SET enabled=0,last_fired='MISSED' WHERE id=?", [alarm.id]);
      continue;
    }
    if (decision.action !== 'fire') continue;
    run("UPDATE alarms SET last_fired=?, enabled=CASE WHEN repeat_days='' THEN 0 ELSE enabled END WHERE id=?", [decision.stamp, alarm.id]);
    (async () => {
      const times = Math.min(30, Math.max(1, Math.round(Number(alarm.play_count)) || 1));
      for (let i = 0; i < times; i++) {
        await speakPhrase(alarm.voice_text || alarm.title, { device: setting('alarm_output_device') || alarm.speaker || '', alarmId: alarm.id });
        if (i < times - 1) await new Promise(resolve => setTimeout(resolve, 800));
      }
    })().catch(error => reportAudioError(error, alarm.id));
    win?.webContents.send('alarm:fired', { id: alarm.id, title: alarm.title, snoozeMinutes: alarm.snooze_minutes });
    // 위젯·아이콘 모드에서는 큰 창을 띄우지 않고 말풍선으로 알려요.
    if (!views?.notifyAlarm({ title: alarm.title }) && win && !win.isVisible()) win.show();
  }
}

function registerIpc() {
  ipcMain.handle('app:bootstrap', () => bootstrap());
  ipcMain.handle('appearance:save', (_, mode) => {
    if (!['light','dark'].includes(mode)) throw new Error('화면 색상을 확인하세요.');
    putSetting('appearance_mode', mode);
    if (process.platform === 'win32') win?.setTitleBarOverlay({color:mode==='dark'?'#1c292e':'#f8f9fb',symbolColor:mode==='dark'?'#e9f1ee':'#24324a',height:42});
    return mode;
  });
  ipcMain.handle('setup:complete', (_, profile) => {
    const normalized = normalizeSetup(profile, all('SELECT * FROM schools ORDER BY is_active DESC,name'));
    db.transaction(() => {
      const currentId = activeSchoolId();
      const current = currentId ? db.prepare('SELECT * FROM schools WHERE id=?').get(currentId) : null;
      let firstId = currentId;
      for (const [index, school] of normalized.schools.entries()) {
        if (index === 0 && currentId) {
          const keepCodes = current.name === school.name;
          const office = school.neis?.officeCode || (keepCodes ? current.office_code : ''), code = school.neis?.schoolCode || (keepCodes ? current.school_code : '');
          run('UPDATE schools SET name=?,office_code=?,school_code=? WHERE id=?', [school.name,office,code,currentId]);
        } else {
          const match = db.prepare('SELECT id FROM schools WHERE name=? LIMIT 1').get(school.name);
          const id = match?.id || run('INSERT INTO schools(name,is_active) VALUES(?,0)', [school.name]).lastInsertRowid;
          if (school.neis) run('UPDATE schools SET office_code=?,school_code=? WHERE id=?', [school.neis.officeCode, school.neis.schoolCode, id]);
          if (index === 0) firstId = id;
        }
      }
      run('UPDATE schools SET is_active=0');
      run('UPDATE schools SET is_active=1 WHERE id=?', [firstId]);
      putSetting('setup_profile',JSON.stringify(normalized));
      putSetting('setup_complete','true');
    })();
    // NEIS 학교를 골랐으면 오늘 급식과 학년도 학사일정을 바로 받아 둬요.
    if (neisSchool()) { neisSyncDate(today()).catch(() => {}); neisAcademic(true).catch(() => {}); }
    return bootstrap();
  });
  ipcMain.handle('period:list', () => listPeriods());
  ipcMain.handle('period:save', (_, rows) => {
    const sid = activeSchoolId();
    if (!sid || !Array.isArray(rows) || rows.length < 1 || rows.length > 20) throw new Error('교시 시간을 확인하세요.');
    const clean = rows.map((row, index) => {
      const label = String(row.label || '').trim();
      const startTime = String(row.startTime || '');
      const endTime = String(row.endTime || '');
      if (!label || label.length > 40 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) || startTime >= endTime) throw new Error(`${index+1}번째 교시의 이름과 시간을 확인하세요.`);
      return {label,startTime,endTime};
    });
    db.transaction(() => {
      run('DELETE FROM school_periods WHERE school_id=?', [sid]);
      for (const [index,row] of clean.entries()) run('INSERT INTO school_periods(school_id,label,start_time,end_time,sort_order) VALUES(?,?,?,?,?)', [sid,row.label,row.startTime,row.endTime,index]);
    })();
    return clean;
  });
  ipcMain.handle('dashboard:get', async (_, date) => {
    await ensureNeisToday(date);
    const sid = activeSchoolId();
    const cache = all('SELECT cache_key,payload,fetched_at FROM neis_cache WHERE cache_key IN (?,?)', [`${sid}:meal:${date}`,`${sid}:schedule:${date}`]);
    return {
      tasks: all("SELECT * FROM records WHERE school_id=? AND module='journal' AND section='일일 업무' AND record_date IS NOT NULL AND record_date<>'' AND record_date<=date(?, '+7 day') AND COALESCE(json_extract(details,'$.archived'),0)=0 AND (COALESCE(json_extract(details,'$.status'),'')<>'완료' OR record_date=?)", [sid, date, date]).map(taskFromRecord).sort((a, b) => a.completed - b.completed || b.priority - a.priority || String(a.due_date).localeCompare(String(b.due_date)) || a.id - b.id),
      schedule: withNeis(withGcal(all('SELECT * FROM schedule WHERE school_id=? AND event_date=? ORDER BY start_time,id', [sid, date]), date, date), date, date),
      memos: all('SELECT * FROM memos WHERE school_id=? ORDER BY pinned DESC,updated_at DESC LIMIT 8', [sid]),
      alarms: all('SELECT * FROM alarms WHERE school_id=? AND enabled=1 ORDER BY alarm_time LIMIT 6', [sid]),
      events: all("SELECT * FROM records WHERE school_id=? AND record_date>=? AND (module='events' OR (module='journal' AND COALESCE(json_extract(details,'$.status'),'')<>'완료')) ORDER BY record_date,id LIMIT 8", [sid, date]),
      links: all('SELECT * FROM web_links WHERE school_id=? AND show_home=1 ORDER BY sort_order,name', [sid]),
      neis: cache.map(x => ({...x, payload: JSON.parse(x.payload)}))
    };
  });
  ipcMain.handle('dashboard:layout', () => {
    try { return JSON.parse(setting(`dashboard_layout_${activeSchoolId()}`) || 'null'); }
    catch { return null; }
  });
  ipcMain.handle('dashboard:saveLayout', (_, layout) => {
    const keys = ['tasks','calendar','meal','academic','memo','upcoming','alarms','links','journal','events','classes','housekeeping','budget','school','memoBoard','info','settings','weather','weekEvents','dday','monthChart','dayTimetable'];
    if (!Array.isArray(layout) || layout.length !== keys.length || new Set(layout.map(x => x?.key)).size !== keys.length || layout.some(x => !keys.includes(x?.key) || !Number.isInteger(x.width) || x.width<3 || x.width>12 || (x.height!==undefined && x.height!==0 && (!Number.isInteger(x.height) || x.height<260 || x.height>820)) || typeof x.visible !== 'boolean' || (x.x!==undefined && (!Number.isInteger(x.x) || x.x<0 || x.x>9)) || (x.y!==undefined && (!Number.isInteger(x.y) || x.y<0 || x.y>600)) || (x.rows!==undefined && (!Number.isInteger(x.rows) || x.rows<4 || x.rows>80)))) throw new Error('대시보드 배치를 확인하세요.');
    putSetting(`dashboard_layout_${activeSchoolId()}`, JSON.stringify(layout.map(({key,width,height,visible,x,y,rows}) => ({key,width,height:height||0,visible,...(Number.isInteger(x)&&Number.isInteger(y)&&Number.isInteger(rows)?{x,y,rows}:{})}))));
    return true;
  });
  ipcMain.handle('dashboard:style', () => {
    try { return JSON.parse(setting(`dashboard_style_${activeSchoolId()}`) || 'null'); }
    catch { return null; }
  });
  ipcMain.handle('dashboard:saveStyle', (_, style) => {
    const number=(key,min,max)=>Number.isFinite(style?.[key])&&style[key]>=min&&style[key]<=max;
    const color=key=>/^#[0-9a-fA-F]{6}$/.test(style?.[key]||'');
    const image=style?.backgroundImage||'';
    if(!style||!['paper','ink','mint','lavender','peach','custom'].includes(style.preset)||typeof style.active!=='boolean'||!number('opacity',55,100)||!number('blur',0,20)||!number('radius',0,24)||!number('gap',8,28)||!number('fontScale',85,130)||typeof style.shadow!=='boolean'||!['backgroundColor','cardColor','textColor','accentColor'].every(color)||typeof image!=='string'||(image&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image))||image.length>1400000)throw new Error('대시보드 스타일 값을 확인하세요.');
    putSetting(`dashboard_style_${activeSchoolId()}`,JSON.stringify(style));return true;
  });
  ipcMain.handle('weather:get', () => weatherData());
  ipcMain.handle('weather:refresh', () => weatherData(true));
  ipcMain.handle('weather:search', async (_, query) => {
    const name=String(query||'').trim();if(name.length<2||name.length>80)throw new Error('지역 이름을 2~80자로 입력하세요.');
    const url=new URL('https://geocoding-api.open-meteo.com/v1/search');url.searchParams.set('name',name);url.searchParams.set('count','6');url.searchParams.set('language','ko');url.searchParams.set('format','json');
    const response=await net.fetch(url.toString(),{signal:AbortSignal.timeout(8000)});if(!response.ok)throw new Error(`지역 검색 실패 (${response.status})`);
    const data=await response.json();const results=(data.results||[]).map(x=>({name:String(x.name||''),region:String(x.admin1||''),country:String(x.country||''),latitude:Number(x.latitude),longitude:Number(x.longitude)}));
    if(name==='진주'||name==='진주시')results.unshift({name:'진주',region:'경상남도',country:'대한민국',latitude:35.1796,longitude:128.1076});
    return results;
  });
  ipcMain.handle('weather:save', (_, value) => {
    const city=String(value?.city||'').trim(),latitude=Number(value?.latitude),longitude=Number(value?.longitude),interval=Number(value?.interval),enabled=value?.enabled===true;
    if(city.length>100||!Number.isFinite(latitude)||latitude< -90||latitude>90||!Number.isFinite(longitude)||longitude< -180||longitude>180||![15,30,60].includes(interval)||(enabled&&!city))throw new Error('지역과 갱신 간격을 확인하세요.');
    const config={city,latitude,longitude,interval,enabled};putSetting(`weather_config_${activeSchoolId()}`,JSON.stringify(config));putSetting(`weather_cache_${activeSchoolId()}`,'null');return config;
  });
  const taskRow = id => db.prepare("SELECT id,details FROM records WHERE id=? AND school_id=? AND module='journal' AND section='일일 업무'").get(Number(id), activeSchoolId());
  const taskDetails = row => { try { return JSON.parse(row.details || '{}') || {}; } catch { return {}; } };
  ipcMain.handle('task:save', (_, x) => {
    if (!x.title?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(x.dueDate)) throw new Error('할 일 제목과 날짜를 확인하세요.');
    const priority = TASK_PRIO[Math.min(3, Math.max(0, Math.round(+x.priority) || 0))];
    if (x.id) {
      const row = taskRow(x.id); if (!row) throw new Error('수정할 할 일을 찾지 못했습니다.');
      return run('UPDATE records SET title=?,record_date=?,content=?,details=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', [x.title.trim(), x.dueDate, x.notes || '', JSON.stringify({ ...taskDetails(row), priority }), row.id]);
    }
    return run('INSERT INTO records(school_id,module,section,title,record_date,content,details) VALUES(?,?,?,?,?,?,?)', [activeSchoolId(), 'journal', '일일 업무', x.title.trim(), x.dueDate, x.notes || '', JSON.stringify({ priority, status: '예정', category: '기타' })]);
  });
  ipcMain.handle('task:toggle', (_, id) => {
    const row = taskRow(id); if (!row) throw new Error('할 일을 찾지 못했습니다.');
    const details = taskDetails(row); details.status = details.status === '완료' ? '예정' : '완료';
    return run('UPDATE records SET details=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', [JSON.stringify(details), row.id]);
  });
  ipcMain.handle('task:delete', (_, id) => run("DELETE FROM records WHERE id=? AND school_id=? AND module='journal' AND section='일일 업무'", [Number(id), activeSchoolId()]));
  ipcMain.handle('schedule:save', (_, x) => {
    if (!x.title?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(x.eventDate)) throw new Error('일정 제목과 날짜를 확인하세요.');
    if (x.id) return run('UPDATE schedule SET title=?,event_date=?,start_time=?,end_time=?,kind=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND school_id=?', [x.title.trim(),x.eventDate,x.startTime||null,x.endTime||null,x.kind||'업무',x.notes||'',Number(x.id),activeSchoolId()]);
    return run('INSERT INTO schedule(school_id,title,event_date,start_time,end_time,kind,notes) VALUES(?,?,?,?,?,?,?)', [activeSchoolId(),x.title.trim(),x.eventDate,x.startTime||null,x.endTime||null,x.kind||'업무',x.notes||'']);
  });
  ipcMain.handle('schedule:delete', (_, id) => run('DELETE FROM schedule WHERE id=? AND school_id=?', [Number(id),activeSchoolId()]));
  ipcMain.handle('schedule:listMonth', (_, month) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('조회할 달을 확인하세요.');
    return withNeis(withGcal(all("SELECT * FROM schedule WHERE school_id=? AND event_date>=? AND event_date<? ORDER BY event_date,start_time,id", [activeSchoolId(),`${month}-01`,`${month}-32`]), `${month}-01`, `${month}-31`), `${month}-01`, `${month}-31`);
  });
  ipcMain.handle('memo:save', (_, body) => {
    if (!String(body).trim()) throw new Error('메모 내용을 입력하세요.');
    const res = run('INSERT INTO memos(school_id,body) VALUES(?,?)', [activeSchoolId(),String(body).trim()]);
    offerExtraClass(String(body), 'memo' + (res?.lastInsertRowid ?? Date.now()));
    return res;
  });
  ipcMain.handle('memo:update', (_, id, body) => {
    const clean = String(body || '').trim();
    if (!clean) throw new Error('메모 내용을 입력하세요.');
    return run('UPDATE memos SET body=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND school_id=?', [clean,Number(id),activeSchoolId()]);
  });
  ipcMain.handle('memo:color', (_, id, color) => {
    if (!['cream','mint','lilac','sky'].includes(color)) throw new Error('메모 색상을 확인하세요.');
    return run('UPDATE memos SET color=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND school_id=?', [color,Number(id),activeSchoolId()]);
  });
  ipcMain.handle('memo:list', () => all('SELECT * FROM memos WHERE school_id=? ORDER BY updated_at DESC,id DESC',[activeSchoolId()]));
  ipcMain.handle('memo:delete', (_, id) => run('DELETE FROM memos WHERE id=? AND school_id=?',[Number(id),activeSchoolId()]));
  ipcMain.handle('record:list', (_, module, section='') => all("SELECT records.*, (SELECT COUNT(*) FROM record_attachments WHERE record_id=records.id) AS attachment_count FROM records WHERE school_id=? AND module=? AND (?='' OR section=?) ORDER BY record_date DESC,id DESC", [activeSchoolId(),module,section,section]));
  ipcMain.handle('record:save', (_, x) => {
    if (!x.title?.trim()) throw new Error('제목을 입력하세요.');
    const amount = x.amount === '' || x.amount == null ? null : Number(x.amount);
    if (amount !== null && !Number.isFinite(amount)) throw new Error('금액은 숫자로 입력하세요.');
    const details = x.details && typeof x.details === 'object' && !Array.isArray(x.details) ? x.details : {};
    if (JSON.stringify(details).length > 20000) throw new Error('기록 내용이 너무 깁니다.');
    if (x.id) {
      const current = db.prepare('SELECT id FROM records WHERE id=? AND school_id=? AND module=? AND section=?').get(Number(x.id),activeSchoolId(),x.module,x.section);
      if (!current) throw new Error('수정할 기록을 찾지 못했습니다.');
      return run('UPDATE records SET title=?,record_date=?,amount=?,content=?,details=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', [x.title.trim(),x.recordDate||null,amount,x.content||'',JSON.stringify(details),Number(x.id)]);
    }
    const res = run('INSERT INTO records(school_id,module,section,title,record_date,amount,content,details) VALUES(?,?,?,?,?,?,?,?)', [activeSchoolId(),x.module,x.section,x.title.trim(),x.recordDate||null,amount,x.content||'',JSON.stringify(details)]);
    if (x.module === 'memo') offerExtraClass(`${x.title} ${x.content || ''}`, 'rec' + (res?.lastInsertRowid ?? Date.now()));   // 메모에 적은 갑자기 생긴 수업
    return res;
  });
  ipcMain.handle('record:delete', (_, id, module, section) => run('DELETE FROM records WHERE id=? AND school_id=? AND module=? AND section=?',[Number(id),activeSchoolId(),module,section]));
  const attachmentRow = id => db.prepare('SELECT * FROM record_attachments WHERE id=? AND school_id=?').get(Number(id),activeSchoolId());
  ipcMain.handle('attachment:list', (_, recordId) => all('SELECT id,file_name,mime_type,size_bytes,created_at FROM record_attachments WHERE record_id=? AND school_id=? ORDER BY id', [Number(recordId),activeSchoolId()]));
  ipcMain.handle('attachment:add', (_, x) => {
    const recordId=Number(x?.recordId), schoolId=activeSchoolId();
    if (!db.prepare('SELECT id FROM records WHERE id=? AND school_id=?').get(recordId,schoolId)) throw new Error('첨부할 기록을 찾지 못했습니다.');
    const fileName=String(x?.fileName||'').split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f]/g,'').trim();
    const extension=path.extname(fileName).toLowerCase();
    const allowed=new Set(['.png','.jpg','.jpeg','.webp','.gif','.pdf','.hwp','.hwpx','.doc','.docx','.xls','.xlsx','.ppt','.pptx','.txt','.md']);
    if (!fileName || fileName.length>180 || !allowed.has(extension)) throw new Error('지원하는 이미지·문서 파일을 선택하세요.');
    const bytes=x?.bytes instanceof ArrayBuffer?Buffer.from(x.bytes):ArrayBuffer.isView(x?.bytes)?Buffer.from(x.bytes.buffer,x.bytes.byteOffset,x.bytes.byteLength):null;
    if (!bytes || bytes.length<1 || bytes.length>10*1024*1024) throw new Error('첨부파일은 한 개당 10MB 이하여야 합니다.');
    return run('INSERT INTO record_attachments(school_id,record_id,file_name,mime_type,size_bytes,file_data) VALUES(?,?,?,?,?,?)', [schoolId,recordId,fileName,String(x.mimeType||'').slice(0,100),bytes.length,bytes]);
  });
  ipcMain.handle('attachment:data', (_, id) => {
    const row=db.prepare('SELECT file_name,file_data FROM record_attachments WHERE id=? AND school_id=?').get(Number(id),activeSchoolId());
    const mime={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'}[path.extname(row?.file_name||'').toLowerCase()];
    return row&&mime?`data:${mime};base64,${Buffer.from(row.file_data).toString('base64')}`:null;
  });
  ipcMain.handle('attachment:delete', (_, id) => run('DELETE FROM record_attachments WHERE id=? AND school_id=?',[Number(id),activeSchoolId()]));
  ipcMain.handle('attachment:open', async (_, id) => {
    const row=attachmentRow(id);if(!row)throw new Error('첨부파일을 찾지 못했습니다.');
    const folder=path.join(app.getPath('userData'),'opened-attachments');fs.mkdirSync(folder,{recursive:true});
    const extension=path.extname(row.file_name).toLowerCase();
    const file=path.join(folder,`${crypto.randomUUID()}${extension}`);
    fs.writeFileSync(file,row.file_data,{mode:0o600});
    const error=await shell.openPath(file);if(error)throw new Error(`파일을 열 수 없습니다: ${error}`);
    return true;
  });
  ipcMain.handle('attachment:saveAs', async (_, id) => {
    const row=attachmentRow(id);if(!row)throw new Error('첨부파일을 찾지 못했습니다.');
    const chosen=await dialog.showSaveDialog(win,{defaultPath:row.file_name,buttonLabel:'사본 저장'});
    if(chosen.canceled||!chosen.filePath)return '';
    fs.writeFileSync(chosen.filePath,row.file_data);return chosen.filePath;
  });
  const budgetKinds=new Set(['operating','books','external','school_total']);
  const checkedYear=value=>{const year=Number(value);if(!Number.isInteger(year)||year<2000||year>2100)throw new Error('학년도를 확인하세요.');return year};
  const checkedMoney=value=>{const amount=Number(value);if(!Number.isFinite(amount)||amount<0||amount>1e12)throw new Error('금액을 확인하세요.');return amount};
  ipcMain.handle('budget:get', (_, yearValue, kind) => {
    const year=checkedYear(yearValue);if(!budgetKinds.has(kind))throw new Error('예산 종류를 확인하세요.');
    return {
      plan:db.prepare('SELECT allocation,source FROM budget_plans WHERE school_id=? AND academic_year=? AND kind=?').get(activeSchoolId(),year,kind)||{allocation:0,source:''},
      categories:all('SELECT id,name,planned_amount FROM budget_categories WHERE school_id=? AND academic_year=? AND kind=? ORDER BY id',[activeSchoolId(),year,kind])
    };
  });
  ipcMain.handle('budget:years', () => all("SELECT academic_year, SUM(CASE WHEN kind='school_total' THEN allocation ELSE 0 END) school_total, SUM(CASE WHEN kind='books' THEN allocation ELSE 0 END) books, SUM(CASE WHEN kind='operating' THEN allocation ELSE 0 END) operating FROM budget_plans WHERE school_id=? GROUP BY academic_year ORDER BY academic_year DESC",[activeSchoolId()]));
  ipcMain.handle('budget:planSave', (_, x) => {
    const year=checkedYear(x?.year),kind=String(x?.kind||'');if(!budgetKinds.has(kind))throw new Error('예산 종류를 확인하세요.');
    const allocation=checkedMoney(x?.allocation),source=String(x?.source||'').trim().slice(0,120);
    return run('INSERT INTO budget_plans(school_id,academic_year,kind,allocation,source) VALUES(?,?,?,?,?) ON CONFLICT(school_id,academic_year,kind) DO UPDATE SET allocation=excluded.allocation,source=excluded.source',[activeSchoolId(),year,kind,allocation,source]);
  });
  ipcMain.handle('budget:yearSave', (_, x) => {
    const year=checkedYear(x?.year),amounts=[['school_total',checkedMoney(x?.schoolTotal)],['books',checkedMoney(x?.books)],['operating',checkedMoney(x?.operating)]];
    db.transaction(()=>{for(const [kind,amount] of amounts)run('INSERT INTO budget_plans(school_id,academic_year,kind,allocation) VALUES(?,?,?,?) ON CONFLICT(school_id,academic_year,kind) DO UPDATE SET allocation=excluded.allocation',[activeSchoolId(),year,kind,amount])})();
    return true;
  });
  ipcMain.handle('budget:categorySave', (_, x) => {
    const year=checkedYear(x?.year),kind=String(x?.kind||''),name=String(x?.name||'').trim();
    if(!budgetKinds.has(kind)||!name||name.length>80)throw new Error('세부 항목 이름을 확인하세요.');
    const amount=checkedMoney(x?.plannedAmount);
    if(x.id){const row=db.prepare('SELECT id FROM budget_categories WHERE id=? AND school_id=? AND academic_year=? AND kind=?').get(Number(x.id),activeSchoolId(),year,kind);if(!row)throw new Error('세부 항목을 찾지 못했습니다.');return run('UPDATE budget_categories SET name=?,planned_amount=? WHERE id=?',[name,amount,row.id])}
    return run('INSERT INTO budget_categories(school_id,academic_year,kind,name,planned_amount) VALUES(?,?,?,?,?)',[activeSchoolId(),year,kind,name,amount]);
  });
  ipcMain.handle('budget:categoryDelete', (_, id) => run('DELETE FROM budget_categories WHERE id=? AND school_id=?',[Number(id),activeSchoolId()]));
  ipcMain.handle('alarm:list', () => all('SELECT * FROM alarms WHERE school_id=? ORDER BY alarm_time,title', [activeSchoolId()]));
  ipcMain.handle('audio:devices', () => audio.listDevices());
  ipcMain.handle('audio:selection', () => setting('alarm_output_device') || '');
  ipcMain.handle('audio:select', async (_, deviceId) => {
    if (deviceId && !(await audio.listDevices()).some(d => d.id === deviceId)) throw new Error('선택한 출력 장치가 연결되어 있지 않습니다.');
    putSetting('alarm_output_device',deviceId || '');
    return deviceId || '';
  });
  ipcMain.handle('audio:voices', async () => [...(await audio.listVoices()), { name: 'gtts:ko', culture: 'ko-KR', label: 'Google 번역 음성 · 여성 (비공식, 키 없음)', google: true }, ...(ttsKey() ? GOOGLE_VOICES.map(v => ({ name: 'google:' + v.id, culture: 'ko-KR', label: v.label, google: true })) : [])]);
  ipcMain.handle('tts:status', () => ({ hasKey: !!ttsKey() }));
  ipcMain.handle('tts:setKey', async (_, key) => {
    const value = String(key || '').trim();
    if (!/^[A-Za-z0-9_\-]{20,120}$/.test(value)) throw new Error('API 키 형식을 확인하세요. 공백 없이 그대로 붙여 넣어 주세요.');
    await tts().synth({ text: '키 확인', voice: 'google:ko-KR-Standard-A', apiKey: value });
    putSetting('google_tts_key', encrypt(value).toString('base64'));
    return { hasKey: true };
  });
  ipcMain.handle('tts:clearKey', () => { putSetting('google_tts_key', ''); if ((setting('alarm_voice') || '').startsWith('google:')) putSetting('alarm_voice', ''); return { hasKey: false }; });
  ipcMain.handle('audio:voiceGet', () => ({voice:setting('alarm_voice')||'',rate:Number(setting('alarm_rate'))||0}));
  ipcMain.handle('audio:voiceSet', async (_, x) => {
    const voice=String(x?.voice||''),rate=Math.round(Number(x?.rate)||0);
    if (voice.length>200||rate<-10||rate>10) throw new Error('음성 설정을 확인하세요.');
    if (voice === 'gtts:ko') { /* 키 없이 쓰는 비공식 음성 */ }
    else if (voice.startsWith('google:')) { if (!ttsKey() || !GOOGLE_VOICES.some(v => 'google:' + v.id === voice)) throw new Error('Google 음성은 API 키를 저장한 뒤 고를 수 있어요.'); }
    else if (voice && !(await audio.listVoices()).some(v => v.name === voice)) throw new Error('선택한 음성이 이 PC에 설치되어 있지 않습니다.');
    putSetting('alarm_voice',voice);putSetting('alarm_rate',String(rate));
    return {voice,rate};
  });
  ipcMain.handle('audio:test', () => speakPhrase('교무수첩 알람 소리 시험입니다.', { strict: true }));
  ipcMain.handle('audio:lastError', () => lastAudioError);
  ipcMain.handle('alarm:save', async (_, x) => {
    if (!x.title?.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.alarmTime)) throw new Error('알람 이름과 시간을 확인하세요.');
    if (x.speaker && (typeof x.speaker !== 'string' || x.speaker.length > 500)) throw new Error('출력 장치를 확인하세요.');
    if (x.speaker && !(await audio.listDevices()).some(d => d.id === x.speaker)) throw new Error('선택한 출력 장치가 연결되어 있지 않습니다.');
    if (x.repeatDays && !/^[0-6](,[0-6])*$/.test(x.repeatDays)) throw new Error('반복 요일을 확인하세요.');
    const scheduled = new Date();
    if (scheduled.toTimeString().slice(0,5) >= x.alarmTime) scheduled.setDate(scheduled.getDate()+1);
    return run('INSERT INTO alarms(school_id,title,alarm_time,repeat_days,fire_date,voice_text,snooze_minutes,speaker,play_count) VALUES(?,?,?,?,?,?,?,?,?)', [activeSchoolId(),x.title.trim(),x.alarmTime,x.repeatDays||'',x.repeatDays?'':localDate(scheduled),x.voiceText||x.title,+x.snoozeMinutes||5,x.speaker||'',Math.min(30,Math.max(1,Math.round(+x.playCount)||1))]);
  });
  ipcMain.handle('alarm:snooze', (_, id, minutes) => {
    const alarm = db.prepare('SELECT * FROM alarms WHERE id=? AND school_id=?').get(id,activeSchoolId());
    if (!alarm) return;
    const next = new Date(Date.now() + Math.max(1,+minutes||5)*60000);
    return run('INSERT INTO alarms(school_id,title,alarm_time,fire_date,due_at,voice_text,enabled,snooze_minutes,speaker,play_count) VALUES(?,?,?,?,?,?,1,?,?,?)', [activeSchoolId(),`${alarm.title} (스누즈)`,next.toTimeString().slice(0,5),localDate(next),next.getTime(),alarm.voice_text,alarm.snooze_minutes,alarm.speaker||'',alarm.play_count||1]);
  });
  ipcMain.handle('school:save', (_, x) => {
    if (!x.name?.trim()) throw new Error('학교 이름을 입력하세요.');
    const tx = db.transaction(() => { run('UPDATE schools SET is_active=0'); run('INSERT INTO schools(name,office_code,school_code,is_active) VALUES(?,?,?,1)', [x.name.trim(),x.officeCode||'',x.schoolCode||'']); });
    tx(); return all('SELECT * FROM schools ORDER BY is_active DESC,name');
  });
  ipcMain.handle('school:activate', (_, id) => {
    if (!db.prepare('SELECT id FROM schools WHERE id=?').get(id)) throw new Error('학교를 찾을 수 없습니다.');
    db.transaction(()=>{run('UPDATE schools SET is_active=0');run('UPDATE schools SET is_active=1 WHERE id=?',[id])})();
    return bootstrap();
  });
  ipcMain.handle('school:delete', (_, id) => {
    const sid = Number(id), school = db.prepare('SELECT id,is_active FROM schools WHERE id=?').get(sid);
    if (!school) throw new Error('학교를 찾을 수 없습니다.');
    if (db.prepare('SELECT COUNT(*) AS n FROM schools').get().n < 2) throw new Error('학교가 하나뿐이라 지울 수 없어요.');
    if (school.is_active) throw new Error('지금 사용 중인 학교는 지울 수 없어요. 다른 학교로 바꾼 뒤 지워 주세요.');
    const suffix = '_' + sid;
    db.transaction(() => {
      for (const table of ['record_attachments','records','tasks','schedule','memos','alarms','budget_plans','budget_categories','web_links','accounts','school_periods']) run(`DELETE FROM ${table} WHERE school_id=?`, [sid]);
      run('DELETE FROM settings WHERE length(key)>? AND substr(key,-?)=?', [suffix.length, suffix.length, suffix]);
      run('DELETE FROM schools WHERE id=?', [sid]);
    })();
    return all('SELECT * FROM schools ORDER BY is_active DESC,name');
  });
  const normalizeLink = raw => {
    let text = String(raw || '').trim();
    if (!text) throw new Error('주소를 입력하세요.');
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text.replace(/^\/+/, '');
    let url; try { url = new URL(text); } catch { throw new Error('올바른 주소를 입력하세요. (예: naver.com)'); }
    if (!['http:','https:'].includes(url.protocol)) throw new Error('http 또는 https 주소만 등록할 수 있습니다.');
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') throw new Error('올바른 주소를 입력하세요. (예: naver.com)');
    return url;
  };
  const linkFields = x => { const url = normalizeLink(x?.url); return { url: url.toString(), name: String(x?.name || '').trim().slice(0, 80) || url.hostname.replace(/^www\./, ''), icon: [...String(x?.icon || '🔗')].slice(0, 4).join('') || '🔗', showHome: x?.showHome === false || x?.showHome === 0 ? 0 : 1, browser: ['chrome', 'edge'].includes(x?.browser) ? x.browser : '' }; };
  ipcMain.handle('link:list', () => all('SELECT id,name,url,icon,show_home,browser FROM web_links WHERE school_id=? ORDER BY sort_order,name', [activeSchoolId()]));
  ipcMain.handle('link:save', (_, x) => { const f = linkFields(x); return run('INSERT INTO web_links(school_id,name,url,icon,show_home,browser) VALUES(?,?,?,?,?,?)', [activeSchoolId(), f.name, f.url, f.icon, f.showHome, f.browser]); });
  ipcMain.handle('link:update', (_, x) => { const f = linkFields(x); return run('UPDATE web_links SET name=?,url=?,icon=?,show_home=?,browser=? WHERE id=? AND school_id=?', [f.name, f.url, f.icon, f.showHome, f.browser, Number(x?.id), activeSchoolId()]); });
  ipcMain.handle('link:delete', (_, id) => run('DELETE FROM web_links WHERE id=? AND school_id=?', [Number(id), activeSchoolId()]));
  ipcMain.handle('lost:state', () => lostState());
  ipcMain.handle('lost:save', async (_, x) => { const url = lostCheckUrl(x?.url), sheet = String(x?.sheet || '').trim() ? normalizeLink(x.sheet).toString() : ''; const r = await lostFetch(url); lostPut({ url, sheet, ...r }); lostError = ''; lostCheckedAt = new Date().toISOString(); return lostState(); });
  ipcMain.handle('lost:sync', () => lostSync());
  ipcMain.handle('lost:clear', () => { run('DELETE FROM settings WHERE key=?', ['lost_alert']); lostError = ''; lostCheckedAt = ''; return lostState(); });
  ipcMain.handle('lost:clip', () => { const t = String(clipboard.readText() || '').trim().slice(0, 500); const url = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec(\?[\w=&%-]*)?$/.exec(t)?.[0] || ''; const sheet = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/[\w-]{20,}[^\s]*$/.exec(t)?.[0] || ''; return { url, sheet }; });
  ipcMain.handle('lost:open', () => { const s = lostGet()?.sheet; if (!s) throw new Error('분실 목록 시트 주소를 아직 넣지 않았어요.'); return openExternalUrl(s, 'chrome'); });
  ipcMain.handle('gcal:state', () => gcalState());
  ipcMain.handle('gcal:save', async (_, raw) => { const url = ical.normalizeIcsUrl(raw); const data = await gcalFetch(url); putSetting('gcal_url', encrypt(url).toString('base64')); putSetting('gcal_cache', JSON.stringify(data)); gcalError = ''; return gcalState(); });
  ipcMain.handle('gcal:sync', () => gcalSync());
  ipcMain.handle('gcal:clear', () => { run('DELETE FROM settings WHERE key IN (?,?)', ['gcal_url', 'gcal_cache']); gcalError = ''; return gcalState(); });
  ipcMain.handle('external:open', (_, raw, browser) => openExternalUrl(raw, browser));
  ipcMain.handle('account:list', () => all('SELECT id,site_name,url,memo,updated_at FROM accounts WHERE school_id=? ORDER BY site_name', [activeSchoolId()]));
  ipcMain.handle('account:save', (_, x) => run('INSERT INTO accounts(school_id,site_name,url,encrypted_id,encrypted_password,memo) VALUES(?,?,?,?,?,?)', [activeSchoolId(),x.siteName.trim(),x.url||'',encrypt(x.userId),encrypt(x.password),x.memo||'']));
  ipcMain.handle('account:reveal', (_, id, field) => {
    if (!['encrypted_id','encrypted_password'].includes(field)) throw new Error('허용되지 않은 필드입니다.');
    requireUnlocked();
    const row = db.prepare(`SELECT ${field} value FROM accounts WHERE id=? AND school_id=?`).get(id,activeSchoolId());
    return decrypt(row?.value);
  });
  ipcMain.handle('neis:search', async (_, name) => {
    const url = new URL('https://open.neis.go.kr/hub/schoolInfo');
    url.search = new URLSearchParams({Type:'json',pIndex:'1',pSize:'30',SCHUL_NM:String(name).trim()});
    const res = await net.fetch(url.toString()); if (!res.ok) throw new Error(`NEIS 조회 실패 (${res.status})`); const json=await res.json();
    return json.schoolInfo?.[1]?.row || [];
  });
  // 아무 날짜의 급식: 없거나 오래됐으면 받아 오고(최대 3초 기다림) 저장된 걸 돌려줘요
  ipcMain.handle('neis:meal', async (_, date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('날짜를 확인하세요.');
    const school = neisSchool(); if (school) await ensureNeisDate(school, date);
    return mealRows(activeSchoolId(), date);
  });
  ipcMain.handle('neis:sync', async (_, date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('날짜를 확인하세요.');
    const out = await neisSyncDate(date);
    neisAcademic(true).catch(() => {});
    return out;
  });
  ipcMain.handle('neis:academicState', () => academicState());
  ipcMain.handle('neis:academicSync', () => neisAcademic(true));
  ipcMain.handle('neis:academicSet', (_, on) => { putSetting('neis_academic_on', on ? 'true' : 'false'); if (on) neisAcademic().catch(() => {}); return academicState(); });

  /* 위젯·아이콘 모드 */
  ipcMain.handle('mini:summary', () => miniSummary());
  ipcMain.handle('ext:info', () => extInfo());
  ipcMain.handle('ext:import', async e => {
    const owner = BrowserWindow.fromWebContents(e.sender) || undefined;
    const opts = { title: '내선번호 파일 고르기', properties: ['openFile'], filters: [{ name: '엑셀·CSV', extensions: ['xlsx', 'csv', 'xls', 'txt'] }] };
    const r = owner ? await dialog.showOpenDialog(owner, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths[0]) return { ...extInfo(), canceled: true };
    const file = r.filePaths[0], stat = fs.statSync(file);
    if (stat.size > 20 * 1024 * 1024) throw new Error('파일이 너무 커요(20MB까지).');
    const entries = extDir.parseDirectory(fs.readFileSync(file), path.basename(file));
    putSetting('ext_directory', JSON.stringify({ file: path.basename(file), importedAt: today(), entries }));
    return extInfo();
  });
  ipcMain.handle('ext:lookup', (_, q) => { const v = extData(); return { count: v.entries.length, ...extDir.lookup(v.entries, String(q || '').slice(0, 80)) }; });
  ipcMain.handle('quickclass:add', (_, x) => addExtraClass(x));
  ipcMain.handle('quickclass:parse', (_, text) => quickClass.parseExtraClass(String(text || '').slice(0, 120), today()));
  ipcMain.handle('ask:local', (_, q) => askLocal(q));
  ipcMain.handle('training:summary', (_, year) => { requireUnlocked(); const y = /^\d{4}$/.test(String(year)) ? String(year) : today().slice(0, 4); return { ...trainingLib.yearSummary(trainingRows(), y, today()), line: trainingLib.summaryLine(trainingLib.yearSummary(trainingRows(), y, today())) }; });
  // 내선번호 엑셀 양식(이름·부서·업무·직책·학년반·내선번호)을 원하는 곳에 저장해요
  ipcMain.handle('ext:template', async e => {
    const owner = BrowserWindow.fromWebContents(e.sender) || undefined;
    const opts = { title: '내선번호 양식 저장', defaultPath: path.join(app.getPath('documents'), '내선번호_양식.xlsx'), buttonLabel: '양식 저장', filters: [{ name: '엑셀', extensions: ['xlsx'] }] };
    const r = owner ? await dialog.showSaveDialog(owner, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return { canceled: true };
    const dest = /\.xlsx$/i.test(r.filePath) ? r.filePath : r.filePath + '.xlsx';
    fs.writeFileSync(dest, fs.readFileSync(path.join(__dirname, '../assets/ext-template.xlsx')));
    shell.showItemInFolder(dest);
    return { saved: true, file: path.basename(dest) };
  });
  ipcMain.handle('ext:clear', () => { run('DELETE FROM settings WHERE key=?', ['ext_directory']); return extInfo(); });
  // 겹친 격주 수업 정리: 고른 수업(id)은 그 날짜가 있는 주의 차례로, 같은 요일·교시의 나머지는 다른 주 차례로 바꿔요
  ipcMain.handle('timetable:pickWeek', (_, id, date) => {
    if (appLocked()) throw new Error('PIN 잠금을 먼저 풀어 주세요.');
    const sid = activeSchoolId(), day = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : today();
    const rows = all("SELECT * FROM records WHERE school_id=? AND module='classes' AND section='시간표'", [sid]);
    if (!rows.some(r => r.id === Number(id))) throw new Error('수업을 찾지 못했어요.');
    let rotation = all("SELECT * FROM records WHERE school_id=? AND module='rotation' AND section='격주' ORDER BY id", [sid]);
    if (!rotation.length) {   // 격주 기준이 아직 없으면 오늘이 있는 주를 1주로 정해 둬요(앱 화면과 같은 규칙)
      const d = new Date(`${today()}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      run("INSERT INTO records(school_id,module,section,title,record_date,content,details) VALUES(?,?,?,?,?,?,?)", [sid, 'rotation', '격주', '격주 기준', localDate(d), '', '{}']);
      rotation = all("SELECT * FROM records WHERE school_id=? AND module='rotation' AND section='격주' ORDER BY id", [sid]);
    }
    const plan = todayLib.pickWeekPlan(rows, Number(id), todayLib.rotationType(rotation, day, today()));
    for (const u of plan) {
      const r = rows.find(x => x.id === u.id); let v = {}; try { v = JSON.parse(r.details || '{}') || {}; } catch {}
      run('UPDATE records SET details=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', [JSON.stringify({ ...v, week: u.week }), u.id]);
    }
    views?.refreshMini();
    return { changed: plan.length };
  });

  /* PIN 잠금 */
  ipcMain.handle('lock:state', () => lockState());
  ipcMain.handle('lock:unlock', (_, pin) => {
    const c = lockConfig(); if (!c) { unlocked = true; return lockState(); }
    const wait = lockGate.wait(); if (wait) throw new Error(`여러 번 틀렸어요. ${wait}초 뒤에 다시 해 주세요.`);
    if (!pinLock.verifyPin(pin, c)) { lockGate.fail(); throw new Error('PIN이 맞지 않아요.'); }
    lockGate.ok(); unlocked = true; broadcastLock(); setTimeout(maybeBriefs, 800); return lockState();
  });
  ipcMain.handle('lock:lock', () => lockNow());
  ipcMain.handle('lock:set', (_, x) => {
    const current = lockConfig();
    if (current && !unlocked) throw new Error('PIN 잠금을 먼저 풀어 주세요.');
    const scope = x?.scope === 'app' ? 'app' : 'areas', areas = pinLock.cleanAreas(x?.areas);
    const idleMinutes = pinLock.IDLE.includes(Number(x?.idleMinutes)) ? Number(x.idleMinutes) : 0;
    let saved;
    if (x?.pin !== undefined && x?.pin !== '') saved = pinLock.hashPin(pinLock.checkPinFormat(x.pin));
    else if (current) saved = { salt: current.salt, hash: current.hash };
    else throw new Error('새 PIN을 입력하세요.');
    putSetting('pin_lock', JSON.stringify({ ...saved, scope, areas, idleMinutes }));
    unlocked = true; broadcastLock(); return lockState();
  });
  ipcMain.handle('lock:disable', (_, pin) => {
    const c = lockConfig(); if (!c) return lockState();
    if (!pinLock.verifyPin(pin, c)) { lockGate.fail(); throw new Error('PIN이 맞지 않아요.'); }
    run('DELETE FROM settings WHERE key=?', ['pin_lock']); unlocked = true; broadcastLock(); return lockState();
  });

  /* 도구: QR 코드 */
  const qrText = raw => { const t = String(raw ?? '').trim(); if (!t || t.length > 1200) throw new Error('QR 코드에 넣을 글을 1~1200자로 적어 주세요.'); return t; };
  ipcMain.handle('qr:svg', async (_, raw) => require('qrcode').toString(qrText(raw), { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } }));
  ipcMain.handle('qr:save', async (_, raw, name) => {
    const png = await require('qrcode').toBuffer(qrText(raw), { type: 'png', width: 768, margin: 2, errorCorrectionLevel: 'M' });
    const base = String(name || 'QR코드').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().slice(0, 60) || 'QR코드';
    const chosen = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `${base}.png`), filters: [{ name: 'PNG 이미지', extensions: ['png'] }] });
    if (chosen.canceled || !chosen.filePath) return '';
    fs.writeFileSync(chosen.filePath, png); return chosen.filePath;
  });
  ipcMain.handle('qr:copy', async (_, raw) => { const png = await require('qrcode').toBuffer(qrText(raw), { type: 'png', width: 512, margin: 2 }); clipboard.writeImage(nativeImage.createFromBuffer(png)); return true; });
  const loginPath = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  ipcMain.handle('window:get', () => windowTop());
  ipcMain.handle('window:set', (_, patch) => {const next={...windowTop()};if(patch&&typeof patch.top==='boolean')next.top=patch.top;if(patch&&Number.isFinite(patch.opacity))next.opacity=Math.min(1,Math.max(0.3,patch.opacity));putSetting('window_top',JSON.stringify(next));applyWindowTop();return next});
  ipcMain.handle('settings:autoLaunchState', () => app.getLoginItemSettings({path:loginPath()}).openAtLogin);
  ipcMain.handle('settings:autoLaunch', (_, enabled) => {
    app.setLoginItemSettings({openAtLogin:!!enabled,path:loginPath()});
    return app.getLoginItemSettings({path:loginPath()}).openAtLogin;
  });
  ipcMain.handle('updates:state', () => updater.state());
  ipcMain.handle('updates:configure', (_, settings) => updater.configure(settings));
  ipcMain.handle('updates:check', () => updater.check());
  ipcMain.handle('updates:download', () => updater.download());
  ipcMain.handle('updates:install', () => updater.install());
  ipcMain.handle('backup:create', (_, password) => {
    requireUnlocked();
    const file=path.join(app.getPath('documents'),`교무수첩-백업-${today()}.ltpbak`);
    fs.writeFileSync(file,makeEncryptedBackup(password)); return file;
  });
  let pendingRestoreFile=null;
  ipcMain.handle('backup:pick', async () => {
    const picked=await dialog.showOpenDialog(win,{title:'복원할 백업 파일',defaultPath:app.getPath('documents'),filters:[{name:'교무수첩 암호화 백업',extensions:['ltpbak']}],properties:['openFile']});
    if(picked.canceled||!picked.filePaths[0])return null;
    pendingRestoreFile=picked.filePaths[0];return path.basename(pendingRestoreFile);
  });
  ipcMain.handle('backup:restore', async (_, password) => {
    requireUnlocked();
    if(!pendingRestoreFile)throw new Error('먼저 복원할 백업 파일을 선택하세요.');
    const bytes=fs.readFileSync(pendingRestoreFile),dbPath=path.join(app.getPath('userData'),'planner.sqlite');
    decryptBackup(bytes,String(password||''));                      // wrong password / foreign file fail here, before the live database is touched
    clearInterval(alarmTimer);try{db.pragma('wal_checkpoint(TRUNCATE)')}catch{}db.close();
    let result;
    try{result=restoreDatabaseFile({bytes,password:String(password),dbPath,backupDir:path.join(app.getPath('userData'),'backups')})}
    catch(error){db=openDatabase(dbPath);alarmTimer=setInterval(checkAlarms,15000);throw error}
    pendingRestoreFile=null;
    app.relaunch({execPath:process.env.PORTABLE_EXECUTABLE_FILE||process.execPath});
    setTimeout(()=>app.exit(0),400);
    return {safetyCopy:result.safetyCopy};
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
app.on('second-instance', () => {
  if (!win || win.isDestroyed()) return;
  views.setMode('full');
});
app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('kr.school.librarian.planner');
  Menu.setApplicationMenu(null);
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = new URL(details.url);
    const allowedOrigins=['https://open.neis.go.kr','https://api.open-meteo.com','https://geocoding-api.open-meteo.com','https://air-quality-api.open-meteo.com','https://texttospeech.googleapis.com','https://translate.google.com','https://calendar.google.com','https://script.google.com','https://script.googleusercontent.com']   // 분실 신고 알림(Apps Script 주소는 googleusercontent로 넘어가요);
    // The update server (e.g. GitHub) must be reachable, otherwise automatic updates are blocked as ERR_BLOCKED_BY_CLIENT.
    let allowed = ['file:', 'data:'].includes(url.protocol) || allowedOrigins.includes(url.origin);
    if (!allowed && url.protocol === 'https:') { try { allowed = updateOrigins(updater?.state().url).has(url.origin); } catch {} }
    callback({ cancel: !allowed });
  });
  const dbPath=path.join(app.getPath('userData'),'planner.sqlite'); fs.mkdirSync(path.dirname(dbPath),{recursive:true}); db=openDatabase(dbPath);
  updater=createUpdater(db,status=>win?.webContents.send('updates:status',status));
  views=createViews({ app, getMain: () => win, setting, putSetting, preload: path.join(__dirname, 'preload.js'), rendererDir: path.join(__dirname, '../renderer'), scriptDir: () => app.isPackaged ? path.join(process.resourcesPath, 'audio') : path.join(__dirname, '../native/audio'), holidays: () => new Set((academicCache()?.rows || []).filter(r => isHolidayTitle(r.title)).map(r => r.date)) });
  views.register(ipcMain);
  unlocked = !lockConfig();
  setInterval(checkIdleLock, 30000).unref(); powerMonitor.on('lock-screen', () => { if (lockConfig()) lockNow(); });
  setTimeout(() => neisAcademic().catch(() => {}), 6000); setInterval(() => neisAcademic().catch(() => {}), 6 * 3600e3).unref();
  registerIpc(); createWindow(); createTray();
  // 캐릭터 보이기/숨기기 단축키 (다른 프로그램이 이미 쓰고 있으면 조용히 넘어가요)
  try { globalShortcut.register('CommandOrControl+Alt+K', () => views.togglePets()); } catch {}
  // 컴퓨터를 켜서(앱 시작) · 잠금을 풀어서 · 절전에서 돌아와서 화면을 보면 오늘 일정 브리핑
  setTimeout(maybeBriefs, 6000); setInterval(checkClassSoon, 20000); setTimeout(checkClassSoon, 8000);
  powerMonitor.on('unlock-screen', () => setTimeout(maybeBriefs, 2500));
  powerMonitor.on('resume', () => setTimeout(maybeBriefs, 4000)); setTimeout(() => gcalSync().catch(() => {}), 4000); setTimeout(seedSharedLinks, 3000); setTimeout(() => lostSync().catch(() => {}), 10000); setInterval(() => lostSync().catch(() => {}), 3 * 60 * 1000).unref(); setInterval(() => gcalSync().catch(() => {}), 10 * 60 * 1000); alarmTimer=setInterval(checkAlarms,15000); powerMonitor.on('resume',checkAlarms); checkAlarms();
  win.webContents.once('did-finish-load',()=>setTimeout(()=>updater.check(),15000));
  setInterval(()=>updater.check(),60*60*1000).unref();
});
app.on('activate', () => { if (win) views.setMode('full'); else createWindow(); });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} });
app.on('before-quit', event => { app.isQuitting=true; if (updater?.needsFreshen()) { event.preventDefault(); updater.freshen().finally(() => app.quit()); return; } views?.stop(); clearInterval(alarmTimer); db?.close(); try{fs.rmSync(path.join(app.getPath('userData'),'opened-attachments'),{recursive:true,force:true})}catch{} });
app.on('window-all-closed', () => { if (process.platform !== 'win32') app.quit(); });
}
