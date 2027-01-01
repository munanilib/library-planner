// 창 모드: 전체 앱 / 위젯(작은 창) / 아이콘(떠 있는 책갈피 캐릭터)
// X 버튼 동작, 앱 시작 모습, 발표 중 자동 숨김도 여기서 관리해요.
const { BrowserWindow, screen, Menu, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const { createPets } = require('./pets');
const { cleanPet } = require('./pet-prefs');
const { createAfterwork } = require('./afterwork');
const awCore = require('./afterwork-core');

const MODES = ['full', 'widget', 'icon'];
const CLOSE_ACTIONS = ['tray', 'widget', 'icon', 'quit', 'ask'];
const LAYOUTS = ['single', 'horizontal', 'vertical', 'quad'];
const ITEMS = ['classes', 'today', 'meal', 'memo', 'alarms'];
const BUBBLES = ['class', 'morning', 'meal', 'due', 'alarm', 'training', 'deadline'];

const DEFAULTS = {
  closeAction: 'tray', startMode: 'full', hideOnPresent: true,
  widget: { layout: 'vertical', items: ['classes', 'today', 'meal'], opacity: 1, top: true, bounds: null },
  pin: { bubbles: { class: true, morning: true, meal: true, due: true, alarm: true, training: true, deadline: true }, mealAt: '11:20' }
};

function cleanPrefs(raw, petIds) {
  const v = raw && typeof raw === 'object' ? raw : {};
  const w = v.widget && typeof v.widget === 'object' ? v.widget : {};
  const p = v.pin && typeof v.pin === 'object' ? v.pin : {};
  const items = Array.isArray(w.items) ? [...new Set(w.items.filter(x => ITEMS.includes(x)))].slice(0, 4) : DEFAULTS.widget.items;
  const b = w.bounds;
  const bounds = b && [b.x, b.y, b.width, b.height].every(Number.isFinite) ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } : null;
  const bubbles = {}; for (const k of BUBBLES) bubbles[k] = p.bubbles?.[k] !== false;
  return {
    closeAction: CLOSE_ACTIONS.includes(v.closeAction) ? v.closeAction : DEFAULTS.closeAction,
    startMode: MODES.includes(v.startMode) ? v.startMode : DEFAULTS.startMode,
    hideOnPresent: v.hideOnPresent !== false,
    widget: {
      layout: LAYOUTS.includes(w.layout) ? w.layout : DEFAULTS.widget.layout,
      items: items.length ? items : ['today'],
      opacity: Math.min(1, Math.max(0.4, Number(w.opacity) || DEFAULTS.widget.opacity)),
      top: w.top !== false, bounds
    },
    pin: { bubbles, mealAt: /^([01]\d|2[0-3]):[0-5]\d$/.test(p.mealAt) ? p.mealAt : '11:20' },
    pet: cleanPet(v.pet, petIds),
    afterwork: awCore.clean(v.afterwork, petIds)
  };
}

function createViews({ app, getMain, setting, putSetting, preload, rendererDir, scriptDir, holidays }) {
  let mode = 'full';
  let widgetWin = null;
  let presenting = false, presence = null;
  let petIds;
  const prefs = () => { try { return cleanPrefs(JSON.parse(setting('view_prefs') || 'null'), petIds); } catch { return cleanPrefs(null, petIds); } };
  const savePrefs = next => { const clean = cleanPrefs(next, petIds); putSetting('view_prefs', JSON.stringify(clean)); return clean; };
  const alive = w => w && !w.isDestroyed();
  const webPreferences = { preload, contextIsolation: true, nodeIntegration: false, sandbox: true };
  const guardNav = w => { w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', e => e.preventDefault()); };
  // 바탕화면 캐릭터(아이콘 모드)
  let afterwork = null;
  // 브리핑 확인 기록: { 'YYYY-MM-DD': [{ key, title, at:'HH:MM' }] } — 최근 30일만 남겨요. 모두 이 PC의 설정 DB에만 저장돼요.
  const dayKey = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const readLog = () => { try { const v = JSON.parse(setting('brief_log') || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const readSaid = () => { try { const v = JSON.parse(setting('brief_said') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const sigOf = s => require('crypto').createHash('sha1').update(String(s)).digest('hex').slice(0, 16);
  const briefLog = {
    today: () => readLog()[dayKey()] || [],
    seen: key => (readLog()[dayKey()] || []).some(x => x.key === key),
    said: sig => readSaid().includes(sigOf(sig)),
    remember: sig => { const h = sigOf(sig), list = readSaid().filter(x => x !== h); list.push(h); putSetting('brief_said', JSON.stringify(list.slice(-500))); },
    mark: (key, title) => {
      const log = readLog(), day = dayKey(), now = new Date();
      const list = (log[day] || []).filter(x => x.key !== key);
      list.push({ key, title, at: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` });
      log[day] = list.slice(-60);
      const keep = Object.keys(log).sort().slice(-30), out = {}; for (const k of keep) out[k] = log[k];
      putSetting('brief_log', JSON.stringify(out));
    }
  };
  const pets = createPets({ app, rendererDir, preload, prefs, savePrefs, scriptDir, briefLog, hiddenPets: () => afterwork ? afterwork.hiddenPets() : new Set(), setMode: m => setMode(m), onPrefs: saved => { if (alive(widgetWin)) widgetWin.webContents.send('mini:prefs', saved); getMain()?.webContents.send('pet:prefsChanged', saved.pet); } });
  petIds = pets.ids;
  afterwork = createAfterwork({ prefs, savePrefs, pets, rendererDir, preload, holidays });

  function applyWidgetPrefs() {
    if (!alive(widgetWin)) return;
    const w = prefs().widget;
    widgetWin.setAlwaysOnTop(w.top, 'floating');
    widgetWin.setOpacity(w.opacity);
  }
  function makeWidget() {
    if (alive(widgetWin)) return widgetWin;
    const saved = prefs().widget.bounds;
    const area = screen.getPrimaryDisplay().workArea;
    const bounds = saved && screen.getAllDisplays().some(d => { const a = d.workArea; return saved.x < a.x + a.width - 40 && saved.x + saved.width > a.x + 40 && saved.y >= a.y - 10 && saved.y < a.y + a.height - 40; })
      ? saved : { width: 360, height: 560, x: area.x + area.width - 380, y: area.y + 40 };
    widgetWin = new BrowserWindow({ ...bounds, minWidth: 240, minHeight: 160, frame: false, transparent: true, resizable: true, skipTaskbar: true, show: false, title: '교무수첩 위젯', backgroundColor: '#00000000', webPreferences });
    guardNav(widgetWin);
    widgetWin.loadFile(path.join(rendererDir, 'mini.html'), { query: { view: 'widget' } });
    let t;
    const remember = () => { clearTimeout(t); t = setTimeout(() => { if (!alive(widgetWin)) return; const p = prefs(); p.widget.bounds = widgetWin.getBounds(); savePrefs(p); }, 400); };
    widgetWin.on('moved', remember); widgetWin.on('resized', remember);
    widgetWin.on('closed', () => { widgetWin = null; });
    applyWidgetPrefs();
    return widgetWin;
  }

  function showReady(w) {
    if (!alive(w)) return;
    if (w.webContents.isLoading()) w.once('ready-to-show', () => { if (alive(w) && !presenting) w.showInactive(); });
    else if (!presenting) w.showInactive();
  }

  function setMode(next) {
    if (!MODES.includes(next)) throw new Error('창 모드를 확인하세요.');
    mode = next;
    const main = getMain();
    if (next === 'full') {
      if (alive(widgetWin)) widgetWin.hide();
      pets.hide();
      if (alive(main)) { if (main.isMinimized()) main.restore(); main.show(); main.focus(); main.webContents.send('app:refresh'); }
    } else if (next === 'widget') {
      pets.hide();
      if (alive(main)) main.hide();
      showReady(makeWidget());
      if (alive(widgetWin)) widgetWin.webContents.send('mini:refresh');
    } else {
      if (alive(widgetWin)) widgetWin.hide();
      if (alive(main)) main.hide();
      afterwork.unhide();
      pets.show();
    }
    afterwork.start();
    return mode;
  }

  async function onMainClose(event) {
    if (app.isQuitting) return;
    const action = prefs().closeAction;
    if (action === 'quit') { app.isQuitting = true; app.quit(); return; }
    event.preventDefault();
    if (action === 'tray') { getMain()?.hide(); return; }
    if (action === 'widget' || action === 'icon') { setMode(action); return; }
    const main = getMain();
    const choices = [['icon', '아이콘으로 접기'], ['widget', '위젯으로 보기'], ['tray', '트레이로 내리기'], ['quit', '완전히 종료'], ['cancel', '취소']];
    const r = await dialog.showMessageBox(main, { type: 'question', title: '창 닫기', message: '교무수첩을 어떻게 할까요?', detail: '완전히 종료하면 알람이 울리지 않아요.', buttons: choices.map(c => c[1]), cancelId: 4, defaultId: 0, checkboxLabel: '다음부터 묻지 않기' });
    const picked = choices[r.response]?.[0];
    if (!picked || picked === 'cancel') return;
    if (r.checkboxChecked) { const p = prefs(); p.closeAction = picked; savePrefs(p); }
    if (picked === 'quit') { app.isQuitting = true; app.quit(); }
    else if (picked === 'tray') main?.hide();
    else setMode(picked);
  }

  // 발표(PPT 슬라이드 쇼)·전체 화면일 때 위젯과 아이콘을 숨겨요. Windows 전용.
  function setPresenting(on) {
    if (presenting === on) return;
    presenting = on;
    if (alive(widgetWin)) { if (on) widgetWin.hide(); else if (mode === 'widget') widgetWin.showInactive(); }
    pets.setPresenting(on);
    afterwork.push(true);
  }
  function watchPresence() {
    const want = process.platform === 'win32' && prefs().hideOnPresent;
    if (!want) { if (presence) { presence.kill(); presence = null; } setPresenting(false); return; }
    if (presence) return;
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(scriptDir(), 'presence.ps1'), '-ParentId', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    presence = child;
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString();
      const lines = buf.split(/\r?\n/); buf = lines.pop();
      const last = lines.filter(Boolean).pop();
      if (last !== undefined) setPresenting(['2', '3', '4', '7'].includes(last.trim()));
    });
    child.once('error', () => { if (presence === child) presence = null; });
    child.once('exit', () => { if (presence === child) { presence = null; setPresenting(false); } });
  }

  function register(ipcMain) {
    ipcMain.handle('view:get', () => ({ mode, prefs: prefs() }));
    ipcMain.handle('view:set', (_, patch) => {
      const p = prefs();
      if (patch?.closeAction !== undefined) p.closeAction = patch.closeAction;
      if (patch?.startMode !== undefined) p.startMode = patch.startMode;
      if (patch?.hideOnPresent !== undefined) p.hideOnPresent = !!patch.hideOnPresent;
      if (patch?.widget && typeof patch.widget === 'object') p.widget = { ...p.widget, ...patch.widget, bounds: p.widget.bounds };
      if (patch?.pin?.bubbles && typeof patch.pin.bubbles === 'object') p.pin.bubbles = { ...p.pin.bubbles, ...patch.pin.bubbles };
      if (patch?.pin?.mealAt !== undefined) p.pin.mealAt = String(patch.pin.mealAt);
      if (patch?.pet && typeof patch.pet === 'object') p.pet = { ...p.pet, ...patch.pet };
      if (patch?.afterwork && typeof patch.afterwork === 'object') { const { done, hidden, ...rest } = patch.afterwork; p.afterwork = { ...p.afterwork, ...rest, timer: { ...p.afterwork.timer, ...(rest.timer || {}), x: p.afterwork.timer.x, y: p.afterwork.timer.y } }; }
      if (patch?.closeAction !== undefined && !CLOSE_ACTIONS.includes(patch.closeAction)) throw new Error('닫기 동작을 확인하세요.');
      if (patch?.startMode !== undefined && !MODES.includes(patch.startMode)) throw new Error('시작 모습을 확인하세요.');
      const saved = savePrefs(p);
      applyWidgetPrefs(); watchPresence();
      if (alive(widgetWin)) widgetWin.webContents.send('mini:prefs', saved);
      if (patch?.pet || patch?.pin) pets.update({});
      if (patch?.afterwork) { pets.sync(); afterwork.push(true); }
      return { mode, prefs: saved };
    });
    ipcMain.handle('view:mode', (_, next) => setMode(next));
    ipcMain.handle('pet:add', (_, character) => { pets.addPet(character || null); return prefs(); });
    pets.register(ipcMain);
    afterwork.register(ipcMain);

  }

  // 알람이 울리면: 아이콘 모드에서는 말풍선, 위젯 모드에서는 위젯에 알려요. 처리했으면 true.
  function notifyAlarm(payload) {
    if (mode === 'icon' && pets.bubble(`🔔 ${payload.title}`, 'alarm')) return true;
    if (mode === 'widget' && alive(widgetWin)) { widgetWin.webContents.send('pin:bubble', { kind: 'alarm', text: `🔔 ${payload.title}` }); if (!presenting) widgetWin.showInactive(); return true; }
    return false;
  }
  const refreshMini = () => { if (alive(widgetWin)) widgetWin.webContents.send('mini:refresh'); pets.refresh(); };
  const start = () => { watchPresence(); afterwork.start(); const s = prefs().startMode; if (s !== 'full') setMode(s); return s; };
  const stop = () => { if (presence) { presence.kill(); presence = null; } afterwork.stop(); pets.stop(); };

  // 캐릭터 보이기/숨기기(트레이·단축키): 보이면 숨기고, 숨어 있으면 아이콘 모드로 띄워요
  const togglePets = () => pets.toggle();
  const brief = item => pets.brief(item);
  return { register, setMode, onMainClose, notifyAlarm, refreshMini, start, stop, prefs, mode: () => mode, togglePets, brief, briefLog, petsVisible: () => pets.isVisible() };
}

module.exports = { createViews, cleanPrefs, MODES, CLOSE_ACTIONS, LAYOUTS, ITEMS };
