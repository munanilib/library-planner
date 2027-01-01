// 퇴근 카운트다운 타이머 창과 퇴근·야근 이벤트 진행(아이콘 모드에서만 보여요)
// - 타이머 창: 카드 부분만 마우스를 받고 나머지(효과 자리)는 클릭이 통과해요. 카드를 끌어 옮길 수 있어요.
// - 타이머 카드 윗변은 캐릭터 발판(pets.setAfterwork의 rect). 참여 캐릭터만 올라가요.
// - 퇴근하기 버튼은 이벤트만 끝내요(컴퓨터·프로그램을 끄지 않아요).
const { BrowserWindow, screen } = require('electron');
const path = require('path');
const core = require('./afterwork-core');

const HEAD = 170, SIDE = 60;   // 카드 위·옆 효과 자리(px)

function createAfterwork({ prefs, savePrefs, pets, rendererDir, preload, holidays = () => new Set() }) {
  let win = null, ev = null, test = null, timer = null, hitTimer = null, lastSent = '', cardInWin = null, saveT = null, hit = null;
  const alive = w => w && !w.isDestroyed();
  const aw = () => prefs().afterwork;
  const charIds = () => pets.manifest.characters.map(c => c.id);
  const petSize = () => prefs().pet.size;

  // 카드 크기: 참여 캐릭터가 겹치지 않게 넓혀요
  // 카드는 작게: 참여 캐릭터 수만큼만 넓혀요
  function cardSize(n) { const a = aw(), s = a.timer.scale, w = Math.round(Math.max(170 * s, n * petSize() * 0.66 + 20)); return { w, h: Math.round(90 * s), font: s }; }
  function defaultPos(c) { const a = screen.getPrimaryDisplay().workArea; return { x: a.x + a.width - c.w - 40, y: a.y + a.height - c.h }; }
  function cardPos(c) {
    const t = aw().timer;
    if (t.x !== null && t.y !== null && screen.getAllDisplays().some(d => { const a = d.workArea; return t.x + c.w > a.x + 20 && t.x < a.x + a.width - 20 && t.y >= a.y - 10 && t.y + c.h <= a.y + a.height + 10; })) return { x: t.x, y: t.y };
    return defaultPos(c);
  }
  function makeWin(c) {
    const p = cardPos(c);
    win = new BrowserWindow({ x: p.x - SIDE, y: p.y - HEAD, width: c.w + SIDE * 2, height: c.h + HEAD, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, focusable: false, show: false, title: '퇴근 타이머', backgroundColor: '#00000000', webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true } });
    win.setAlwaysOnTop(true, 'floating');
    win.setIgnoreMouseEvents(true, { forward: true }); hit = false;
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', e => e.preventDefault());
    win.loadFile(path.join(rendererDir, 'afterwork.html'));
    win.webContents.once('did-finish-load', () => { lastSent = ''; push(true); });
    win.on('move', () => pets.setTimerRect(rect()));
    win.on('moved', () => { clearTimeout(saveT); saveT = setTimeout(savePos, 300); });
    win.on('closed', () => { win = null; });
  }
  function rect() {
    if (!alive(win)) return null;
    const b = win.getBounds(), c = cardInWin || { x: SIDE, y: HEAD, w: b.width - SIDE * 2, h: b.height - HEAD };
    return { left: b.x + c.x, top: b.y + c.y, right: b.x + c.x + c.w, bottom: b.y + c.y + c.h };
  }
  function savePos() {
    const r = rect(); if (!r) return;
    const all = prefs(); all.afterwork.timer = { ...all.afterwork.timer, x: Math.round(r.left), y: Math.round(r.top) }; savePrefs(all);
  }
  // 카드 위에 커서가 있을 때만 마우스를 받아요(그 밖은 아래 프로그램으로 통과)
  function hitTest() {
    if (!alive(win) || !win.isVisible()) return;
    const r = rect(), cur = screen.getCursorScreenPoint();
    const over = !!r && cur.x >= r.left && cur.x < r.right && cur.y >= r.top && cur.y < r.bottom;
    if (over !== hit) { hit = over; win.setIgnoreMouseEvents(!over, { forward: true }); }
  }

  /* ---- 오늘 이벤트 ---- */
  function current(now) {
    if (test) return test.ev;
    const a = aw(), t = core.todayTarget(a, now, holidays());
    if (!t || a.done === t.eventId) { ev = null; return null; }
    if (!ev || ev.eventId !== t.eventId) ev = new core.LeaveEvent(t.target, t.eventId);
    if (ev.clickedAt === null) ev.target = t.target;     // 설정을 바꾸면 바로 반영
    return ev;
  }
  function participants(evNow) { return core.pickParticipants(aw(), evNow.eventId, [...new Set(prefs().pet.list.map(e => e.character))], charIds()); }
  function finish(evNow) {
    const a = aw();
    if (a.after === 'hide' && !test) {   // 미리보기는 숨기지 않아요
      const own = prefs().pet.list.filter(e => participants(evNow).includes(e.character)).map(e => e.id);
      if (own.length) { const all = prefs(); all.afterwork.hidden = { until: core.nextStart(a, Date.now(), holidays()), ids: own }; savePrefs(all); }
    }
    test = null; ev = null;
    pets.setAfterwork(null); pets.sync();
    if (alive(win)) win.hide();
  }
  function push(force) {
    const now = Date.now();
    const a = aw(), cur = current(now);
    // 다음 출근 시각이 되면 숨겼던 캐릭터를 다시 불러요
    if (a.hidden && a.hidden.until <= now) { const all = prefs(); all.afterwork.hidden = null; savePrefs(all); pets.sync(); }
    if (!cur) { if (alive(win) && win.isVisible()) { win.hide(); pets.setAfterwork(null); } return; }
    cur.celebrateMs = a.celebrateSec * 1000; cur.overtime = a.overtime;
    const st = cur.state(now);
    if (st.finished || st.phase === 'hidden') { if (st.finished) finish(cur); else if (alive(win) && win.isVisible()) { win.hide(); pets.setAfterwork(null); } return; }
    const show = pets.isVisible() && !pets.isPresenting();
    const chars = participants(cur), c = cardSize(Math.max(1, chars.length));
    if (!alive(win)) makeWin(c);
    const b = win.getBounds(), want = { width: c.w + SIDE * 2, height: c.h + HEAD };
    if (b.width !== want.width || b.height !== want.height) { win.setBounds({ x: b.x - Math.round((want.width - b.width) / 2), y: b.y + b.height - want.height, ...want }); }
    cardInWin = { x: SIDE, y: HEAD, w: c.w, h: c.h };
    if (show && !win.isVisible()) { win.showInactive(); win.setOpacity(a.timer.opacity); pets.raise(); }
    if (!show && win.isVisible()) win.hide();
    win.setOpacity(a.timer.opacity);
    if (win.isVisible()) { win.setAlwaysOnTop(true, 'floating'); win.moveTop(); pets.raise(); }   // 항상 맨 위(다른 창을 눌러도 다시 위로), 캐릭터는 그보다 위
    pets.setAfterwork(show ? { phase: st.phase, rect: rect(), chars, eventMs: st.eventMs, celebrateMs: cur.celebrateMs, speech: a.speech } : null);
    const msg = { ...st, label: labelFor(st.phase), test: !!test, effects: a.effects, level: a.effectLevel, sound: a.sound, scale: c.font, card: c, head: HEAD, side: SIDE, n: chars.length, celebrateMs: cur.celebrateMs };
    const key = JSON.stringify(msg);
    if (force || key !== lastSent) { lastSent = key; win.webContents.send('aw:state', msg); }
  }
  const labelFor = p => ({ overtime: '야근 중', ready: '퇴근 시간!', impatient: '퇴근 시간 지났어요', pout: '퇴근 시간 지났어요', relief: '퇴근이다!', celebrate: '퇴근이다!', exit: '오늘도 고생하셨습니다!' }[p] || '퇴근까지');
  function click() {
    const cur = current(Date.now()); if (!cur || !cur.click(Date.now())) return false;
    if (!test) { const all = prefs(); all.afterwork.done = cur.eventId; savePrefs(all); }   // 같은 날 다시 안 나와요(앱을 다시 켜도)
    push(true); return true;
  }
  // 설정 화면 미리보기: 실제 퇴근 시각을 기다리지 않고 단계 바로 보기(기록은 남기지 않아요)
  const TESTS = { before60: 3600e3 - 1000, before10s: 10500, button: 0, ot1: -61e3, ot3: -181e3, ot5: -301e3, relief: -302e3 };
  function runTest(kind) {
    start();
    if (kind === 'stop') { if (test) finish(test.ev); return true; }
    if (!(kind in TESTS)) throw new Error('알 수 없는 미리보기예요.');
    const now = Date.now();
    test = { ev: new core.LeaveEvent(now + TESTS[kind], 'test-' + now) };
    if (kind === 'relief') setTimeout(() => { if (test) { test.ev.click(Date.now()); push(true); } }, 2500);
    push(true); return true;
  }

  function tick() { try { push(); } catch (err) { console.error('퇴근 타이머', err); } }
  function start() { if (!timer) { timer = setInterval(tick, 1000); hitTimer = setInterval(hitTest, 80); } push(true); }
  function stop() { clearInterval(timer); clearInterval(hitTimer); timer = hitTimer = null; if (alive(win)) win.destroy(); }
  const hiddenPets = () => { const h = aw().hidden; return new Set(h && h.until > Date.now() ? h.ids : []); };

  function register(ipcMain) {
    ipcMain.handle('aw:click', () => click());
    ipcMain.handle('aw:test', (_, kind) => runTest(String(kind)));
    ipcMain.handle('aw:clips', (_, id) => { const c = pets.manifest.characters.find(x => x.id === id); if (!c) return null; return { id: c.id, name: c.name, frame: c.frame, style: c.style, clips: Object.fromEntries(Object.entries(c.clips).filter(([k]) => /^(off|ot)_/.test(k)).map(([k, v]) => [k, { file: `pets3/${c.id}/${v.file}`, cols: v.cols, n: v.n, dur: v.dur, name: v.name }])) }; });
    ipcMain.handle('aw:resetPos', () => { const all = prefs(); all.afterwork.timer = { ...all.afterwork.timer, x: null, y: null }; savePrefs(all); if (alive(win)) { const c = cardSize(1), p = defaultPos(c); const b = win.getBounds(); win.setBounds({ x: p.x - SIDE, y: p.y + c.h - b.height, width: b.width, height: b.height }); pets.setTimerRect(rect()); } return true; });
  }
  // 아이콘 모드를 다시 켜면 퇴장했던 캐릭터도 바로 돌아와요
  function unhide() { if (!aw().hidden) return; const all = prefs(); all.afterwork.hidden = null; savePrefs(all); pets.sync(); }
  return { register, start, stop, push, hiddenPets, unhide, isTest: () => !!test };
}

module.exports = { createAfterwork };
