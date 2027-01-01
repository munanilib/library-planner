// 바탕화면 캐릭터 V3 관리: 엔진(pet-engine) 하나가 모든 캐릭터를 움직이고, 캐릭터마다 투명 창 하나가 그림만 그려요.
// 실제 프로그램 창은 world.ps1이 읽기만 해요(창을 옮기거나 바꾸지 않아요).
const { BrowserWindow, screen, Menu, powerMonitor, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { createEngine } = require('./pet-engine');
const toPdf = require('./topdf');
const imageTools = require('./imagetools');
const { MAX_PETS, randomCharacter, nextPetId } = require('./pet-prefs');

const BUBBLE = 210;    // 캐릭터 위 말풍선 자리(px). 급식 메뉴 전체가 들어가게

function createPets({ app, rendererDir, preload, prefs, savePrefs, setMode, onPrefs, scriptDir, hiddenPets = () => new Set(), briefLog = null }) {
  const manifest = JSON.parse(fs.readFileSync(path.join(rendererDir, 'pets3', 'manifest.json'), 'utf8'));
  const chars = Object.fromEntries(manifest.characters.map(c => [c.id, c]));
  const ids = manifest.characters.map(c => c.id);
  const engine = createEngine({ chars });
  const wins = new Map();          // 펫 id → { win, last, frameKey }
  let visible = false, presenting = false, tick = null, lastTick = 0, world = null, rawWins = [], randomized = false, saveTimer = null;
  let panel = null, panelFor = null, drag = null;
  // 캐릭터 창 하나로 브리핑(확인 버튼)과 질문(입력칸)을 같이 해요. panelMode: 'home' | 'brief'
  let panelMode = 'home', briefs = [], panelHold = false, panelShownAt = 0, panelLastSize = null, panelWant = false;   // panelWant: 클릭(또는 메뉴)·브리핑으로 띄우라고 했을 때만 true. 숨은 창이 1분마다 다시 그리며 크기를 알려 와도 저절로 뜨지 않게 해요   // panelHold: 파일 고르는 창이 떠 있는 동안 캐릭터 창을 닫지 않아요
  const inside = new Set();
  // 퇴근 이벤트: 타이머 발판(화면 좌표), 이벤트 때만 잠깐 부른 캐릭터
  let timerRect = null, awExtra = [], awState = null;
  const petList = () => { const hid = hiddenPets(); return [...cfg().list.filter(e => !hid.has(e.id)), ...awExtra]; };
  const cfg = () => prefs().pet;
  const alive = w => w && !w.isDestroyed();
  const byEvent = e => { for (const [id, p] of wins) if (alive(p.win) && p.win.webContents === e.sender) return id; return null; };

  /* ---- 세상: 모니터 작업 영역 + 실제 창(읽기만) ---- */
  function areas() {
    const ds = cfg().range === 'primary' ? [screen.getPrimaryDisplay()] : screen.getAllDisplays();
    return ds.map(d => ({ left: d.workArea.x, top: d.workArea.y, right: d.workArea.x + d.workArea.width, bottom: d.workArea.y + d.workArea.height, screenTop: d.bounds.y })).sort((a, b) => a.left - b.left);
  }
  function applyWorld() {
    const as = areas(), inArea = w => as.some(a => w.right > a.left && w.left < a.right && w.bottom > a.top && w.top < a.bottom);
    const usable = w => !w.maximized && !as.some(a => w.top <= a.top + 6 || (w.left <= a.left + 4 && w.right >= a.right - 4));
    const timer = timerRect ? [{ ...timerRect, id: 'aw-timer', z: -1, aw: true }] : [];
    engine.setWorld({ areas: as, wins: [...timer, ...(cfg().climb ? rawWins.filter(w => inArea(w) && usable(w)) : [])] });
  }
  function startWorld() {
    if (world || process.platform !== 'win32') return;
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(scriptDir(), 'world.ps1'), '-ParentId', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    world = child; let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString(); const lines = buf.split(/\r?\n/); buf = lines.pop();
      const last = lines.filter(Boolean).pop(); if (!last) return;
      try {
        // 화면 픽셀 → DIP(배율 보정). 위에 있는 창부터 z=0,1,2…
        rawWins = JSON.parse(last).w.map(([id, l, t, r, b, max], z) => { const d = screen.screenToDipRect(null, { x: l, y: t, width: r - l, height: b - t }); return { id, left: d.x, top: d.y, right: d.x + d.width, bottom: d.y + d.height, z, maximized: !!max }; });
        applyWorld();
      } catch {}
    });
    child.once('exit', () => { if (world === child) world = null; });
  }
  const stopWorld = () => { if (world) { world.kill(); world = null; } rawWins = []; };

  /* ---- 캐릭터 창 ---- */
  const winSize = () => { const s = cfg().size; return { w: Math.max(s, 300), h: s + BUBBLE, s }; };
  function makeWin(id) {
    const { w, h } = winSize();
    const win = new BrowserWindow({ width: w, height: h, x: -9999, y: -9999, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, show: false, title: '교무수첩 캐릭터', backgroundColor: '#00000000', webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
    win.setIgnoreMouseEvents(true, { forward: true });
    win.setAlwaysOnTop(cfg().top, 'floating');
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', e => e.preventDefault());
    win.loadFile(path.join(rendererDir, 'pet.html'), { query: { id } });
    win.on('closed', () => { if (wins.get(id)?.win === win) wins.delete(id); });
    wins.set(id, { win, last: null, frameKey: '' });
  }
  function sync() {
    const c = cfg();
    engine.setPrefs({ size: c.size, speed: c.speed, mode: c.mode, activity: c.activity, mischief: c.mischief, climb: c.climb, interact: c.interact, follow: c.follow, autoMove: c.autoMove, animate: c.animate });
    const list = petList();
    engine.setPets(list);
    for (const [id, p] of wins) if (!list.some(e => e.id === id)) { if (alive(p.win)) p.win.destroy(); wins.delete(id); }
    for (const e of list) {
      if (!wins.has(e.id)) makeWin(e.id);
      const p = wins.get(e.id);
      p.win.setAlwaysOnTop(c.top, 'floating'); p.frameKey = ''; p.last = null;
      p.win.webContents.send('pet3:init', initFor(e.id));
    }
    applyWorld();
  }
  function initFor(id) {
    const pet = engine.pet(id), c = cfg(); if (!pet) return null;
    const ch = pet.c;
    return { id, leader: petList()[0]?.id === id, sound: c.sound, size: c.size, bubbles: prefs().pin.bubbles, mealAt: prefs().pin.mealAt, mode: c.mode,
      character: { id: ch.id, name: ch.name, style: ch.style, frame: ch.frame, clips: Object.fromEntries(Object.entries(ch.clips).map(([k, v]) => [k, { file: v.file, cols: v.cols, n: v.n, masks: v.masks }])) } };
  }

  /* ---- 한 틱: 엔진을 돌리고, 창 위치·프레임을 보내요 ---- */
  function frame() {
    const now = Date.now(), dt = Math.min(0.2, (now - lastTick) / 1000); lastTick = now;
    const cur = screen.getCursorScreenPoint();
    engine.cursor = cur;
    if (drag) engine.dragMove(drag, cur);
    const events = engine.step(dt);
    const { w, h, s } = winSize();
    for (const pose of engine.poses()) {
      const p = wins.get(pose.id); if (!p || !alive(p.win)) continue;
      if (pose.hidden) { if (p.win.isVisible()) p.win.hide(); continue; }
      if (!p.win.isVisible() && !presenting) p.win.showInactive();
      const x = Math.round(pose.x - pose.anchor[0] * pose.scale - (w - s) / 2), y = Math.round(pose.y - pose.anchor[1] * pose.scale - (h - s));
      if (!p.last || p.last.x !== x || p.last.y !== y) { p.win.setBounds({ x, y, width: w, height: h }); p.last = { x, y }; }
      const mask = pose.mask ? { left: pose.mask.left - x, top: pose.mask.top - y, right: pose.mask.right - x, bottom: pose.mask.bottom - y } : null;
      const key = `${pose.clip}|${pose.index}|${pose.flip}|${mask ? Object.values(mask).map(Math.round).join(',') : ''}`;
      if (key !== p.frameKey) { p.frameKey = key; p.win.webContents.send('pet3:frame', { clip: pose.clip, index: pose.index, flip: pose.flip, mask, state: pose.state }); }
      // 클릭 통과: 커서가 이 창 안에 있을 때만 창에 알려 주고, 창이 불투명한 픽셀인지 판단해요
      const isIn = cur.x >= x && cur.y >= y && cur.x < x + w && cur.y < y + h;
      if (isIn) { inside.add(pose.id); p.win.webContents.send('pet:cursor', { x: cur.x - x, y: cur.y - y }); }
      else if (inside.has(pose.id)) { inside.delete(pose.id); p.win.webContents.send('pet:cursor', null); }
    }
    for (const ev of events) { const p = wins.get(ev.id); if (p && alive(p.win)) p.win.webContents.send('pet3:event', ev); }
    if (Math.floor(now / 5000) !== Math.floor((now - dt * 1000) / 5000)) savePositions();
  }
  function startTick() { if (tick) return; lastTick = Date.now(); tick = setInterval(frame, 33); }
  function stopTick() { clearInterval(tick); tick = null; }

  /* ---- 보이기·숨기기 ---- */
  function show() {
    visible = true;
    const c = cfg();
    if (c.randomOnStart && !randomized) { randomized = true; const taken = []; update({ list: c.list.map(e => { const ch = randomCharacter(ids, taken); taken.push(ch); return { ...e, character: ch }; }) }); }
    sync(); startWorld();
    if (presenting) return;
    for (const p of wins.values()) if (alive(p.win)) p.win.showInactive();
    startTick();
  }
  function hide() {
    visible = false; stopTick(); stopWorld(); savePositions();
    for (const p of wins.values()) if (alive(p.win)) p.win.hide();
    if (alive(panel) && panelMode !== 'brief') hidePanel();   // 확인 안 한 브리핑 창은 남겨 둬요
  }
  // 전체 화면·발표 중에는 숨기고 멈춰요(CPU 아끼기)
  function setPresenting(on) {
    presenting = on;
    if (on) { stopTick(); for (const p of wins.values()) if (alive(p.win)) p.win.hide(); if (alive(panel)) { if (panelMode !== 'brief') panelWant = false; panel.hide(); } }
    else {
      if (visible) { for (const p of wins.values()) if (alive(p.win)) p.win.showInactive(); startTick(); }
      if (briefs.length) showBrief();                             // 발표 중에 쌓인 브리핑은 끝난 뒤에 보여 줘요
    }
  }
  // 장시간 업무: 50분 넘게 쉬지 않고 일하면(5분 넘게 자리 비우면 다시 세요) 캐릭터가 휴식을 권해요
  let workStart = Date.now();
  setInterval(() => {
    if (powerMonitor.getSystemIdleTime() >= 300) { workStart = Date.now(); return; }
    if (visible && !presenting && Date.now() - workStart >= 50 * 60e3) { workStart = Date.now(); brief({ key: 'break:' + Date.now(), title: '쉬어 갈 시간', lines: ['50분 넘게 일하셨어요. 잠깐 일어나서 기지개 켜고 물 한 잔 어때요? ☕'], kind: 'break', log: false }); }
  }, 60e3).unref();
  // 절전에서 돌아오면 시간이 크게 뛰지 않게 하고 세상을 다시 읽어요
  powerMonitor.on('resume', () => { lastTick = Date.now(); if (visible) { applyWorld(); startWorld(); } });
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, () => visible && applyWorld());

  /* ---- 설정 (자동 저장) ---- */
  function update(patch) {
    const all = prefs(); all.pet = { ...all.pet, ...patch };
    const saved = savePrefs(all);
    if (visible) sync();
    onPrefs?.(saved);
    return saved;
  }
  function savePositions() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const all = prefs();
      all.pet.list = all.pet.list.map(e => { const p = engine.pet(e.id); return p ? { ...e, x: Math.round(p.x), y: Math.round(p.y) } : e; });
      savePrefs(all);
    }, 500);
  }
  const addPet = character => { const c = cfg(); if (c.list.length >= MAX_PETS) return; update({ list: [...c.list, { id: nextPetId(c.list), character: character || randomCharacter(ids, c.list.map(e => e.character)) }] }); };
  const removePet = id => { const c = cfg(); if (c.list.length < 2) return; update({ list: c.list.filter(e => e.id !== id) }); };
  const setCharacter = (id, character) => { const c = cfg(); update({ list: c.list.map(e => e.id === id ? { ...e, character: character || randomCharacter(ids, c.list.map(x => x.character)) } : e) }); };

  /* ---- 캐릭터 창: 오늘 요약 + 물어보기(입력칸) + 브리핑(확인 버튼) ---- */
  function makePanel() {
    if (alive(panel)) return panel;
    panel = new BrowserWindow({ width: 340, height: 420, frame: false, transparent: true, resizable: false, skipTaskbar: true, show: false, minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, title: '캐릭터 창', backgroundColor: '#00000000', webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
    panel.setAlwaysOnTop(true, 'floating');
    panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    panel.webContents.on('will-navigate', e => e.preventDefault());
    // 다른 곳을 누르면 닫혀요. 단, 브리핑은 확인을 눌러야만 닫혀요.
    // 막 띄운 직후에는 캐릭터 창(클릭한 창)이나 메뉴가 포커스를 되가져가면서 blur가 와요. 그때는 닫지 않고 포커스를 다시 가져와요.
    panel.on('blur', () => {
      if (!alive(panel) || panelMode === 'brief' || panelHold) return;
      if (Date.now() - panelShownAt < 1200) { setTimeout(() => { if (alive(panel) && panel.isVisible()) panel.focus(); }, 60); return; }
      hidePanel();
    });
    panel.on('closed', () => { panel = null; });
    panel.loadFile(path.join(rendererDir, 'mini.html'), { query: { view: 'panel' } });
    return panel;
  }
  const leaderId = () => petList()[0]?.id || null;
  const panelState = () => ({ mode: panelMode, brief: panelMode === 'brief' ? briefs[0] || null : null, left: Math.max(0, briefs.length - 1), name: (engine.pet(panelFor) || engine.pet(leaderId()))?.c.name || '교무수첩', seen: briefLog ? briefLog.today() : [] });
  function sendPanel() { if (alive(panel)) panel.webContents.send('panel:state', panelState()); }
  function hidePanel() { panelWant = false; if (alive(panel)) panel.hide(); }
  function openPanel(id) {
    if (panelMode === 'brief' && briefs.length) { showBrief(); return; }   // 브리핑이 남아 있으면 그것부터
    panelFor = id || leaderId(); panelMode = 'home';
    panelWant = true;
    makePanel(); sendPanel(); panel.webContents.send('mini:refresh');
    ensureShown();
  }
  // 창 내용이 크기를 알려 오지 않아도(숨은 창이 그리기를 멈춘 경우 등) 잠시 뒤 마지막 크기로 띄워요
  function ensureShown() { setTimeout(() => { if (alive(panel) && panelWant && !panel.isVisible() && !presenting && (panelMode === 'brief' ? briefs.length : true)) placePanel(panelLastSize); }, 700); }
  function placePanel(size) {
    if (!alive(panel)) return;
    const pet = visible ? engine.pet(panelFor) : null;
    const w = Math.round(Math.min(380, Math.max(260, Number(size?.w) || 340)));
    let x, y, h;
    if (pet) {
      const area = engine.areaAt(pet.x);
      h = Math.round(Math.min(area.bottom - area.top - 16, Math.max(120, Number(size?.h) || 400)));
      const top = pet.y - pet.size;
      x = Math.round(Math.min(Math.max(pet.x - w / 2, area.left), area.right - w));
      y = Math.round(top - h - 8 >= area.top ? top - h - 8 : Math.min(pet.y + 8, area.bottom - h));
    } else {                                                       // 캐릭터가 안 보이면(큰 창·위젯 모드) 화면 오른쪽 아래에 띄워요
      const a = screen.getPrimaryDisplay().workArea;
      h = Math.round(Math.min(a.height - 16, Math.max(120, Number(size?.h) || 400)));
      x = a.x + a.width - w - 16; y = a.y + a.height - h - 16;
    }
    panel.setBounds({ x, y, width: w, height: h });
    if (!panelWant) return;                                        // 띄우라고 한 적 없으면(숨은 창이 다시 그린 것뿐이면) 안 띄워요
    if (!panel.isVisible() && !presenting) { panelShownAt = Date.now(); panel.show(); panel.focus(); }
  }
  // 브리핑: { key, title, lines:[...], kind, log } — 캐릭터가 달려와 반응하고, 확인 버튼이 있는 창으로 전해요.
  // 확인을 누르면 본 것으로 기록해요(log:false인 가벼운 안내는 기록하지 않아요).
  function brief(item) {
    const b = { key: String(item?.key || Date.now()), title: String(item?.title || '알림').slice(0, 60), lines: (Array.isArray(item?.lines) ? item.lines : [String(item?.text || '')]).map(x => String(x).slice(0, 300)).filter(Boolean).slice(0, 14), kind: String(item?.kind || ''), log: item?.log !== false, action: item?.action && typeof item.action === 'object' ? { type: String(item.action.type || ''), data: item.action.data ?? null, yes: String(item.action.yes || '예').slice(0, 20), no: String(item.action.no || '아니요').slice(0, 20) } : null };
    if (!b.lines.length) return false;
    if (briefs.some(x => x.key === b.key)) return true;            // 같은 브리핑은 한 번만
    if (b.log && briefLog?.seen(b.key)) return true;               // 오늘 이미 확인한 브리핑
    const again = b.kind === 'alarm' || /^(lost|class|sched|qc):/.test(b.key);   // 알람·수업·일정·분실 신고는 다시 와도 알려요
    b.sig = again ? '' : String(item?.sig || b.title + '\n' + b.lines.join('\n'));
    if (b.sig && briefLog?.said(b.sig)) return true;               // 한 번 한 말은 다시 안 해요
    briefs.push(b);
    if (visible && engine.pets.size) { const id = engine.alert(b.kind, ''), p = wins.get(id); panelFor = id; if (p && alive(p.win) && !presenting) p.win.showInactive(); }
    showBrief();
    return true;
  }
  function showBrief() {
    if (!briefs.length) return;
    panelMode = 'brief'; panelWant = true; if (!engine.pet(panelFor)) panelFor = leaderId();
    makePanel(); sendPanel();
    if (alive(panel) && !panel.webContents.isLoading() && !presenting) panel.webContents.send('mini:refresh');
    ensureShown();
  }
  function briefDone(key) {
    const i = briefs.findIndex(b => b.key === String(key)); if (i < 0) return panelState();
    const [b] = briefs.splice(i, 1);
    if (b.log) briefLog?.mark(b.key, b.title);
    if (b.sig) briefLog?.remember(b.sig);
    if (briefs.length) { sendPanel(); return panelState(); }
    panelMode = 'home';
    hidePanel();                                                  // 확인을 누르면 닫혀요. 큰 창은 캐릭터를 눌러야 열려요
    return panelState();
  }

  /* ---- 오른쪽 클릭 메뉴 ---- */
  const COMMON = [['read', '책 읽기'], ['look_around', '두리번거리기'], ['stretch_body', '기지개'], ['sleep_rest', '잠자기'], ['snooze', '꾸벅꾸벅 졸기'], ['dance', '춤추기'], ['cheer', '기뻐하기'], ['sad', '시무룩'], ['think', '생각하기'], ['greet', '인사하기']];
  function menuFor(id) {
    const c = cfg(), pet = engine.pet(id); if (!pet) return null;
    const ch = pet.c, special = (ch.behavior.special_actions || []).filter(k => ch.clips[k]);
    const doIt = (k, label) => ({ label, click: () => engine.command(id, k) });
    const radio = (items, cur, set) => items.map(([label, v]) => ({ label, type: 'radio', checked: cur === v, click: () => set(v) }));
    const check = (label, key) => ({ label, type: 'checkbox', checked: !!c[key], click: item => update({ [key]: item.checked }) });
    return Menu.buildFromTemplate([
      { label: ch.name, enabled: false },
      { label: '캐릭터 창 열기 (오늘 요약·물어보기)', click: () => openPanel(id) },
      { label: '행동 시키기', submenu: [{ label: `${ch.name}만의 행동`, enabled: false }, ...special.map(k => doIt(k, ch.clips[k].name || k)), { type: 'separator' }, ...COMMON.filter(([k]) => ch.clips[k]).map(([k, l]) => doIt(k, l))] },
      { label: '활동 모드', submenu: radio([['조용한 모드', 'quiet'], ['일반 모드', 'normal'], ['장난꾸러기 모드', 'playful'], ['업무 집중 모드', 'focus']], c.mode, v => update({ mode: v })) },
      { type: 'separator' },
      { label: '캐릭터 바꾸기', submenu: [...manifest.characters.map(x => ({ label: x.name, type: 'radio', checked: x.id === ch.id, click: () => setCharacter(id, x.id) })), { type: 'separator' }, { label: '무작위로 바꾸기', click: () => setCharacter(id, null) }] },
      { label: '캐릭터 더 부르기', enabled: c.list.length < MAX_PETS, submenu: [...manifest.characters.map(x => ({ label: x.name, click: () => addPet(x.id) })), { type: 'separator' }, { label: '무작위로 부르기', click: () => addPet(null) }] },
      { label: '이 캐릭터 돌려보내기', enabled: c.list.length > 1, click: () => removePet(id) },
      { type: 'separator' },
      { label: '크기', submenu: radio([['64px', 64], ['128px', 128], ['192px', 192], ['256px', 256]], c.size, v => update({ size: v })) },
      { label: '이동 속도', submenu: radio([['느리게', 0.6], ['보통', 1], ['빠르게', 1.6]], c.speed, v => update({ speed: v })) },
      check('자동으로 돌아다니기', 'autoMove'), check('창 기어오르기', 'climb'), check('캐릭터끼리 놀기', 'interact'), check('마우스 따라가기', 'follow'), check('효과음', 'sound'), check('항상 위에 표시', 'top'),
      { type: 'separator' },
      { label: '교무수첩 열기', click: () => setMode('full') },
      { label: '위젯으로 보기', click: () => setMode('widget') },
      { label: '캐릭터 잠시 숨기기 (트레이에서 다시 보이기)', click: () => hide() },
      { type: 'separator' },
      { label: '종료', click: () => { app.isQuitting = true; app.quit(); } }
    ]);
  }

  function register(ipcMain) {
    // 창이 준비되면 지금 프레임을 다시 보내요(준비 전에 보낸 프레임은 사라질 수 있어요)
    ipcMain.handle('pet3:init', e => { const id = byEvent(e); if (!id) return null; const p = wins.get(id); if (p) { p.frameKey = ''; p.last = null; } return initFor(id); });
    ipcMain.handle('pet:hit', (e, on) => { const p = wins.get(byEvent(e)); if (p && alive(p.win)) p.win.setIgnoreMouseEvents(!on, { forward: true }); return true; });
    ipcMain.handle('pet3:dragStart', e => { const id = byEvent(e); if (!id) return false; drag = id; engine.dragStart(id, screen.getCursorScreenPoint()); return true; });
    ipcMain.handle('pet3:dragEnd', e => { const id = byEvent(e); if (drag && drag === id) { engine.dragMove(id, screen.getCursorScreenPoint()); engine.dragEnd(id); drag = null; savePositions(); } return true; });
    ipcMain.handle('pet3:click', e => { const id = byEvent(e); if (id) engine.click(id); return true; });   // 포커스는 가져가지 않아요(캐릭터 창이 바로 닫히지 않게)   // 포커스를 받아야 다른 곳 클릭(blur) 때 고정 말풍선을 닫을 수 있어요
    ipcMain.handle('pet3:alert', (_, x) => bubble(String(x?.text || '').slice(0, 200), String(x?.kind || '')));
    ipcMain.handle('pet:menu', e => { const id = byEvent(e), p = wins.get(id), m = id && menuFor(id); if (m && p && alive(p.win)) m.popup({ window: p.win }); return true; });
    ipcMain.handle('pet:openPanel', e => { const id = byEvent(e); if (id) openPanel(id); return true; });
    ipcMain.handle('pet:openApp', () => { setMode('full'); return true; });
    ipcMain.handle('panel:size', (_, size) => { panelLastSize = size; placePanel(size); return true; });
    ipcMain.handle('panel:close', () => { if (alive(panel) && panelMode !== 'brief') hidePanel(); return true; });
    ipcMain.handle('panel:state', () => panelState());
    ipcMain.handle('panel:hold', (_, on) => { panelHold = !!on; if (!on && alive(panel) && panelWant && !presenting) { panelShownAt = Date.now(); panel.show(); panel.focus(); } return true; });
    ipcMain.handle('brief:done', (_, key) => briefDone(key));
    ipcMain.handle('pet:brief', (_, x) => brief(x));
    ipcMain.handle('pet:feed', (e, files) => { const id = byEvent(e); if (!id || !Array.isArray(files)) return 0; const ok = files.slice(0, 20).filter(f => typeof f === 'string' && path.isAbsolute(f)); if (ok.length) offer(id, ok); return ok.length; });
    ipcMain.handle('pet:job', (e, token, kind) => runJob(byEvent(e), String(token), String(kind)));
    ipcMain.handle('pet:save', (e, token) => { try { return saveResult(byEvent(e), String(token)); } catch (err) { return null; } });
    ipcMain.handle('pet:characters', () => manifest.characters.map(c => ({ id: c.id, name: c.name, style: c.style === 'pixel' ? 'pixel' : 'sd', unique: (c.behavior.special_actions || []).map(k => c.clips[k]?.name || k), image: `pets3/${c.id}/thumb.png` })));
  }

  // 캐릭터에게 파일 먹이기: 놓으면 말풍선에 고를 메뉴 → 고르면 처리(한 번에 하나씩) → 말풍선의 [다운로드]를 누르면 다운로드 폴더에 저장
  // 창에는 경로 대신 한 번 쓰는 표(token)만 넘겨서, 놓은 파일과 만든 결과만 다룰 수 있어요
  const FEED_TMP = path.join(app.getPath('temp'), 'library-planner-feed');
  try { fs.rmSync(FEED_TMP, { recursive: true, force: true }); } catch {}
  const offers = new Map(), results = new Map();
  let feeding = Promise.resolve();
  const JOBS = {
    pdf: { label: '📄 PDF로 바꾸기', doing: 'PDF로 바꾸는', run: (f, dir) => toPdf.toPdf(f, { dir }), icon: '📄' },
    cut: { label: '✂️ 누끼 따기', doing: '배경을 지우는', run: (f, dir) => imageTools.removeBg(f, dir), icon: '✂️' },
    up: { label: '✨ 화질 올리기', doing: '화질을 올리는', run: (f, dir) => imageTools.upscale(f, dir), icon: '✨' }
  };
  const sendTo = (id, ch, x) => { const p = wins.get(id); if (p && alive(p.win)) p.win.webContents.send(ch, x); };
  const sayTo = (id, text, ms = 6000) => sendTo(id, 'pet3:event', { type: 'say', id, text, ms, kind: 'work' });   // work: 고르는 메뉴가 떠 있어도 보여요
  function offer(id, files) {
    const groups = [['doc', files.filter(f => toPdf.kindOf(f)), ['pdf']], ['img', files.filter(imageTools.isImage), ['cut', 'up']]]
      .filter(([, fs]) => fs.length).map(([type, fs, kinds]) => { const token = crypto.randomUUID(); offers.set(token, { id, files: fs, kinds }); return { token, type, names: fs.map(f => path.basename(f)), jobs: kinds.map(k => ({ kind: k, label: JOBS[k].label })) }; });
    if (!groups.length) { engine.command(id, 'shake_head'); sayTo(id, '이건 못 먹어요. 한글·Word·Excel·PowerPoint 파일이나 그림을 주세요!'); return; }
    engine.command(id, 'happy');
    sendTo(id, 'pet:offer', groups);
  }
  function runJob(id, token, kind) {
    const o = offers.get(token); if (!o || o.id !== id || !o.kinds.includes(kind)) return false;
    offers.delete(token);
    const job = JOBS[kind];
    for (const file of o.files) {
      const name = path.basename(file);
      engine.command(id, engine.pet(id)?.c.clips.potato_chew ? 'potato_chew' : 'happy');
      sayTo(id, `냠냠… ${name}의 ${job.doing} 중이에요`, 0);
      feeding = feeding.then(() => { fs.mkdirSync(FEED_TMP, { recursive: true }); return job.run(file, FEED_TMP); }).then(out => {
        const t = crypto.randomUUID(); results.set(t, { id, file: out });
        engine.command(id, 'happy'); sendTo(id, 'pet:done', { token: t, name: path.basename(out), icon: job.icon });
      }, err => { engine.command(id, 'sad'); sayTo(id, `앗, 못 했어요: ${err.message}`, 9000); });
    }
    return true;
  }
  function saveResult(id, token) {
    const r = results.get(token); if (!r || r.id !== id || !fs.existsSync(r.file)) return null;
    const dir = app.getPath('downloads'), ext = path.extname(r.file), base = path.basename(r.file, ext);
    let dest; for (let i = 1; ; i++) { dest = path.join(dir, base + (i > 1 ? ` (${i})` : '') + ext); if (!fs.existsSync(dest)) break; }
    fs.copyFileSync(r.file, dest); results.delete(token); fs.rmSync(r.file, { force: true });
    shell.showItemInFolder(dest);
    return path.basename(dest);
  }

  // 알람·안내: 첫 번째 캐릭터가 커서 쪽으로 달려와 캐릭터별로 반응하며 말풍선
  // 예전 말풍선 안내도 이제 확인 버튼이 있는 캐릭터 창으로 보내요.
  function bubble(text, kind) {
    if (!visible || !engine.pets.size) return false;
    return brief({ key: `${kind || 'notice'}:${Date.now()}`, title: kind === 'alarm' ? '알람' : '알림', lines: [String(text)], kind, log: kind === 'alarm' });
  }
  const refresh = () => { for (const p of wins.values()) if (alive(p.win)) p.win.webContents.send('mini:refresh'); if (alive(panel) && panel.isVisible()) panel.webContents.send('mini:refresh'); };
  const toggle = () => { if (visible) hide(); else setMode('icon'); return visible; };
  const stop = () => { stopTick(); stopWorld(); };

  // 퇴근 이벤트 상태 반영: s = { phase, rect, chars:[캐릭터 id], eventMs, celebrateMs, speech } 또는 null
  function setAfterwork(s) {
    const prevRect = timerRect; timerRect = s ? s.rect : null;
    const hid = hiddenPets(), own = cfg().list.filter(e => !hid.has(e.id));
    const ids = [], extra = [];
    for (const ch of s ? s.chars : []) {
      const mine = own.find(e => e.character === ch && !ids.includes(e.id));
      if (mine) { ids.push(mine.id); continue; }
      const id = 'aw-' + ch, old = awExtra.find(e => e.id === id), a = areas()[0];
      extra.push(old || { id, character: ch, x: a.right - 40, y: a.bottom }); ids.push(id);
    }
    const changed = extra.map(e => e.id).join() !== awExtra.map(e => e.id).join();
    awExtra = extra;
    if (changed && visible) sync();
    if (!s) { engine.setAfterwork(null); awState = null; }
    else { awState = { timer: 'aw-timer', phase: s.phase, ids, eventMs: s.eventMs, celebrateMs: s.celebrateMs, speech: s.speech }; engine.setAfterwork(awState); }
    if (JSON.stringify(prevRect) !== JSON.stringify(timerRect)) applyWorld();
  }
  const setTimerRect = rect => { timerRect = rect; applyWorld(); };
  const raise = () => { if (!cfg().top) return; for (const p of wins.values()) if (alive(p.win) && p.win.isVisible()) p.win.moveTop(); };
  return { register, show, hide, toggle, brief, openPanel, setPresenting, bubble, refresh, update, addPet, ids, stop, isVisible: () => visible, isPresenting: () => presenting, setAfterwork, setTimerRect, raise, sync: () => visible && sync(), manifest };
}

module.exports = { createPets };
